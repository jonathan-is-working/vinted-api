# Telegram alerts

The bot sends only two kinds of messages:

- **New listings.** One message per listing: its photo with the price, the title (linking to the listing), brand, size and condition. A listing reaches a chat once, and a live search never pushes the page it opens on.
- **Error reports.** When an alert fails 3 runs in a row, its chat gets one message with the cause in plain words (in French, for example Vinted blocking requests) and the raw error. A cause that hits every alert is reported once per chat until the alerts recover.

## Create a bot and get your chat ID

1. Chat with `@BotFather` on Telegram, send `/newbot`, and copy the bot token.
2. Start a chat with your bot and send any message (for example `/start`).
3. Read your `chat.id` from the updates:

```sh
curl "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates"
```

## Configure it

Add the values to `.env` for Docker, or `backend/.env` for development:

```sh
TELEGRAM_BOT_TOKEN=<YOUR_BOT_TOKEN>
TELEGRAM_CHAT_ID=<YOUR_CHAT_ID>
TELEGRAM_DEFAULT_PROFILE_NAME=Default
TELEGRAM_ENABLE_COMMANDS=true
```

With commands enabled (they need PostgreSQL), send `/help` to the bot to see them.

To send some alerts to a friend's bot, open **Profils Telegram** in the web UI and add a profile. This needs PostgreSQL, and saved tokens are shown masked.
