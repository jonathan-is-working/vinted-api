# API

The API has no authentication: see [Limits](../README.md#limits). With Docker it is on `http://127.0.0.1:3000`.

| Method | Endpoint | What it does |
| :--- | :--- | :--- |
| `GET` | `/v1/search?q=...&page=1&perPage=24&sort=relevance` | Search the Vinted catalog, with filters |
| `POST` | `/v1/alerts` | Create a saved search |
| `GET` | `/v1/alerts` | List saved searches |
| `GET` | `/v1/alerts/:id/stream` | Stream new items (SSE) |
| `GET` | `/v1/status/upstream` | Check the Vinted session |
| `GET` | `/v1/health` | Check the service |
| `POST` | `/v1/admin/telegram/test` | Test the Telegram bot set in the environment |

## How searches run

- Each alert polls on its own interval (60 s by default, 15 s minimum) and streams new listings to the web UI.
- A headless Chromium opens an anonymous Vinted session and renews it when Vinted turns it away.
- Upstream requests go one at a time, spaced 900 ms apart, with a pause after a `429`.
