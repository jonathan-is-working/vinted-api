# Run without Docker, for development

Read the [disclaimer](../README.md#disclaimer) and [limits](../README.md#limits) first.

You need Node.js 20 or later. From the repository root, start the backend:

```sh
cd backend
npm install
npm run playwright:install
cp .env.example .env
```

The backend stores data in PostgreSQL, at `DATABASE_URL` in `backend/.env`. Without a server, set `ALERTS_STORE=memory` there: alerts are then lost on restart, and there is no notification history or Telegram profiles. Then run:

```sh
npm run dev
```

In a second terminal, from the repository root:

```sh
cd frontend
npm install
npm run dev
```

The frontend is on `http://localhost:5173`, the API on `http://localhost:3000`.
