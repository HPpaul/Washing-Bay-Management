# Washing Bay Frontend

React dashboard for the washing bay receptionist flow.

## Features

- Session-based login
- Record users, packages, vehicles, and payments
- Auto-calculated payment preview
- Daily and weekly payment reports

## Setup

1. Make sure the backend is running on `http://localhost:3001`.
2. Start the frontend:

```bash
npm install
npm run dev
```

3. If your backend runs on another address, set `VITE_API_URL` before starting Vite.

## Notes

- The UI uses Tailwind utility classes loaded in the browser.
- The main React component is [src/rect.jsx](src/rect.jsx).
