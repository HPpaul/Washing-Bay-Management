const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const Package = sequelize.define('Package', {
  Package_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  Package_name: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  fee_charged: { type: DataTypes.FLOAT, allowNull: false },
}, {
  tableName: 'Package',
  freezeTableName: true,
  timestamps: false,
});

module.exports = Package;
