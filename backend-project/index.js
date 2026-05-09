const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { Op } = require('sequelize');
const sequelize = require('./db');
let User = require('./User/user.model');
let Package = require('./User/package.model');
let Vehicle = require('./User/vehicle.model');
let Payment = require('./User/payment.model');
const {
  normalizePackageName,
  normalizeSize,
  pricingMatrix,
  resolvePaymentAmount,
} = require('./helpers/pricing');
const { createFallbackStore } = require('./helpers/fallbackStore');

const app = express();
const PORT = process.env.PORT || 3001;
const allowedOrigins = new Set(
  (process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);
const SESSION_COOKIE = 'washing_bay_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const sessions = new Map();
const fallbackDataPath = path.join(__dirname, 'fallback-data.json');
let usingFallbackStore = false;
let fallbackStore = null;

Package.hasMany(Vehicle, { foreignKey: 'package_id' });
Vehicle.belongsTo(Package, { foreignKey: 'package_id' });
Vehicle.hasMany(Payment, { foreignKey: 'vehicle_id' });
Payment.belongsTo(Vehicle, { foreignKey: 'vehicle_id' });
Payment.belongsTo(Package, { foreignKey: 'package_id' });

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error(`Origin not allowed: ${origin}`));
    },
    credentials: true,
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

function parseCookies(cookieHeader = '') {
  return cookieHeader.split(';').reduce((cookies, part) => {
    const [rawKey, ...rawValue] = part.trim().split('=');
    if (!rawKey) return cookies;
    cookies[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue.join('=') || '');
    return cookies;
  }, {});
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}$${hash}`;
}

function verifyPassword(password, storedPassword) {
  if (!storedPassword || !storedPassword.includes('$')) return false;
  const [salt, hash] = storedPassword.split('$');
  const candidate = crypto.pbkdf2Sync(String(password), salt, 100000, 64, 'sha512').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(candidate, 'hex'));
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    UserId: user.UserId,
    UserName: user.UserName,
  };
}

function createSession(user) {
  const token = crypto.randomUUID();
  sessions.set(token, {
    user: sanitizeUser(user),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function getSessionFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;

  const session = sessions.get(token);
  if (!session) return null;

  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }

  return { token, ...session };
}

function setSessionCookie(res, token) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=${SESSION_TTL_MS / 1000}; SameSite=Lax`,
  );
}

function clearSessionCookie(res) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax`,
  );
}

function requireAuth(req, res, next) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({ message: 'Please sign in first.' });
  }

  req.sessionUser = session.user;
  req.sessionToken = session.token;
  next();
}

function paymentRangeForWeek(dateString) {
  const baseDate = dateString ? new Date(dateString) : new Date();
  if (Number.isNaN(baseDate.getTime())) {
    throw new Error('Invalid date supplied.');
  }

  const day = baseDate.getDay();
  const mondayOffset = (day + 6) % 7;
  const monday = new Date(baseDate);
  monday.setDate(baseDate.getDate() - mondayOffset);
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  return { start: monday, end: sunday };
}

async function seedDefaultPackages() {
  const defaults = [
    { Package_name: 'Basic', fee_charged: 2000 },
    { Package_name: 'Special', fee_charged: 3500 },
    { Package_name: 'VIP', fee_charged: 9000 },
  ];

  for (const item of defaults) {
    await Package.findOrCreate({
      where: { Package_name: item.Package_name },
      defaults: item,
    });
  }
}

async function seedDefaultUsers() {
  const defaultUsername = process.env.DEFAULT_USERNAME || 'admin';
  const defaultPassword = process.env.DEFAULT_PASSWORD || 'admin123';

  await User.findOrCreate({
    where: { UserName: defaultUsername },
    defaults: {
      UserName: defaultUsername,
      Password: hashPassword(defaultPassword),
    },
  });
}

function getFallbackPaymentsWithRelations() {
  if (!fallbackStore) return [];

  return fallbackStore.models.Payment.findAll({
    order: [['payment_date', 'DESC'], ['payment_id', 'DESC']],
  });
}

function getFallbackDailyReport(date) {
  const payments = fallbackStore.models.Payment.findAll({
    order: [['payment_id', 'DESC']],
  });

  return payments.then((rows) => {
    const filtered = rows.filter(
      (payment) => String(payment.payment_date).slice(0, 10) === String(date),
    );
    const totalAmount = filtered.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    return {
      date,
      totalAmount,
      count: filtered.length,
      payments: filtered,
    };
  });
}

function getFallbackWeeklyReport(date) {
  const baseDate = date ? new Date(date) : new Date();
  if (Number.isNaN(baseDate.getTime())) {
    throw new Error('Invalid date supplied.');
  }

  const day = baseDate.getDay();
  const mondayOffset = (day + 6) % 7;
  const monday = new Date(baseDate);
  monday.setDate(baseDate.getDate() - mondayOffset);
  monday.setHours(0, 0, 0, 0);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  sunday.setHours(23, 59, 59, 999);

  return fallbackStore.models.Payment.findAll({ order: [['payment_date', 'ASC']] }).then((rows) => {
    const inRange = rows.filter((payment) => {
      const value = new Date(payment.payment_date);
      return value >= monday && value <= sunday;
    });

    const dailyTotals = inRange.reduce((bucket, payment) => {
      const dayKey = new Date(payment.payment_date).toISOString().slice(0, 10);
      if (!bucket[dayKey]) {
        bucket[dayKey] = { date: dayKey, totalAmount: 0, count: 0, payments: [] };
      }

      bucket[dayKey].totalAmount += Number(payment.amount || 0);
      bucket[dayKey].count += 1;
      bucket[dayKey].payments.push(payment);
      return bucket;
    }, {});

    return {
      range: {
        start: monday.toISOString().slice(0, 10),
        end: sunday.toISOString().slice(0, 10),
      },
      totalAmount: inRange.reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
      count: inRange.length,
      dailyTotals: Object.values(dailyTotals).sort((a, b) => a.date.localeCompare(b.date)),
      payments: inRange,
    };
  });
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'washing-bay-backend' });
});

app.get('/pricing', (_req, res) => {
  res.json(pricingMatrix);
});

app.get('/auth/me', asyncRoute(async (req, res) => {
  const session = getSessionFromRequest(req);
  if (!session) {
    return res.status(200).json({ authenticated: false, user: null });
  }

  res.json({
    authenticated: true,
    user: session.user,
  });
}));

app.post('/auth/login', asyncRoute(async (req, res) => {
  const userName = req.body.UserName || req.body.username;
  const password = req.body.Password || req.body.password;

  if (!userName || !password) {
    return res.status(400).json({ message: 'Username and password are required.' });
  }

  const user = await User.findOne({ where: { UserName: userName } });
  if (!user || !verifyPassword(password, user.Password)) {
    return res.status(401).json({ message: 'Invalid username or password.' });
  }

  const token = createSession(user);
  setSessionCookie(res, token);
  res.json({ message: 'Login successful.', user: sanitizeUser(user) });
}));

app.post('/auth/logout', asyncRoute(async (req, res) => {
  const session = getSessionFromRequest(req);
  if (session) {
    sessions.delete(session.token);
  }

  clearSessionCookie(res);
  res.json({ message: 'Logged out.' });
}));

app.post('/auth/reset-password', asyncRoute(async (req, res) => {
  const userName = req.body.UserName || req.body.username;
  const newPassword = req.body.Password || req.body.password || req.body.newPassword;

  if (!userName || !newPassword) {
    return res.status(400).json({ message: 'Username and new password are required.' });
  }

  const user = await User.findOne({ where: { UserName: userName } });
  if (!user) {
    return res.status(404).json({ message: 'Account not found.' });
  }

  await user.update({
    Password: hashPassword(newPassword),
  });

  sessions.forEach((session, token) => {
    if (session.user?.UserId === user.UserId) {
      sessions.delete(token);
    }
  });

  res.json({ message: 'Password reset successful. Please sign in again.' });
}));

app.get('/users', requireAuth, asyncRoute(async (_req, res) => {
  const users = await User.findAll({
    attributes: ['UserId', 'UserName'],
    order: [['UserId', 'ASC']],
  });
  res.json(users);
}));

app.post('/users', requireAuth, asyncRoute(async (req, res) => {
  const userName = req.body.UserName || req.body.username;
  const password = req.body.Password || req.body.password;

  if (!userName || !password) {
    return res.status(400).json({ message: 'UserName and Password are required.' });
  }

  const created = await User.create({
    UserName: userName,
    Password: hashPassword(password),
  });

  res.status(201).json(sanitizeUser(created));
}));

app.put('/users/:id', requireAuth, asyncRoute(async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) {
    return res.status(404).json({ message: 'User not found.' });
  }

  const payload = {};
  if (req.body.UserName || req.body.username) {
    payload.UserName = req.body.UserName || req.body.username;
  }
  if (req.body.Password || req.body.password) {
    payload.Password = hashPassword(req.body.Password || req.body.password);
  }

  await user.update(payload);
  res.json(sanitizeUser(user));
}));

app.delete('/users/:id', requireAuth, asyncRoute(async (req, res) => {
  const deleted = await User.destroy({ where: { UserId: req.params.id } });
  if (!deleted) {
    return res.status(404).json({ message: 'User not found.' });
  }

  res.json({ message: 'User deleted.' });
}));

app.get('/packages', requireAuth, asyncRoute(async (_req, res) => {
  const packages = await Package.findAll({
    order: [['Package_id', 'ASC']],
  });
  res.json(packages);
}));

app.post('/packages', requireAuth, asyncRoute(async (req, res) => {
  const packageName = req.body.Package_name || req.body.package_name;
  const feeCharged = req.body.fee_charged ?? req.body.Fee_charged;

  if (!packageName || feeCharged === undefined) {
    return res.status(400).json({ message: 'Package_name and fee_charged are required.' });
  }

  const created = await Package.create({
    Package_name: packageName,
    fee_charged: Number(feeCharged),
  });

  res.status(201).json(created);
}));

app.put('/packages/:id', requireAuth, asyncRoute(async (req, res) => {
  const packageRow = await Package.findByPk(req.params.id);
  if (!packageRow) {
    return res.status(404).json({ message: 'Package not found.' });
  }

  const payload = {};
  if (req.body.Package_name || req.body.package_name) {
    payload.Package_name = req.body.Package_name || req.body.package_name;
  }
  if (req.body.fee_charged !== undefined || req.body.Fee_charged !== undefined) {
    payload.fee_charged = Number(req.body.fee_charged ?? req.body.Fee_charged);
  }

  await packageRow.update(payload);
  res.json(packageRow);
}));

app.delete('/packages/:id', requireAuth, asyncRoute(async (req, res) => {
  const deleted = await Package.destroy({ where: { Package_id: req.params.id } });
  if (!deleted) {
    return res.status(404).json({ message: 'Package not found.' });
  }

  res.json({ message: 'Package deleted.' });
}));

app.get('/vehicles', requireAuth, asyncRoute(async (_req, res) => {
  const vehicles = await Vehicle.findAll({
    include: [{ model: Package, attributes: ['Package_id', 'Package_name', 'fee_charged'] }],
    order: [['Vehicle_id', 'ASC']],
  });
  res.json(vehicles);
}));

app.post('/vehicles', requireAuth, asyncRoute(async (req, res) => {
  const payload = {
    license_plate: req.body.license_plate || req.body.licensePlate,
    vehicle_type: req.body.vehicle_type || req.body.vehicleType,
    vehicle_size: req.body.vehicle_size || req.body.vehicleSize,
    owner_name: req.body.owner_name || req.body.ownerName,
    owner_phone: req.body.owner_phone || req.body.ownerPhone,
    package_id: req.body.package_id || req.body.packageId,
  };

  if (!payload.license_plate || !payload.vehicle_type || !payload.vehicle_size || !payload.owner_name || !payload.owner_phone || !payload.package_id) {
    return res.status(400).json({ message: 'All vehicle fields are required.' });
  }

  const selectedPackage = await Package.findByPk(payload.package_id);
  if (!selectedPackage) {
    return res.status(400).json({ message: 'Selected package does not exist.' });
  }

  const created = await Vehicle.create(payload);
  res.status(201).json(created);
}));

app.put('/vehicles/:id', requireAuth, asyncRoute(async (req, res) => {
  const vehicle = await Vehicle.findByPk(req.params.id);
  if (!vehicle) {
    return res.status(404).json({ message: 'Vehicle not found.' });
  }

  const payload = {};
  const fields = ['license_plate', 'vehicle_type', 'vehicle_size', 'owner_name', 'owner_phone', 'package_id'];
  for (const field of fields) {
    if (req.body[field] !== undefined) {
      payload[field] = req.body[field];
    }
  }

  if (payload.package_id) {
    const selectedPackage = await Package.findByPk(payload.package_id);
    if (!selectedPackage) {
      return res.status(400).json({ message: 'Selected package does not exist.' });
    }
  }

  await vehicle.update(payload);
  res.json(vehicle);
}));

app.delete('/vehicles/:id', requireAuth, asyncRoute(async (req, res) => {
  const deleted = await Vehicle.destroy({ where: { Vehicle_id: req.params.id } });
  if (!deleted) {
    return res.status(404).json({ message: 'Vehicle not found.' });
  }

  res.json({ message: 'Vehicle deleted.' });
}));

app.get('/payments', requireAuth, asyncRoute(async (_req, res) => {
  const payments = await Payment.findAll({
    include: [
      { model: Vehicle, attributes: ['Vehicle_id', 'license_plate', 'vehicle_size', 'owner_name', 'owner_phone'] },
      { model: Package, attributes: ['Package_id', 'Package_name', 'fee_charged'] },
    ],
    order: [['payment_date', 'DESC'], ['payment_id', 'DESC']],
  });
  res.json(payments);
}));

app.post('/payments', requireAuth, asyncRoute(async (req, res) => {
  const vehicleId = req.body.vehicle_id || req.body.vehicleId;
  const packageId = req.body.package_id || req.body.packageId;
  const paymentDate = req.body.payment_date || req.body.paymentDate || new Date();

  if (!vehicleId || !packageId) {
    return res.status(400).json({ message: 'vehicle_id and package_id are required.' });
  }

  const vehicle = await Vehicle.findByPk(vehicleId);
  const selectedPackage = await Package.findByPk(packageId);

  if (!vehicle) {
    return res.status(400).json({ message: 'Vehicle not found.' });
  }
  if (!selectedPackage) {
    return res.status(400).json({ message: 'Package not found.' });
  }

  const amount = resolvePaymentAmount(
    vehicle.vehicle_size,
    selectedPackage.Package_name,
    selectedPackage.fee_charged,
  );
  const created = await Payment.create({
    license_plate: vehicle.license_plate,
    vehicle_id: vehicle.Vehicle_id,
    package_id: selectedPackage.Package_id,
    amount,
    payment_date: paymentDate,
  });

  res.status(201).json(created);
}));

app.put('/payments/:id', requireAuth, asyncRoute(async (req, res) => {
  const payment = await Payment.findByPk(req.params.id);
  if (!payment) {
    return res.status(404).json({ message: 'Payment not found.' });
  }

  const vehicleId = req.body.vehicle_id || req.body.vehicleId || payment.vehicle_id;
  const packageId = req.body.package_id || req.body.packageId || payment.package_id;
  const paymentDate = req.body.payment_date || req.body.paymentDate || payment.payment_date;
  const vehicle = await Vehicle.findByPk(vehicleId);
  const selectedPackage = await Package.findByPk(packageId);

  if (!vehicle || !selectedPackage) {
    return res.status(400).json({ message: 'Vehicle or package not found.' });
  }

  const amount = resolvePaymentAmount(
    vehicle.vehicle_size,
    selectedPackage.Package_name,
    selectedPackage.fee_charged,
  );
  await payment.update({
    license_plate: vehicle.license_plate,
    vehicle_id: vehicle.Vehicle_id,
    package_id: selectedPackage.Package_id,
    amount,
    payment_date: paymentDate,
  });

  res.json(payment);
}));

app.delete('/payments/:id', requireAuth, asyncRoute(async (req, res) => {
  const deleted = await Payment.destroy({ where: { payment_id: req.params.id } });
  if (!deleted) {
    return res.status(404).json({ message: 'Payment not found.' });
  }

  res.json({ message: 'Payment deleted.' });
}));

app.get('/reports/daily', requireAuth, asyncRoute(async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);

  if (usingFallbackStore) {
    return res.json(await getFallbackDailyReport(date));
  }

  const payments = await Payment.findAll({
    where: sequelize.where(sequelize.fn('DATE', sequelize.col('payment_date')), date),
    include: [
      { model: Vehicle, attributes: ['Vehicle_id', 'license_plate', 'vehicle_size', 'owner_name'] },
      { model: Package, attributes: ['Package_id', 'Package_name'] },
    ],
    order: [['payment_id', 'DESC']],
  });

  const totalAmount = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

  res.json({
    date,
    totalAmount,
    count: payments.length,
    payments,
  });
}));

app.get('/reports/weekly', requireAuth, asyncRoute(async (req, res) => {
  if (usingFallbackStore) {
    return res.json(await getFallbackWeeklyReport(req.query.date));
  }

  const { start, end } = paymentRangeForWeek(req.query.date);

  const payments = await Payment.findAll({
    where: {
      payment_date: {
        [Op.gte]: start,
        [Op.lte]: end,
      },
    },
    include: [
      { model: Vehicle, attributes: ['Vehicle_id', 'license_plate', 'vehicle_size', 'owner_name'] },
      { model: Package, attributes: ['Package_id', 'Package_name'] },
    ],
    order: [['payment_date', 'ASC'], ['payment_id', 'ASC']],
  });

  const dailyTotals = payments.reduce((bucket, payment) => {
    const dayKey = new Date(payment.payment_date).toISOString().slice(0, 10);
    if (!bucket[dayKey]) {
      bucket[dayKey] = { date: dayKey, totalAmount: 0, count: 0, payments: [] };
    }

    bucket[dayKey].totalAmount += Number(payment.amount || 0);
    bucket[dayKey].count += 1;
    bucket[dayKey].payments.push(payment);
    return bucket;
  }, {});

  res.json({
    range: {
      start: start.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
    },
    totalAmount: payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0),
    count: payments.length,
    dailyTotals: Object.values(dailyTotals).sort((a, b) => a.date.localeCompare(b.date)),
    payments,
  });
}));

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({
    message: error.message || 'Something went wrong.',
  });
});

async function startServer() {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ alter: true });
    await seedDefaultPackages();
    await seedDefaultUsers();

    app.listen(PORT, () => {
      console.log(`Washing bay backend running on port ${PORT}`);
      console.log(`Default login: ${process.env.DEFAULT_USERNAME || 'admin'} / ${process.env.DEFAULT_PASSWORD || 'admin123'}`);
    });
  } catch (error) {
    console.warn('MySQL unavailable, starting in fallback demo mode:', error.message);
    usingFallbackStore = true;
    fallbackStore = createFallbackStore(fallbackDataPath);
    User = fallbackStore.models.User;
    Package = fallbackStore.models.Package;
    Vehicle = fallbackStore.models.Vehicle;
    Payment = fallbackStore.models.Payment;
    await seedDefaultPackages();
    await seedDefaultUsers();

    app.listen(PORT, () => {
      console.log(`Washing bay backend running on port ${PORT} in fallback mode`);
      console.log(`Default login: ${process.env.DEFAULT_USERNAME || 'admin'} / ${process.env.DEFAULT_PASSWORD || 'admin123'}`);
    });
  }
}

startServer();
