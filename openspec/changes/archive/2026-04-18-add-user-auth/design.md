## Context

Ilm AI is a greenfield Next.js 16 App Router project. C0 shipped the scaffold,
the `.claude/` harness, and OpenSpec — but no application capabilities. This
change adds the first capability, `user-auth`, on which every later feature
(materials library, billing, Telegram bot) depends.

A design document is warranted because this change introduces new external
dependencies, a security-sensitive surface (password hashing, sessions,
cookies), a new data model, and a cross-cutting pattern (the Data Access Layer)
that all later features must follow.

Constraints from `openspec/config.yaml`: Drizzle ORM; Argon2id for password
hashing (never bcrypt or plain SHA); `lib/dal/` scopes every query by
`session.userId`.

## Goals / Non-Goals

**Goals:**
- Email/password and Google OAuth sign-in, JWT sessions in hardened cookies.
- An editable profile page (name, email, learning goal, target date).
- Establish the DAL pattern: `userId` always from the session, cross-user
  access returns 404.
- DB-free unit tests so the Stop hook's `pnpm test:unit` gate needs no Postgres.

**Non-Goals:**
- Email verification, password reset, and 2FA — explicitly deferred (see
  `proposal.md` "Out of scope").
- Role-based authorization — there is one role (the account owner) at this
  stage.

## Decisions

**Auth.js v5 (`next-auth` beta) with `@auth/drizzle-adapter`.**
Auth.js v5 is the locked stack choice and pairs with the Drizzle adapter for
the `users` / `accounts` / `sessions` / `verification_tokens` tables. Chosen
over hand-rolled auth because the OAuth flow, CSRF protection, and cookie
handling are non-trivial and security-sensitive.

**JWT session strategy (not database sessions).**
The Credentials provider (email/password) is incompatible with the database
session strategy in Auth.js v5, so `session: { strategy: "jwt" }` is mandatory.
This also satisfies the project spec's "JWT-based session management"
requirement. The `sessions` table is still created by the adapter migration for
schema completeness and forward compatibility, but JWT is the active strategy.

**Argon2id via `@node-rs/argon2` (parameters m=19456, t=2, p=1).**
`@node-rs/argon2` is a pure-Rust implementation shipped with prebuilt binaries —
no node-gyp / native toolchain at install time, which keeps the demo
reproducible. Parameters `m=19456` KiB, `t=2`, `p=1` are the OWASP-recommended
Argon2id baseline. Considered `bcrypt`: rejected because `config.yaml` mandates
Argon2id.

**Data Access Layer (`lib/dal/`).**
Every function takes `userId` as its first argument, and the caller MUST source
that `userId` from the Auth.js session — never from request input. Read/update
queries are filtered by `userId` in the `WHERE` clause; a miss returns `null`,
which routes translate to a 404. This makes cross-user access indistinguishable
from a non-existent resource, so existence is not leaked. Chosen over scattering
`WHERE userId = ?` across route handlers because a single audited layer is far
easier for the `dal-isolation-reviewer` sub-agent to verify.

**Sign-in rate limiting.**
The Credentials sign-in path throttles attempts per email (fixed window, 10
attempts / 15 min) before touching the database, to blunt online password
guessing. The limiter is in-process — adequate for the demo; a multi-instance
deployment would back it with a shared store. This was added in response to a
`security-auditor` finding.

**Middleware is optimistic, the DAL is authoritative.**
`middleware.ts` does a fast cookie-presence check to redirect obviously
unauthenticated traffic away from `/(app)/*`. It is a UX optimization, not the
security boundary — the DAL's `userId` scoping is the real gate. This matches
Auth.js v5 guidance to not treat middleware as the sole authorization layer.

**DB-free unit tests.**
`password.test.ts` exercises only pure hashing functions. `dal-users.test.ts`
mocks the Drizzle `db` client (via `vi.mock`) so the DAL's isolation logic is
tested without a live Postgres — the Stop hook can run `pnpm test:unit`
anywhere. Behavioral coverage of the real flow lives in the Playwright e2e test.

## Risks / Trade-offs

- [`next-auth` is published only under the `beta` dist-tag] → Mitigation: pin
  the exact build `5.0.0-beta.31` in `package.json`; never float `@beta`.
- [JWT sessions cannot be revoked server-side before expiry] → Mitigation: keep
  the expiry short (30 days max) and rely on cookie clearing on sign-out; true
  revocation is out of scope pre-launch.
- [Optimistic middleware could be mistaken for the authorization boundary] →
  Mitigation: the DAL enforces `userId` scoping on every query; the
  `dal-isolation-reviewer` sub-agent audits this before archive.
- [Mocking the `db` client in unit tests can drift from real Drizzle behavior]
  → Mitigation: the Playwright e2e test covers the real end-to-end path.

## Migration Plan

- Apply migration `lib/db/migrations/0001_user_auth.sql` (creates `users`,
  `accounts`, `sessions`, `verification_tokens`).
- No production data exists pre-launch, so no data backfill is required.
- Rollback: drop the four tables, delete `middleware.ts` and `lib/auth/`. See
  `proposal.md` "Rollback plan".

## Open Questions

- None blocking. Email verification and password reset are deferred to a
  follow-up change and tracked in the proposal's "Out of scope" list.
