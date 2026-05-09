CREATE DATABASE IF NOT EXISTS washing_bay_db;
USE washing_bay_db;

CREATE TABLE IF NOT EXISTS User (
  UserId INT AUTO_INCREMENT PRIMARY KEY,
  UserName VARCHAR(100) NOT NULL UNIQUE,
  Password VARCHAR(255) NOT NULL
);

CREATE TABLE IF NOT EXISTS Package (
  Package_id INT AUTO_INCREMENT PRIMARY KEY,
  Package_name VARCHAR(100) NOT NULL UNIQUE,
  fee_charged DECIMAL(10, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS Vehicle (
  Vehicle_id INT AUTO_INCREMENT PRIMARY KEY,
  license_plate VARCHAR(100) NOT NULL UNIQUE,
  vehicle_type VARCHAR(100) NOT NULL,
  vehicle_size VARCHAR(100) NOT NULL,
  owner_name VARCHAR(150) NOT NULL,
  owner_phone VARCHAR(50) NOT NULL,
  package_id INT NOT NULL,
  FOREIGN KEY (package_id) REFERENCES Package(Package_id)
);

CREATE TABLE IF NOT EXISTS Payment (
  payment_id INT AUTO_INCREMENT PRIMARY KEY,
  license_plate VARCHAR(100) NOT NULL,
  vehicle_id INT NOT NULL,
  package_id INT NOT NULL,
  amount DECIMAL(10, 2) NOT NULL,
  payment_date DATE NOT NULL,
  FOREIGN KEY (vehicle_id) REFERENCES Vehicle(Vehicle_id),
  FOREIGN KEY (package_id) REFERENCES Package(Package_id)
);

INSERT INTO Package (Package_name, fee_charged)
SELECT 'Basic', 2000
WHERE NOT EXISTS (SELECT 1 FROM Package WHERE Package_name = 'Basic');

INSERT INTO Package (Package_name, fee_charged)
SELECT 'Special', 3500
WHERE NOT EXISTS (SELECT 1 FROM Package WHERE Package_name = 'Special');

INSERT INTO Package (Package_name, fee_charged)
SELECT 'VIP', 9000
WHERE NOT EXISTS (SELECT 1 FROM Package WHERE Package_name = 'VIP');
