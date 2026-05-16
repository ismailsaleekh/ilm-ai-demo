## Context

`telegram-bot` is the fourth capability shipped to Ilm AI, built on the
`user-auth` identity. It introduces the project's second external integration
(after Stripe), its second public webhook receiver, and its first scheduled
background work.

A design document is warranted because this change adds a security-sensitive
account-linkage flow (one-time codes are a documented brute-force / oracle
attack class), a new data model (`telegram_links`), an internet-reachable
webhook surface, and recurring background jobs whose correctness depends on
idempotency and overlap guards.

Constraints from `openspec/config.yaml`: Drizzle ORM; `lib/dal/` scopes every
query by the owning user; unit tests stay DB-free so the Stop hook can run them
anywhere; `node-cron` for scheduled jobs (in-process, no Redis).

## Goals / Non-Goals

**Goals:**
- Account linkage from app to Telegram via a one-time code the user generates
  in the app and sends as `/start <code>`.
- A link-code model that resists brute force and gives no valid-but-expired
  oracle: SHA-256-hashed storage, ≤ 300s TTL, ≤ 5 attempts.
- A daily reminder at a user-chosen time and a streak notification, scheduled
  with `node-cron`.
- A `/status` command returning the streak and learning goal.
- Linkage and reminder-preference state mirrored into Postgres.

**Non-Goals:**
- Inline keyboards, conversation state machines, rich media — text only.
- Group chats — one-to-one private chats only.
- Long-polling — webhook delivery only.
- A distributed job queue (BullMQ/Redis): two recurring jobs do not warrant a
  queue, and the shipped `docker-compose.yml` has no Redis.

## Decisions

**One-time link codes are stored HASHED, never in plaintext.**
When a user requests linkage in the app, `lib/telegram/linkCode.ts` generates
a random code, computes its SHA-256 hash, and stores ONLY the hash, an expiry
(`now + 300s`, the 300-second TTL ceiling), and an attempt counter initialised
to zero. The plaintext code is shown to the user once and never persisted. A
database leak therefore exposes no usable codes — the hash cannot be sent to
the bot.

**TTL is at most 300 seconds; max 5 verification attempts.**
A code expires 300 seconds after it is minted. `/start <code>` hashes the
supplied payload and looks up the row by hash. The code links the chat only
when the row exists, is unconsumed, is unexpired, and its attempt counter is
below 5. A failed match against an existing-but-wrong code increments the
counter; the 5th failure invalidates the code. This bounds an online
brute-force attack to 5 guesses inside a 300-second window against a code with
far more than 5 × (lifetime) entropy.

**No valid-but-expired oracle.**
An expired code and an unknown code MUST be indistinguishable to the sender.
`/start` with an expired code replies "this link expired, generate a new one"
and does NOT increment any attempt counter (the code is already dead — there
is nothing to brute-force, and incrementing would itself leak that the hash
was once real). An unknown code produces the same generic reply. The bot never
discloses whether a code "was real but timed out" versus "never existed",
removing the timing/response oracle an attacker would use to enumerate.

**The code is invalidated on successful linkage.**
A successful `/start` sets the chat's `telegram_chat_id` on the
`telegram_links` row and marks the code consumed in the same write. The same
code can never link a second chat.

**grammY webhook, never long-polling.**
`lib/telegram/bot.ts` builds a grammY `Bot` from `process.env.TELEGRAM_BOT_TOKEN`.
`app/api/telegram/webhook/route.ts` is a protected path; it verifies Telegram's
`X-Telegram-Bot-Api-Secret-Token` header against `TELEGRAM_WEBHOOK_SECRET`
before handing the raw update to grammY's `webhookCallback`. The actual
`setWebhook` call (which points Telegram at a public URL) is an operational
step gated by human approval — it is never run by the agent.

**Per-chat rate limiting.**
`lib/telegram/middleware/rateLimit.ts` is grammY middleware that caps inbound
updates per chat id within a sliding window. It protects the link-code
verification path (and the bot generally) from a chat flooding updates. The
window/limit are in-memory — sufficient for a single-process demo deployment.

**Scheduled jobs use `node-cron`, as plain idempotent functions.**
`lib/jobs/scheduler.ts` registers two `node-cron` schedules: a per-minute tick
that sends the daily reminder to users whose chosen `reminder_time` matches the
current minute, and a daily tick that runs the streak check. `reminder.ts` and
`streak.ts` are plain async functions — no queue, no worker process. Each is
idempotent (a reminder records `last_reminded_on` so the same day is not sent
twice) and each is wrapped in an overlap guard: a module-level "running" flag
makes a tick a no-op if the previous run of that job has not finished. Failures
are caught and logged, never thrown into the scheduler.

**Streak semantics.**
A streak is the count of consecutive days on which the user engaged (opened the
app or interacted with the bot), tracked by `last_active_on` and
`streak_count` on the `telegram_links` row. The streak job notifies a linked
user when their streak reaches a milestone; `/status` reports the current
streak and the learning goal from the `user-auth` profile.

**Data Access Layer (`lib/dal/telegram.ts`).**
Following C1/C2/C3: functions that answer "for this user" take a session
`userId`; functions invoked from the bot resolve a TRUSTED Telegram chat id
(the chat id comes from a Telegram-verified update, not user-typed input).
Every query is scoped to one user / one linked chat; no function can read
another user's linkage.

**DB-free unit tests.**
`link-code.test.ts` exercises `lib/telegram/linkCode.ts`'s pure logic —
hashing, the 300s TTL boundary, the 5-attempt cap, and the no-oracle behavior —
with an injected clock and an in-memory store, so it needs no Postgres and no
Telegram. `telegram-bot.test.ts` drives the grammY bot with an in-process fake
Telegram API: it feeds synthetic `/start` and `/status` updates and asserts the
bot's outbound calls, with no network. Both run under `pnpm test:unit` (the
Stop-hook gate).

## Risks / Trade-offs

- [Online brute force of a link code] → Mitigation: SHA-256-hashed storage,
  a ≤ 300s TTL, and a 5-attempt cap bound an attacker to 5 guesses per short
  window against a high-entropy code.
- [A valid-but-expired oracle would help enumeration] → Mitigation: expired and
  unknown codes return the identical reply and expired codes do not increment
  the counter — there is no observable difference.
- [A leaked bot token is full bot takeover] → Mitigation: the token is only
  ever read from `process.env`; the `token-leak-check.js` PreToolUse hook
  mechanically denies any edit that introduces the bot-token format.
- [A slow job run could overlap its next tick] → Mitigation: each job has an
  overlap guard — a tick is skipped while the previous run is still active.
- [A reminder could be sent twice in one day] → Mitigation: the reminder job
  records `last_reminded_on` and skips a user already reminded today; the job
  body is idempotent.
- [In-memory rate-limit / overlap state does not survive a restart or scale to
  multiple processes] → Mitigation: acceptable for the single-process demo
  deployment; documented as a non-goal to distribute it.

## Migration Plan

- Apply migration `lib/db/migrations/0004_telegram_bot.sql` — creates
  `telegram_links` (one row per user, `user_id` FK to `users`,
  `ON DELETE cascade`; the link-code hash, expiry, attempt counter; the
  Telegram chat id; reminder time; streak counters).
- Configure the Telegram bot: create the bot with BotFather, set
  `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`, and run `setWebhook`
  pointing at the public `app/api/telegram/webhook` URL (a human-gated step).
- No production data exists pre-launch, so no backfill is required.
- Rollback: drop the table, remove the Telegram/jobs code, and call
  `deleteWebhook`. See `proposal.md` "Rollback plan".

## Open Questions

- None blocking. Distributing the rate-limit / overlap state across multiple
  processes is intentionally out of scope and recorded as a non-goal.
