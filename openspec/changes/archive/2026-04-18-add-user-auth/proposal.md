# Proposal: add-user-auth

## Intent
Enable users to sign up, sign in, and manage profile data so that the rest
of the application has a notion of "the current user."

## Scope
**In scope:**
- Email/password sign-up + login
- Google OAuth sign-in
- JWT session in HttpOnly cookies
- Profile page (name, email, learning goal, target date)
- Private-per-user data isolation enforced via DAL

**Out of scope:**
- Email verification (deferred to next change)
- Password reset flow (deferred to next change)
- 2FA (deferred)

## Approach
- Auth.js v5 with Drizzle adapter
- Argon2id for password hashing
- DAL pattern: every query function in lib/dal/ takes a userId from session
- Middleware protects /(app)/* routes optimistically; DAL is the real gate

## Rollback plan
- Drop tables: users, accounts, sessions, verification_tokens
- Remove middleware and auth lib
- No data loss risk pre-launch

## Why
Every other feature in Ilm AI — the materials library, billing, the Telegram
bot — is meaningless without a per-user identity. Authentication is the
foundational capability the rest of the project builds on, so it ships first.
Doing it now also lets us establish the Data Access Layer (DAL) pattern that
every later feature must follow.

## What Changes
- Add Auth.js v5 (`next-auth` beta) with the Drizzle adapter.
- Add a Credentials provider (email/password) and a Google OAuth provider.
- Add Argon2id password hashing (`m=19456, t=2, p=1`) in `lib/auth/password.ts`.
- Add JWT sessions delivered in HttpOnly + Secure + SameSite cookies.
- Add the `users`, `accounts`, `sessions`, and `verification_tokens` tables to
  the Drizzle schema, plus migration `0001_user_auth.sql`.
- Add `lib/dal/` — the Data Access Layer — where every function takes a
  `userId` sourced from the session and cross-user access returns 404.
- Add sign-up, login, and profile pages, and `middleware.ts` protecting the
  `/(app)/*` route group.
- Add three review sub-agents: `security-auditor`, `oauth-flow-reviewer`,
  `dal-isolation-reviewer`.

## Capabilities

### New Capabilities
- `user-auth`: account creation, sign-in (email/password + Google OAuth), JWT
  session management, the editable user profile, and per-user data isolation
  enforced through the Data Access Layer.

### Modified Capabilities
<!-- None — this is the first capability shipped. -->

## Impact
- **New dependencies:** `@node-rs/argon2` (password hashing), `zod` (input
  validation). `next-auth` and `@auth/drizzle-adapter` are already pinned.
- **Database:** new tables `users`, `accounts`, `sessions`,
  `verification_tokens`; migration `lib/db/migrations/0001_user_auth.sql`.
- **Routing:** new `(auth)` and `(app)` route groups; `middleware.ts` added.
- **Code:** new `lib/auth/`, `lib/dal/`; `lib/db/schema.ts` populated (a
  protected path — the edit carries a `// human-approved:` marker).
- **Environment:** `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`
  (already present in `.env.example`).
