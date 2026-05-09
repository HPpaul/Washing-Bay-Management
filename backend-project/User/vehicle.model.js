const { DataTypes } = require('sequelize');
const sequelize = require('../db');
const Package = require('./package.model');

const Vehicle = sequelize.define('Vehicle', {
  Vehicle_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  license_plate: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  vehicle_type: { type: DataTypes.STRING(100), allowNull: false },
  vehicle_size: { type: DataTypes.STRING(100), allowNull: false },
  owner_name: { type: DataTypes.STRING(150), allowNull: false },
  owner_phone: { type: DataTypes.STRING(50), allowNull: false },
  package_id: { type: DataTypes.INTEGER, references: { model: Package, key: 'Package_id' } },
}, {
  tableName: 'Vehicle',
  freezeTableName: true,
  timestamps: false,
});

module.exports = Vehicle;
