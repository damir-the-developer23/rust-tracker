# Rust Release Tracker

Веб-приложение и серверный планировщик для автоматического отслеживания официальных релизов языка программирования **Rust** по каналам **Stable** и **Beta**, с сохранением полной истории в SQLite и уведомлениями в Telegram на русском языке.

## Возможности

- **Автоматическая синхронизация каждые 30 минут** (`node-cron`) с повторными попытками при временной недоступности источников и журналом проверок в SQLite (`sync_runs`).
- **Только Stable и Beta:** ежедневные сборки Nightly исключены на уровне парсера, базы данных и API.
- **Переход Beta → Stable без дубликатов:** при стабилизации версии существующая запись Beta обновляется в Stable с сохранением истории сборок (`beta.N`) и даты первого появления.
- **Раздельные разделы интерфейса:**
  - `Обзор` (`/`) — текущие версии Stable и Beta, время последней синхронизации и статус сервиса;
  - `Stable` (`/stable`) — полный каталог стабильных выпусков с поиском и сортировкой;
  - `Beta` (`/beta`) — активная ветка Beta, расписание 6-недельного релизного цикла и история переходов в Stable;
  - `История` (`/history`) — общая хронологическая лента с фильтрацией по каналу;
  - `Информация` (`/info`) — детали 6-недельного цикла, статус Telegram-бота, список официальных источников и журнал синхронизаций;
  - Страница конкретного релиза (`/releases/:version`) — подробные структурированные заметки из `RELEASES.md`, commit hash, версия Cargo и ссылки на официальные анонсы.
- **Telegram-уведомления с переводом на русский:**
  - Мгновенная обработка команд `/start`, `/status` и `/stop` через long polling (`getUpdates`).
  - Отправка уведомлений при выходе нового Stable, переходе Beta → Stable и новых сборках Beta (без спама старыми версиями при первом запуске).
  - Перевод ключевых пунктов `RELEASES.md` на русский язык через Gemini API с сохранением технических идентификаторов и кешированием в SQLite.

## Официальные источники данных

- `https://static.rust-lang.org/dist/channel-rust-stable.toml` — манифест текущего стабильного канала
- `https://static.rust-lang.org/dist/channel-rust-beta.toml` — манифест текущей ветки Beta
- `https://blog.rust-lang.org/releases.json` — исторический индекс официальных анонсов Rust
- `https://raw.githubusercontent.com/rust-lang/rust/master/RELEASES.md` — подробные release notes по каждой версии
- `https://forge.rust-lang.org/` — график 6-недельного цикла выпуска Rust

## Стек

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js 22+ (`node:sqlite`), Express, `node-cron`, `smol-toml`, `@google/genai`

## Локальный запуск

Требуется **Node.js `>= 22.14`** (используется встроенный модуль `node:sqlite`).

1. Установите зависимости:

```bash
npm install --include=dev --legacy-peer-deps
```

2. При необходимости создайте `.env` на основе `.env.example` (не добавляйте `.env` в Git):

```env
GEMINI_API_KEY=your_gemini_api_key
APP_URL=http://localhost:3000
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
TELEGRAM_CHAT_ID=your_numeric_chat_id
```

3. Запустите сервер в режиме разработки (порт `3000`):

```bash
npm run dev
```

4. Для сборки и запуска в продакшене:

```bash
npm run build
npm start
```

### Полезные команды

```bash
npm run lint                                                                       # Проверка TypeScript (tsc --noEmit)
npx --yes tsx --test src/server/*.test.ts                                          # Запуск модульных и интеграционных тестов
```

## Переменные окружения

| Переменная | Обязательна | Описание |
| --- | --- | --- |
| `PORT` | Нет | Порт HTTP-сервера (по умолчанию `3000`) |
| `APP_URL` | Нет | Публичный URL приложения для ссылок в Telegram-сообщениях |
| `TELEGRAM_BOT_TOKEN` | Нет | Токен Telegram-бота от `@BotFather` |
| `TELEGRAM_CHAT_ID` | Нет | ID чата/канала по умолчанию (можно через запятую); также работает подписка через `/start` |
| `TELEGRAM_POLLING` | Нет | Установите `false`, если нужно отключить опрос команд на дополнительном экземпляре |
| `GEMINI_API_KEY` | Нет | Ключ Gemini API для перевода `RELEASES.md` на русский (при отсутствии отправляется оригинал) |

## Деплой на Render (Web Service)

- **Root Directory:** оставить пустым
- **Build Command:** `npm install --include=dev --legacy-peer-deps && npm run build`
- **Start Command:** `npx tsx server.ts` *(или `npm start` при `NODE_VERSION=22.22.0`)*
- **Environment:** добавьте `NODE_VERSION=22.22.0`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `GEMINI_API_KEY` и `APP_URL`

## Лицензия

Проект распространяется под лицензией [MIT](LICENSE).
