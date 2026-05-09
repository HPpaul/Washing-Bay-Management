const { DataTypes } = require('sequelize');
const sequelize = require('../db');
const Vehicle = require('./vehicle.model');
const Package = require('./package.model');

const Payment = sequelize.define('Payment', {
  payment_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  license_plate: { type: DataTypes.STRING(100), allowNull: false },
  vehicle_id: { type: DataTypes.INTEGER, references: { model: Vehicle, key: 'Vehicle_id' } },
  package_id: { type: DataTypes.INTEGER, references: { model: Package, key: 'Package_id' } },
  amount: { type: DataTypes.FLOAT, allowNull: false },
  payment_date: { type: DataTypes.DATE, allowNull: false },
}, {
  tableName: 'Payment',
  freezeTableName: true,
  timestamps: false,
});

module.exports = Payment;
