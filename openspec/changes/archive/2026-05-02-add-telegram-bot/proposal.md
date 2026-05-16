# Proposal: add-telegram-bot

## Intent
Give Ilm AI a Telegram bot so a user can link their Telegram account to their
Ilm AI profile, receive a daily study reminder at a time they choose, be
notified when they keep a learning streak, and check their current streak and
learning goal with a `/status` command — all without opening the web app.

## Scope
**In scope:**
- A grammY-based Telegram bot served through a Next.js webhook route
  (`app/api/telegram/webhook/route.ts`).
- Account linkage: the user generates a one-time code in the app and sends
  `/start <code>` to the bot. The bot links the Telegram chat to the user's
  Ilm AI profile.
- Link-code security: one-time codes stored HASHED (SHA-256), a TTL of at most
  300 seconds, and at most 5 verification attempts before the code is
  invalidated. No oracle that distinguishes a valid-but-expired code from an
  unknown one.
- A daily reminder sent at a user-chosen time, and a streak notification when
  the user engages on consecutive days — both scheduled with `node-cron`.
- A `/status` command returning the user's current streak and learning goal.
- Per-chat rate limiting on inbound updates.
- Linkage and reminder-preference state stored in Postgres
  (`telegram_links` table, migration `0004_telegram_bot.sql`).
- DAL isolation extended to `lib/dal/telegram.ts` — every query scoped by the
  owning user or by the linked Telegram chat id.

**Out of scope:**
- Inline keyboards, conversational flows, or rich-media messages — text only.
- Group-chat support — the bot serves one-to-one private chats only.
- Long-polling — the bot runs purely as a webhook (`setWebhook`).
- A distributed job queue (BullMQ/Redis) — the workload is two recurring jobs,
  which `node-cron` covers in-process; this matches the shipped
  `docker-compose.yml` (postgres + minio, no Redis).
- AI-generated reminder copy or learning-plan content (capstone territory).

## Approach
- grammY (`grammy`, already pinned in `package.json`) builds the bot in
  `lib/telegram/bot.ts`. The bot token is read from
  `process.env.TELEGRAM_BOT_TOKEN` — never a source literal.
- The webhook route hands the raw update JSON to grammY's `webhookCallback`.
  A `setWebhook` URL change is a deliberate human-gated operation.
- Account linkage uses one-time codes. `lib/telegram/linkCode.ts` mints a code,
  stores ONLY its SHA-256 hash plus an expiry (`now + 300s`) and an attempt
  counter. `/start <code>` hashes the supplied payload, looks the hash up, and
  links the chat only when the code is unconsumed, unexpired, and under the
  attempt cap. An expired or unknown code yields the same reply and the same
  (non-incrementing for expired) behavior, so there is no valid-but-expired
  oracle.
- `lib/jobs/scheduler.ts` registers two `node-cron` schedules; `reminder.ts`
  and `streak.ts` are plain idempotent job functions, each guarded so an
  overrun cannot run twice concurrently.
- The DAL (`lib/dal/telegram.ts`) follows the C1/C2/C3 pattern: every function
  takes a `userId` (from the session) or resolves a trusted Telegram chat id;
  no query reads cross-user state.
- A new PreToolUse hook (`token-leak-check.js`) scans proposed file edits for
  the Telegram bot-token format and denies them, so a token can never be
  hardcoded.

## Rollback plan
- Drop the `telegram_links` table.
- Remove `lib/telegram/`, `lib/jobs/`, `lib/dal/telegram.ts`, and
  `app/api/telegram/webhook/route.ts`.
- Call `deleteWebhook` on the Telegram bot so it stops receiving updates.
- Remove the `token-leak-check.js` hook and its `.claude/settings.json` wiring.
- No production data exists pre-launch, so there is no data-loss risk; a
  dropped link simply means users re-link by generating a fresh code.

## Why
Feature four of four — the last greenfield capability. A learning-materials
manager benefits from a low-friction reminder channel, and Telegram is the
standard lightweight bot surface. It is also a strong verification story:
account-linkage codes are a documented attack class (brute force, expired-code
oracles), and bot-token leaks are a documented agent failure mode. C4 encodes
the link-code guarantees at the spec level, behind a `telegram-security-reviewer`
sub-agent, a `job-reliability-reviewer` sub-agent for the cron jobs, and a
mechanical `token-leak-check.js` PreToolUse hook.

## What Changes
- Add `lib/telegram/bot.ts` — the grammY `Bot` instance and command wiring.
- Add `lib/telegram/commands/start.ts` — `/start <code>` account linkage.
- Add `lib/telegram/commands/status.ts` — the `/status` streak + goal command.
- Add `lib/telegram/middleware/rateLimit.ts` — per-chat inbound rate limiting.
- Add `lib/telegram/linkCode.ts` — SHA-256 link-code mint and verification.
- Add `lib/jobs/scheduler.ts` — `node-cron` schedule registration.
- Add `lib/jobs/reminder.ts` — the daily-reminder job function.
- Add `lib/jobs/streak.ts` — the streak-check job function.
- Add `lib/dal/telegram.ts` — linkage and reminder-preference DAL, scoped per
  user / per linked chat.
- Add the `telegram_links` table to the Drizzle schema, plus migration
  `0004_telegram_bot.sql` (both protected paths — edits carry
  `// human-approved:` markers).
- Add `app/api/telegram/webhook/route.ts` (a protected path).
- Add two review sub-agents: `telegram-security-reviewer` and
  `job-reliability-reviewer`.
- Add the `token-leak-check.js` PreToolUse hook and wire it into
  `.claude/settings.json`.
- Add `tests/unit/link-code.test.ts` (DB-free) and
  `tests/unit/telegram-bot.test.ts` (in-process fake Telegram API).

## Capabilities

### New Capabilities
- `telegram-bot`: a Telegram bot for account linkage via one-time hashed link
  codes, a node-cron daily reminder and streak notifications, and a `/status`
  command — with the link-code security model (SHA-256 hashing, ≤ 300s TTL,
  ≤ 5 attempts, no valid-but-expired oracle) defined at the spec level.

### Modified Capabilities
<!-- None as an OpenSpec spec delta — `telegram-bot` is a new capability. It
     reads the `user-auth` profile (learning goal) for `/status`, but does not
     modify the `user-auth` spec. -->

## Impact
- **New dependencies:** none — `grammy` 1.42.0 and `node-cron` 4.2.1 are
  already pinned in `package.json` (pinned at C0 for this feature).
- **Database:** new table `telegram_links`; migration
  `lib/db/migrations/0004_telegram_bot.sql`.
- **Routing:** new `app/api/telegram/webhook` route.
- **Code:** new `lib/telegram/` and `lib/jobs/`; `lib/dal/` gains
  `telegram.ts`; `lib/db/schema.ts` extended (a protected path — the edit
  carries a `// human-approved:` marker).
- **Environment:** `TELEGRAM_BOT_TOKEN` (already present in `.env.example`),
  plus a new `TELEGRAM_WEBHOOK_SECRET`.
- **Harness:** two new review sub-agents; a new `token-leak-check.js`
  PreToolUse hook wired into `.claude/settings.json` alongside the existing
  `guard-sensitive.js` hook.
