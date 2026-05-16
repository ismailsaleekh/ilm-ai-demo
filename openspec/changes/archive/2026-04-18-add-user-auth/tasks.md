## 1. Schema

- [x] 1.1 Add `users`, `accounts`, `sessions`, `verification_tokens` tables to
      `lib/db/schema.ts` (protected path — edit carries a `// human-approved:`
      marker), with the profile columns name, learning_goal, target_date.
- [x] 1.2 Add the Drizzle `db` client module at `lib/db/index.ts`.
- [x] 1.3 Write migration `lib/db/migrations/0001_user_auth.sql` creating the
      four tables and their indexes/constraints.

## 2. Implementation

- [x] 2.1 Add dependencies: `@node-rs/argon2`, `zod`.
- [x] 2.2 Implement `lib/auth/password.ts` — Argon2id hash/verify (m=19456,
      t=2, p=1).
- [x] 2.3 Implement `lib/auth/schemas.ts` — Zod schemas for sign-up, sign-in,
      and profile-update input.
- [x] 2.4 Implement `lib/auth.ts` — Auth.js v5 config: Drizzle adapter,
      Credentials + Google providers, JWT session strategy, hardened cookies.
- [x] 2.5 Add the catch-all route `app/api/auth/[...nextauth]/route.ts`.
- [x] 2.6 Implement `lib/dal/users.ts` and `lib/dal/sessions.ts` — every
      function takes `userId` from the session; cross-user access returns null.
- [x] 2.7 Build `app/(auth)/login/page.tsx` and `app/(auth)/signup/page.tsx`.
- [x] 2.8 Build the profile page under the `(app)` route group with an editable
      form (name, learning goal, target date; email read-only).
- [x] 2.9 Add `middleware.ts` protecting `/(app)/*` (optimistic redirect).

## 3. Tests

- [x] 3.1 Write `tests/unit/password.test.ts` — DB-free Argon2id hash/verify.
- [x] 3.2 Write `tests/unit/dal-users.test.ts` — DB-free, mock the `db` client,
      assert cross-user access returns null.
- [x] 3.3 Write `tests/e2e/auth.spec.ts` — Playwright: sign up, edit profile,
      sign out.

## 4. Verification

- [x] 4.1 Run `security-auditor` against the auth code; resolve all findings.
- [x] 4.2 Run `oauth-flow-reviewer` against the Google provider config.
- [x] 4.3 Run `dal-isolation-reviewer` against `lib/dal/`.
- [x] 4.4 Confirm `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, and
      `pnpm build` all pass; confirm `openspec validate` is clean.
