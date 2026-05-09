const { DataTypes } = require('sequelize');
const sequelize = require('../db');

const User = sequelize.define('User', {
  UserId: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  UserName: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  Password: { type: DataTypes.STRING(255), allowNull: false },
}, {
  tableName: 'User',
  freezeTableName: true,
  timestamps: false,
});

module.exports = User;
