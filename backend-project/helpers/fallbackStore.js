const fs = require('fs');
const path = require('path');

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) {
      return fallback;
    }

    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function createFallbackStore(filePath) {
  const initial = {
    users: [],
    packages: [],
    vehicles: [],
    payments: [],
  };

  const state = readJson(filePath, initial);

  function nextId(items, idField) {
    return items.reduce((max, item) => Math.max(max, Number(item[idField]) || 0), 0) + 1;
  }

  function save() {
    writeJson(filePath, state);
  }

  function decorate(entityName, record) {
    if (!record) return null;

    return {
      ...record,
      update: async (payload) => {
        Object.assign(record, payload);
        save();
        return decorate(entityName, record);
      },
    };
  }

  function getCollection(entityName) {
    return state[entityName];
  }

  function matchesWhere(record, where = {}) {
    return Object.entries(where).every(([key, value]) => String(record[key]) === String(value));
  }

  function attachRelations(entityName, record) {
    if (!record) return null;

    if (entityName === 'vehicles') {
      const packageRecord = state.packages.find(
        (item) => String(item.Package_id) === String(record.package_id),
      );
      return {
        ...record,
        Package: packageRecord ? { ...packageRecord } : null,
      };
    }

    if (entityName === 'payments') {
      const vehicleRecord = state.vehicles.find(
        (item) => String(item.Vehicle_id) === String(record.vehicle_id),
      );
      const packageRecord = state.packages.find(
        (item) => String(item.Package_id) === String(record.package_id),
      );

      return {
        ...record,
        Vehicle: vehicleRecord ? { ...vehicleRecord } : null,
        Package: packageRecord ? { ...packageRecord } : null,
      };
    }

    return { ...record };
  }

  function createModel(entityName, idField) {
    return {
      async findAll(options = {}) {
        let rows = getCollection(entityName).map((record) => attachRelations(entityName, record));

        if (options.where) {
          rows = rows.filter((record) => matchesWhere(record, options.where));
        }

        if (options.order?.length) {
          const [field, direction] = options.order[0];
          rows.sort((a, b) => {
            const left = a[field];
            const right = b[field];
            if (left === right) return 0;
            if (direction && String(direction).toUpperCase() === 'DESC') {
              return left < right ? 1 : -1;
            }
            return left > right ? 1 : -1;
          });
        }

        return rows.map((record) => decorate(entityName, record));
      },
      async findOne(options = {}) {
        const rows = await this.findAll(options);
        return rows[0] || null;
      },
      async findByPk(id) {
        const record = getCollection(entityName).find(
          (item) => String(item[idField]) === String(id),
        );
        return decorate(entityName, attachRelations(entityName, record));
      },
      async create(payload) {
        const record = {
          [idField]: nextId(getCollection(entityName), idField),
          ...payload,
        };
        getCollection(entityName).push(record);
        save();
        return decorate(entityName, attachRelations(entityName, record));
      },
      async update(payload, options = {}) {
        let updated = 0;
        for (const record of getCollection(entityName)) {
          if (matchesWhere(record, options.where || {})) {
            Object.assign(record, payload);
            updated += 1;
          }
        }
        if (updated) save();
        return [updated];
      },
      async destroy(options = {}) {
        const before = getCollection(entityName).length;
        state[entityName] = getCollection(entityName).filter(
          (record) => !matchesWhere(record, options.where || {}),
        );
        const deleted = before - state[entityName].length;
        if (deleted) save();
        return deleted;
      },
      async findOrCreate({ where = {}, defaults = {} } = {}) {
        const existing = getCollection(entityName).find((record) => matchesWhere(record, where));
        if (existing) {
          return [decorate(entityName, attachRelations(entityName, existing)), false];
        }

        const created = await this.create({
          ...defaults,
          ...where,
        });
        return [created, true];
      },
      _raw: state,
    };
  }

  return {
    models: {
      User: createModel('users', 'UserId'),
      Package: createModel('packages', 'Package_id'),
      Vehicle: createModel('vehicles', 'Vehicle_id'),
      Payment: createModel('payments', 'payment_id'),
    },
    save,
    state,
  };
}

module.exports = { createFallbackStore };
