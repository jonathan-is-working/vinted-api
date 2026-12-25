<div align="center">

# 🛍️ Friply (`vinted-api`)

**Stop refreshing Vinted. Let new listings come to you.**

[![CI](https://github.com/jonathan-is-working/vinted-api/actions/workflows/ci.yml/badge.svg)](https://github.com/jonathan-is-working/vinted-api/actions/workflows/ci.yml)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933)](#quick-start)
[![License: MIT or Apache-2.0](https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-blue)](#license)

Friply is a self-hosted search proxy and live monitor for Vinted:
save a search, and follow it in your browser and your Telegram chat.

</div>

<div align="center">

<img src="assets/demo.gif" alt="Friply's dashboard following saved searches: a new listing, a denim jacket at 24 euros, appears first in the grid with a NOUVEAU badge and a notification.">

<sub>Sample data.</sub>

</div>

## Disclaimer

> [!WARNING]
> **This is an unofficial, community-driven tool.** It is **not** affiliated with, authorized, maintained, sponsored, or endorsed by Vinted, UAB or any of its affiliates. Use this tool at your own risk. It is intended strictly for personal, research, and educational purposes. Always respect fair-use limits and applicable terms of service.

## Features

- **Save a search once** - new listings show up on their own.
- **Catch it on your phone** - photo, price and link, straight to Telegram.
- **No cookies to copy** - it opens its own anonymous Vinted session.
- **Paced on purpose** - requests reach Vinted one at a time, with pauses.

## Quick Start

You need Docker Compose. It starts the frontend, backend and PostgreSQL together, bound to `127.0.0.1`:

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

No Docker? [Run it for development](docs/install.md) with Node.js 20 or later. For phone alerts, [connect your Telegram bot](docs/telegram.md).

[Development install](docs/install.md) | [Telegram](docs/telegram.md) | [API](docs/api.md)

## Limits

- The API has no authentication. Docker binds it to `127.0.0.1`; in development the backend listens on all interfaces unless you set `HOST=127.0.0.1` in `backend/.env`.
- Vinted may answer `403` to a VPS or datacenter address. Run it from a home connection, or give it your own cookies with `VINTED_SESSION_MODE=static`.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
