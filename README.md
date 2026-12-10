# Rust Release Tracker

A web app and server-side scheduler that automatically tracks official releases of the **Rust** programming language on the **Stable** and **Beta** channels, stores the full history in SQLite, and sends Telegram notifications in Russian.

## Features

- **Automatic sync every 30 minutes** (`node-cron`) with retries when sources are temporarily unavailable, and a log of every check in SQLite (`sync_runs`).
- **Stable and Beta only:** daily Nightly builds are excluded at the parser, database, and API levels.
- **Beta → Stable transition without duplicates:** when a version is stabilized, its existing Beta record is promoted to Stable, preserving the build history (`beta.N`) and the date it first appeared.
- **Separate UI sections:**
  * `Overview` (`/`) — current Stable and Beta versions, last sync time, and service status;
  * `Stable` (`/stable`) — full catalog of stable releases with search and sorting;
  * `Beta` (`/beta`) — the active Beta branch, the 6-week release cycle schedule, and the history of promotions to Stable;
  * `History` (`/history`) — a combined chronological feed with channel filtering;
  * `Info` (`/info`) — details of the 6-week cycle, Telegram bot status, the list of official sources, and the sync log;
  * Release page (`/releases/:version`) — detailed, structured notes from `RELEASES.md`, commit hash, Cargo version, and links to official announcements.
- **Telegram notifications translated into Russian:**
  * Instant handling of the `/start`, `/status`, and `/stop` commands via long polling (`getUpdates`).
  * Notifications for new Stable releases, Beta → Stable transitions, and new Beta builds (no spam about old versions on first run).
  * Key `RELEASES.md` items are translated into Russian via the Gemini API, preserving technical identifiers and cached in SQLite.

## Official Data Sources

- `https://static.rust-lang.org/dist/channel-rust-stable.toml` — current stable channel manifest
- `https://static.rust-lang.org/dist/channel-rust-beta.toml` — current Beta branch manifest
- `https://blog.rust-lang.org/releases.json` — historical index of official Rust announcements
- `https://raw.githubusercontent.com/rust-lang/rust/master/RELEASES.md` — detailed release notes for each version
- `https://forge.rust-lang.org/` — Rust 6-week release cycle schedule

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js 22+ (`node:sqlite`), Express, `node-cron`, `smol-toml`, `@google/genai`

## Running Locally

Requires **Node.js `>= 22.14`** (uses the built-in `node:sqlite` module).

1. Install dependencies:

```bash
npm install --include=dev --legacy-peer-deps
```

2. Optionally, create a `.env` file based on `.env.example` (do not commit `.env` to Git):

```env
GEMINI_API_KEY=your_gemini_api_key
APP_URL=http://localhost:3000
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
TELEGRAM_CHAT_ID=your_numeric_chat_id
```

3. Start the development server (port `3000`):

```bash
npm run dev
```

4. Build and run in production:

```bash
npm run build
npm start
```

### Useful Commands

```bash
npm run lint                                 # TypeScript check (tsc --noEmit)
npx --yes tsx --test src/server/*.test.ts    # Run unit and integration tests
```

## Environment Variables

| Variable             | Required | Description                                                                                   |
| -------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `PORT`               | No       | HTTP server port (default `3000`)                                                             |
| `APP_URL`            | No       | Public app URL used for links in Telegram messages                                            |
| `TELEGRAM_BOT_TOKEN` | No       | Telegram bot token from `@BotFather`                                                          |
| `TELEGRAM_CHAT_ID`   | No       | Default chat/channel ID (comma-separated for several); subscribing via `/start` also works    |
| `TELEGRAM_POLLING`   | No       | Set to `false` to disable command polling on an additional instance                           |
| `GEMINI_API_KEY`     | No       | Gemini API key for translating `RELEASES.md` into Russian (if absent, the original is sent)   |

## Deploying to Render (Web Service)

- **Root Directory:** leave empty
- **Build Command:** `npm install --include=dev --legacy-peer-deps && npm run build`
- **Start Command:** `npx tsx server.ts` *(or `npm start` with `NODE_VERSION=22.22.0`)*
- **Environment:** add `NODE_VERSION=22.22.0`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `GEMINI_API_KEY`, and `APP_URL`

## License

This project is distributed under the [MIT](https://codeberg.org/DamirDev/rust-version-tracker/src/branch/main/LICENSE) license.