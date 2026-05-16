## 1. Schema

- [x] 1.1 Add the `telegram_links` table to `lib/db/schema.ts` (protected path
      — edit carries a `// human-approved:` marker). One row per user
      (`user_id` FK), the SHA-256 link-code hash, the code expiry, the attempt
      counter, the linked Telegram `chat_id`, the chosen `reminder_time`, and
      the streak counters (`streak_count`, `last_active_on`,
      `last_reminded_on`).
- [x] 1.2 Write migration `lib/db/migrations/0004_telegram_bot.sql` creating
      the table, the `user_id` FK (`ON DELETE cascade`), a UNIQUE constraint on
      `chat_id`, and a UNIQUE constraint on the link-code hash.

## 2. Link codes

- [x] 2.1 Implement `lib/telegram/linkCode.ts` — `mintLinkCode` generates a
      random code and stores ONLY its SHA-256 hash plus an expiry (`now + 300s`)
      and a zeroed attempt counter; `verifyLinkCode` hashes the supplied code,
      enforces the ≤ 300s TTL and the ≤ 5-attempt cap, and gives no
      valid-but-expired oracle. Pure, clock-injectable, store-injectable.

## 3. Telegram bot

- [x] 3.1 Implement `lib/telegram/bot.ts` — the grammY `Bot`; the token comes
      from `process.env.TELEGRAM_BOT_TOKEN`, never a literal. Wires the
      rate-limit middleware and the `/start` and `/status` commands.
- [x] 3.2 Implement `lib/telegram/commands/start.ts` — `/start <code>` account
      linkage: hash the payload, verify (TTL + attempts), link the chat and
      invalidate the code on success, give a generic non-oracle reply on an
      expired/unknown code.
- [x] 3.3 Implement `lib/telegram/commands/status.ts` — `/status` returns the
      linked user's current streak and learning goal.
- [x] 3.4 Implement `lib/telegram/middleware/rateLimit.ts` — per-chat sliding-
      window rate limiting on inbound updates.
- [x] 3.5 Implement `app/api/telegram/webhook/route.ts` (protected path — edit
      carries a `// human-approved:` marker): verify the Telegram secret-token
      header, hand the raw update to grammY's `webhookCallback`.

## 4. Scheduled jobs

- [x] 4.1 Implement `lib/jobs/reminder.ts` — the daily-reminder job function:
      idempotent (records `last_reminded_on`), overlap-guarded, failures logged.
- [x] 4.2 Implement `lib/jobs/streak.ts` — the streak-check job function:
      idempotent, overlap-guarded, failures logged.
- [x] 4.3 Implement `lib/jobs/scheduler.ts` — register both jobs as `node-cron`
      schedules (timezone-correct cron expressions; no queue, no worker split).

## 5. Data Access Layer

- [x] 5.1 Implement `lib/dal/telegram.ts` — linkage and reminder-preference
      DAL; every function scoped by the session `userId` or a trusted Telegram
      `chat_id`. Follows the C1/C2/C3 isolation pattern.

## 6. Claude harness

- [x] 6.1 Add the `telegram-security-reviewer` sub-agent
      (`.claude/agents/telegram-security-reviewer.md`).
- [x] 6.2 Add the `job-reliability-reviewer` sub-agent
      (`.claude/agents/job-reliability-reviewer.md`) — scoped to cron-job
      reliability: idempotent bodies, overlap guard, timezone-correct
      schedules, failure logging.
- [x] 6.3 Add the `token-leak-check.js` PreToolUse hook
      (`.claude/hooks/token-leak-check.js`) — regex for the Telegram bot-token
      format, denying via JSON-on-stdout / exit-0.
- [x] 6.4 Wire `token-leak-check.js` into `.claude/settings.json` PreToolUse,
      coexisting with the existing `guard-sensitive.js` hook.

## 7. Tests

- [x] 7.1 Write `tests/unit/link-code.test.ts` — DB-free: the SHA-256 hash, the
      300s TTL boundary, the 5-attempt cap, and the no-valid-but-expired-oracle
      behavior.
- [x] 7.2 Write `tests/unit/telegram-bot.test.ts` — drives the bot with an
      in-process fake Telegram API; asserts `/start` and `/status` behavior
      with no network.

## 8. Verification

- [x] 8.1 Run `telegram-security-reviewer` against the Telegram code; resolve
      all findings.
- [x] 8.2 Run `job-reliability-reviewer` against `lib/jobs/`; resolve all
      findings.
- [x] 8.3 Run `dal-isolation-reviewer` against `lib/dal/telegram.ts`.
- [x] 8.4 Confirm `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
      `pnpm test:unit`, and `pnpm build` all pass; confirm `openspec validate`
      is clean and `token-leak-check.js` fires correctly.
