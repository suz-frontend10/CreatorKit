# CreatorKit Deployment Guide

CreatorKit uses a **dual-driver persistence layer** ([`src/lib/dbClient.ts`](src/lib/dbClient.ts)):
- **Vercel / Serverless Production (`DATABASE_URL` set)**: Connects via `pg` to **PostgreSQL** (Neon, Supabase, or Vercel Postgres) and auto-initializes tables and initial workspace records on first request.
- **Local Development / Offline Demo (`DATABASE_URL` unset)**: Falls back to built-in `node:sqlite` (`DatabaseSync`, WAL mode) stored at `./data/creatorkit.db`.

---

## 1. Option A — Deploying on Vercel + Managed PostgreSQL (Recommended)

1. **Provision a free PostgreSQL database** (for example **Neon**, **Supabase**, or Vercel Marketplace Postgres) and copy its pooled SSL connection string (`postgresql://...`).
2. **Import the GitHub repo into Vercel** (or deploy via `vercel --prod`).
3. **Add Environment Variables** in Vercel Project Settings -> Environment Variables:
   - `DATABASE_URL`: your PostgreSQL connection string
   - `CREATORKIT_SESSION_SECRET`: 64-char random hex (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `CREATORKIT_TOKEN_KEY`: optional AES-256-GCM key seed for encrypting per-creator Instagram OAuth tokens at rest
   - `NEXT_PUBLIC_APP_URL`: your Vercel HTTPS URL (e.g. `https://creatorkit-hazel.vercel.app`)
   - `COOKIE_SECURE=true`
   - `CRON_SECRET`: strong random secret (Vercel Cron automatically passes `Authorization: Bearer <CRON_SECRET>` to `GET /api/jobs`)
   - `CREATORKIT_INITIAL_EMAIL` & `CREATORKIT_INITIAL_PASSWORD`: non-default sign-in credentials before first boot
   - Optional integrations: `GEMINI_API_KEY`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_RETRIES`, `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `INSTAGRAM_ACCESS_TOKEN`, `INSTAGRAM_ACCOUNT_ID`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET`
4. **Scheduled Automation (`vercel.json`)**: Included [`vercel.json`](vercel.json) runs `GET /api/jobs` daily at `09:00 UTC` (Vercel Hobby plan limit; Pro plans can tighten `"0 * * * *"`).
5. **Verify Live Deployment**: Visit `https://your-app.vercel.app/api/health` and confirm `{"status":"ok","database":"postgres"}`.

---

## 2. Option B — Self-Hosted Container / VPS (SQLite WAL)

If deploying without `DATABASE_URL` on a persistent Node.js `>= 22.5` host (Railway Volume, Render Disk, Fly.io Volume, or VPS):
- Mount a persistent volume at `/app/data` and set `CREATORKIT_DB_PATH=/app/data/creatorkit.db`.
- Set `NEXT_PUBLIC_APP_URL=https://...` and `COOKIE_SECURE=true`.
- Trigger `POST /api/jobs` every 15–60 minutes with `Authorization: Bearer <CRON_SECRET>`.

---

## 3. Local Build & Smoke Commands

```bash
# On host with Node 22.5+ / 24 LTS
npm ci
npx tsc --noEmit
npm test
npm run build

# Start production Next.js server
npx next start -p 3005
```

Health check endpoint: `GET /api/health` (returns HTTP `200` with `database: "postgres"` or `"sqlite"`).

---

## 4. Environment Variables Summary

See `.env.example` for every supported variable (never commit `.env` or `.env.local`):

- **Database**: `DATABASE_URL` (Vercel/Postgres), optional `PG_SSL_REJECT_UNAUTHORIZED=false`, or `CREATORKIT_DB_PATH` (local SQLite fallback)
- **Core Security**: `CREATORKIT_SESSION_SECRET`, `NEXT_PUBLIC_APP_URL`, `COOKIE_SECURE`, `CREATORKIT_INITIAL_EMAIL`, `CREATORKIT_INITIAL_PASSWORD`
- **Live AI**: `GEMINI_API_KEY`, `GEMINI_MODEL`
- **Background Cron**: `CRON_SECRET`
- **Instagram & Telegram**: see Sections 5 & 6 below.

---

## 5. Configuring Official Instagram Graph API Webhooks

1. Convert the creator's Instagram account to a **Professional (Creator or Business)** account linked to a Meta Page.
2. In the **Meta Developer Dashboard**, add the Instagram / Messenger Webhooks product and request permissions: `instagram_basic`, `instagram_manage_messages` (production external access requires passing **Meta App Review**).
3. Configure your Webhook Callback URL:
   - URL: `https://your-domain.com/api/webhooks/instagram`
   - Verify Token: match your `META_VERIFY_TOKEN` env var
   - App Secret: copy into `META_APP_SECRET` (enforces `x-hub-signature-256`)
   - Subscribe to `messages` webhook field (and `message_echoes` for manual takeover detection).
4. Set `INSTAGRAM_ACCESS_TOKEN` and `INSTAGRAM_ACCOUNT_ID`.

---

## 6. Configuring Telegram Mobile Approvals

1. Create a bot via `@BotFather` and put its token in `TELEGRAM_BOT_TOKEN`.
2. Obtain your private numeric Telegram chat ID (never use a public group) and set `TELEGRAM_CHAT_ID`.
3. Choose a random `TELEGRAM_WEBHOOK_SECRET` and register the webhook:
   ```bash
   curl -X POST "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://your-domain.com/api/webhooks/telegram","secret_token":"YOUR_TELEGRAM_WEBHOOK_SECRET"}'
   ```

---

## 7. Backup, Monitoring & Rollback

- **PostgreSQL (Neon / Supabase)**: Enable automated point-in-time / daily snapshots in your database dashboard (`pg_dump "$DATABASE_URL" > backup.sql`).
- **SQLite Backup (Self-Hosted)**: Run an online backup before upgrades (`sqlite3 /app/data/creatorkit.db ".backup '/backups/creatorkit-$(date +%F).db'"`).
- **Rollback**: Promote the previous Vercel deployment in the Vercel dashboard (or restore the SQL snapshot before redeploying schema-compatible code) and verify `GET /api/health`.
- **Available Immediately vs. Credential-Dependent**: Manual inquiry entry, brief import, rate-card math, deterministic negotiation drafting, checklists, calendar, payments ledger, and in-app approvals work immediately without external API keys. Live Instagram DM routing, Telegram push callbacks, and live Gemini phrasing activate once their environment variables and Meta approvals are configured.
