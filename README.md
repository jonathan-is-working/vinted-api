<div align="center">

# 🛍️ Friply (`vinted-api`)

**Fast proxy API & live monitor for Vinted catalog search with instant Telegram alerts.**  
_Self-hosted search proxy and web inspector for Vinted with automatic session recovery._

[![CI](https://img.shields.io/github/actions/workflow/status/jonathan-is-working/vinted-api/ci.yml?branch=main&style=for-the-badge&logo=githubactions&logoColor=white&label=CI)](https://github.com/jonathan-is-working/vinted-api/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6%2B-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Fastify](https://img.shields.io/badge/Fastify-v4-000000?style=for-the-badge&logo=fastify&logoColor=white)](https://fastify.dev/)
[![React](https://img.shields.io/badge/React-18-61dafb?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20Apache--2.0-blue?style=for-the-badge)](#-license)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ed?style=for-the-badge&logo=docker&logoColor=white)](#-docker)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=for-the-badge)](CONTRIBUTING.md)

<p align="center">
  <a href="#-features">Features</a> •
  <a href="#-quick-start">Quick Start</a> •
  <a href="#-api-reference">API Reference</a> •
  <a href="#-telegram-alerts">Telegram</a> •
  <a href="#-docker">Docker</a> •
  <a href="#%EF%B8%8F-disclaimer">Disclaimer</a> •
  <a href="#-license">License</a>
</p>

</div>

---

## ⚠️ Disclaimer

> [!WARNING]
> **This is an unofficial, community-driven tool.** It is **not** affiliated with, authorized, maintained, sponsored, or endorsed by Vinted, UAB or any of its affiliates. Use this tool at your own risk. It is intended strictly for personal, research, and educational purposes. Always respect fair-use limits and applicable terms of service.

---

## ✨ Features

- **Hands-free sessions** - Automatically refreshes anonymous browsing sessions with no manual cookie setup.
- **Smart rate limiting** - Spaces out requests and backs off automatically to avoid blocks.
- **Saved search monitors** - Watches your searches continuously and streams new listings as they appear.
- **Instant Telegram alerts** - Sends photos, prices, and direct links to one or multiple Telegram bots.
- **Ready to self-host** - Includes a web inspector and one-command container setup for local or server use.

---

## 🚀 Quick Start

### Local Development (Node.js 20+)

```bash
# 1. Clone the repository
git clone https://github.com/jonathan-is-working/vinted-api.git && cd vinted-api

# 2. Setup Backend
cd backend
npm install
npm run playwright:install
cp .env.example .env
npm run dev

# 3. Setup Frontend (in another terminal)
cd ../frontend
npm install
npm run dev
```

The frontend will be available at `http://localhost:5173` and the backend API at `http://localhost:3000`.

---

## 🔌 API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/v1/search?q=...&page=1&perPage=24&sort=relevance` | Query Vinted catalog items with filter options |
| `POST` | `/v1/alerts` | Create a saved search alert for polling |
| `GET` | `/v1/alerts` | List all configured search alerts |
| `GET` | `/v1/alerts/:id/stream` | Real-time SSE stream of incoming new items |
| `GET` | `/v1/status/upstream` | Check Vinted session health and upstream cookies |
| `GET` | `/v1/health` | Service health status check |
| `POST` | `/v1/admin/telegram/test` | Test Telegram bot connectivity |

---

## 📱 Telegram Alerts

Telegram alerts notify you the second a new item matching your search criteria is listed. The bot sends only two kinds of messages:
- **New listings** - One message per listing: its photo with the price, the title (linking to the listing), brand, size and condition. A listing reaches a chat once, and a live search never pushes the page it opens on.
- **Error reports** - When an alert fails 3 runs in a row, its chat gets one message with the cause in plain words (for example Vinted blocking requests) and the raw error. A cause that hits every alert is reported once per chat until the alerts recover.

### 1. Create a Bot & Get Chat ID
1. Chat with `@BotFather` on Telegram, send `/newbot`, and copy the bot token.
2. Start a chat with your bot and send any message (e.g. `/start`).
3. Query Telegram updates to find your `chat.id`:
   ```bash
   curl "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates"
   ```

### 2. Configure Environment
Add credentials to your root `.env` or `backend/.env`:

```env
TELEGRAM_BOT_TOKEN=123456789:ABCdefGHIjklMNOpqrSTUvwxYZ
TELEGRAM_CHAT_ID=123456789
TELEGRAM_DEFAULT_PROFILE_NAME=Default
TELEGRAM_ENABLE_COMMANDS=true
```

### 3. Multi-profile Mode
Friply supports routing distinct alerts to different friends' Telegram bots. Open the web UI, click **Telegram Profiles**, and add individual profiles without exposing raw bot tokens.

---

## 🐳 Docker

Start the full production-ready stack (Frontend + Backend + PostgreSQL) bound to `127.0.0.1`:

```bash
# 1. Prepare environment variables
cp .env.example .env

# 2. Start all services
docker compose up --build -d
```

---

## 🤝 Contributing

Issues and PRs are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting.

---

## 📜 License

Dual-licensed under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.

<div align="center">
  <sub>Unofficial personal monitor for Vinted catalog search.</sub>
</div>
