<div align="center">

# 🛍️ Friply (`vinted-api`)

**Proxy API & live monitor for Vinted catalog search, with Telegram alerts.**

[![CI](https://github.com/jonathan-is-working/vinted-api/actions/workflows/ci.yml/badge.svg)](https://github.com/jonathan-is-working/vinted-api/actions/workflows/ci.yml)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933)](#install)
[![License: MIT or Apache-2.0](https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-blue)](#license)

Friply is a self-hosted search proxy and web inspector for Vinted:
save a search, and new listings come to your browser and your Telegram chat.

</div>

## Disclaimer

> [!WARNING]
> **This is an unofficial, community-driven tool.** It is **not** affiliated with, authorized, maintained, sponsored, or endorsed by Vinted, UAB or any of its affiliates. Use this tool at your own risk. It is intended strictly for personal, research, and educational purposes. Always respect fair-use limits and applicable terms of service.

## Features

- **No cookies to copy.** A headless Chromium opens an anonymous Vinted session and renews it when Vinted turns it away.
- **Saved searches that keep watching.** Each alert polls on its own interval (60 s by default, 15 s minimum) and streams new listings to the web UI.
- **The listing lands on your phone.** Telegram gets the photo, price and link, and different alerts can go to different bots.
- **Gentle with Vinted.** Upstream requests go one at a time, spaced 900 ms apart, with a pause after a `429`.

## Install

With Docker Compose, the frontend, backend and PostgreSQL start together, bound to `127.0.0.1`:

```sh
git clone https://github.com/jonathan-is-working/vinted-api.git
cd vinted-api
cp .env.example .env
docker compose up --build -d
```

Open `http://127.0.0.1:5000`. The API is on `http://127.0.0.1:3000`, and this checks it:

```sh
curl http://127.0.0.1:3000/v1/health
```

### Without Docker, for development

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

## Telegram alerts

The bot sends only two kinds of messages:

- **New listings.** One message per listing: its photo with the price, the title (linking to the listing), brand, size and condition. A listing reaches a chat once, and a live search never pushes the page it opens on.
- **Error reports.** When an alert fails 3 runs in a row, its chat gets one message with the cause in plain words (in French, for example Vinted blocking requests) and the raw error. A cause that hits every alert is reported once per chat until the alerts recover.

### Create a bot and get your chat ID

1. Chat with `@BotFather` on Telegram, send `/newbot`, and copy the bot token.
2. Start a chat with your bot and send any message (for example `/start`).
3. Read your `chat.id` from the updates:

```sh
curl "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates"
```

### Configure it

Add the values to `.env` for Docker, or `backend/.env` for development:

```sh
TELEGRAM_BOT_TOKEN=<YOUR_BOT_TOKEN>
TELEGRAM_CHAT_ID=<YOUR_CHAT_ID>
TELEGRAM_DEFAULT_PROFILE_NAME=Default
TELEGRAM_ENABLE_COMMANDS=true
```

With commands enabled (they need PostgreSQL), send `/help` to the bot to see them.

To send some alerts to a friend's bot, open **Profils Telegram** in the web UI and add a profile. This needs PostgreSQL, and saved tokens are shown masked.

## API

| Method | Endpoint | What it does |
| :--- | :--- | :--- |
| `GET` | `/v1/search?q=...&page=1&perPage=24&sort=relevance` | Search the Vinted catalog, with filters |
| `POST` | `/v1/alerts` | Create a saved search |
| `GET` | `/v1/alerts` | List saved searches |
| `GET` | `/v1/alerts/:id/stream` | Stream new items (SSE) |
| `GET` | `/v1/status/upstream` | Check the Vinted session |
| `GET` | `/v1/health` | Check the service |
| `POST` | `/v1/admin/telegram/test` | Test the Telegram bot set in the environment |

## Limits

- The API has no authentication. Docker binds it to `127.0.0.1`; in development the backend listens on all interfaces unless you set `HOST=127.0.0.1` in `backend/.env`.
- Vinted may answer `403` to a VPS or datacenter address. Run it from a home connection, or give it your own cookies with `VINTED_SESSION_MODE=static`.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
