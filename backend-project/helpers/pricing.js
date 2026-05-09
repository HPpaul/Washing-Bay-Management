const pricingMatrix = {
  small: {
    basic: 2000,
    special: 3500,
    vip: 9000,
  },
  medium: {
    basic: 5000,
    special: 7000,
    vip: 12000,
  },
  'big/long': {
    basic: 8000,
    special: 12000,
    vip: 15000,
  },
};

function normalizeSize(value) {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/-/g, '/');

  if (normalized.includes('big') && normalized.includes('long')) {
    return 'big/long';
  }

  if (normalized.includes('small')) return 'small';
  if (normalized.includes('medium')) return 'medium';
  if (normalized.includes('big/long')) return 'big/long';

  return normalized;
}

function normalizePackageName(value) {
  return String(value || '').trim().toLowerCase();
}

function resolvePaymentAmount(vehicleSize, packageName, fallbackFeeCharged) {
  const sizeKey = normalizeSize(vehicleSize);
  const packageKey = normalizePackageName(packageName);
  const amount = pricingMatrix[sizeKey]?.[packageKey];

  if (amount) {
    return amount;
  }

  const fallbackAmount = Number(fallbackFeeCharged);
  if (Number.isFinite(fallbackAmount) && fallbackAmount > 0) {
    return fallbackAmount;
  }

  throw new Error(`No pricing rule found for ${vehicleSize} and ${packageName}`);
}

module.exports = {
  normalizePackageName,
  normalizeSize,
  pricingMatrix,
  resolvePaymentAmount,
};
