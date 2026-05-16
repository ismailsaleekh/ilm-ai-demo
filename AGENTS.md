# Project agent guidance

Ilm AI — a personal learning-materials manager. This file orients an agent (or
a new engineer) working in this repo: the stack, where things live, the
conventions that must not be broken, and the commands to run.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript 6 · Tailwind CSS 4 ·
PostgreSQL 18 · Drizzle ORM · Auth.js v5 · AWS SDK v3 (S3 / MinIO) ·
Stripe · grammY (Telegram) · node-cron · pnpm.

## Layout

- `app/` — Next.js routes (App Router). `app/(auth)/` is the public auth UI;
  `app/(app)/` is session-gated; `app/api/` is route handlers.
- `lib/` — business logic. No React, no route concerns.
- `lib/dal/` — the Data Access Layer. **Every** database query goes through
  here. Nothing in `app/` may import `lib/db` directly.
- `lib/db/` — Drizzle schema (`schema.ts`), the client (`index.ts`), and
  SQL migrations (`migrations/`).
- `tests/unit/` — Vitest unit tests (must be DB-free). `tests/e2e/` —
  Playwright. `docker/` — local Postgres + MinIO via docker-compose.

## Build & test commands

Default to these; run the relevant ones before considering a change done:

```
pnpm typecheck      # tsc --noEmit
pnpm lint           # eslint .
pnpm format:check   # prettier --check .
pnpm test:unit      # vitest run
pnpm test:e2e       # playwright test
pnpm build          # next build
```

## Conventions that must not be broken

- **DAL isolation.** Every `lib/dal/` function takes the caller's `userId` as
  its first argument and scopes every query by it (`WHERE ... AND user_id = ?`).
  A row that belongs to another user must be unreachable — a cross-user or
  unknown id resolves to a 404, never a 403 and never another user's data.
  `userId` comes from the Auth.js session at the call site, never from request
  input.
- **Passwords.** Argon2id only (m=19456 KiB, t=2, p=1) — never bcrypt, never a
  plain hash. Sessions are JWT in HttpOnly + Secure + SameSite cookies.
- **Uploads.** Presigned POST only (never PUT), with a `content-length-range`
  (≤ 25 MB) and an exact `Content-Type` policy. Validate the real bytes by
  magic number; never trust the client-declared type. Object keys are
  server-minted UUIDs (`users/<userId>/<uuid>`).
- **Stripe webhooks.** Read the raw body with `req.text()` (never `req.json()`)
  and verify the signature with `stripe.webhooks.constructEvent`. Processing is
  idempotent via a UNIQUE constraint on `stripe_events.event_id`
  (insert-then-process). Handlers refetch state from the Stripe API rather than
  trusting the webhook payload. Unknown event types return 200.
- **Telegram link codes.** One-time, stored hashed (SHA-256), TTL ≤ 300s, max 5
  verification attempts, with no valid-but-expired oracle.
- **Scheduled jobs.** `lib/jobs/` functions are plain, idempotent, and
  overlap-guarded — no queue, no Redis. Failures are caught and logged, never
  thrown into the node-cron scheduler.
- **Protected files.** `lib/db/schema.ts`, `lib/db/migrations/*`, and webhook
  routes are guarded — edits require an explicit `// human-approved: <date>`
  marker (enforced by `.claude/hooks/guard-sensitive.js`).
- **Tests stay DB-free.** Unit tests must not need a live Postgres, S3, Stripe,
  or Telegram — mock `@/lib/db` and external SDKs so `pnpm test:unit` runs
  anywhere.

## Working on a change

Keep changes scoped and reviewable. Touch the DAL for data access, keep route
handlers thin, add a unit test for any new pure logic, and run the commands
above before finishing. If a change adds or modifies a security-sensitive
surface (auth, uploads, webhooks, the Telegram bot, the DAL), have the matching
reviewer sub-agent in `.claude/agents/` check the diff.
