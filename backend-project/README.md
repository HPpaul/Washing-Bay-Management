# Washing Bay Backend

Node.js + Express backend for the washing bay management system.

## What it provides

- MySQL-backed CRUD for `User`, `Package`, `Vehicle`, and `Payment`
- Session-based login and logout
- Automatic payment calculation based on vehicle size and package
- Daily and weekly payment reports

## Setup

1. Create the MySQL database and tables:

```sql
SOURCE schema.sql;
```

2. Copy `.env.example` to `.env` and fill in your MySQL credentials.
3. Start the server:

```bash
npm install
npm run dev
```

The backend runs on `http://localhost:3001` by default.

## Notes

- Default packages are seeded automatically: `Basic`, `Special`, and `VIP`.
- Sessions are stored in memory, so they reset when the server restarts.
- The frontend should point to the backend with `FRONTEND_ORIGIN` and `VITE_API_URL`.
- A default login account is created automatically on startup:
  - Username: `admin`
  - Password: `admin123`
