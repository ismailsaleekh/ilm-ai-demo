## 1. Schema

- [x] 1.1 Add `subscriptions` and `stripe_events` tables to `lib/db/schema.ts`
      (protected path — edit carries a `// human-approved:` marker).
      `subscriptions`: one row per user (`user_id` FK), Stripe customer id,
      subscription id, `tier` (`free`/`premium`), `status`, current period
      end. `stripe_events`: the idempotency ledger — `event_id` with a UNIQUE
      constraint, `type`, `status` (`queued`/`processed`), timestamps.
- [x] 1.2 Write migration `lib/db/migrations/0003_subscriptions.sql` creating
      both tables, the `user_id` FK (`ON DELETE cascade`), the UNIQUE
      constraint on `stripe_events.event_id`, and supporting indexes.

## 2. Stripe client & products

- [x] 2.1 Implement `lib/stripe/client.ts` — one shared Stripe SDK client;
      the secret comes from `process.env.STRIPE_SECRET_KEY`, never a literal;
      pin an `apiVersion`.
- [x] 2.2 Implement `lib/stripe/products.ts` — the Free/Premium tier model;
      the Premium price id is read from `process.env.STRIPE_PRICE_PREMIUM`;
      the Free-tier material cap (5) is defined here.

## 3. Webhook receiver

- [x] 3.1 Implement `lib/stripe/webhook/verify.ts` — `constructEvent` on the
      RAW body string; the webhook secret from `process.env`.
- [x] 3.2 Implement `lib/stripe/webhook/idempotency.ts` — `recordEvent`
      (insert-then-process against the `stripe_events` UNIQUE constraint, in a
      transaction) and `markEventProcessed`.
- [x] 3.3 Implement `lib/stripe/webhook/handlers/checkoutCompleted.ts`,
      `subscriptionUpdated.ts`, `subscriptionDeleted.ts`, `paymentFailed.ts` —
      each REFETCHES subscription state from the Stripe API, never trusting
      the payload — plus an `index.ts` `dispatch` that returns cleanly for
      unknown event types.
- [x] 3.4 Implement `app/api/stripe/webhook/route.ts` (protected path — edit
      carries a `// human-approved:` marker): read raw body via `req.text()`,
      verify, idempotency check, dispatch; unknown types and replays return
      200.

## 4. Checkout, portal, billing page

- [x] 4.1 Implement `app/api/stripe/checkout/route.ts` — creates a Stripe
      Checkout session for the Premium price; the user comes from the session.
- [x] 4.2 Implement `app/api/stripe/portal/route.ts` — creates a Stripe
      customer-portal session for the signed-in user's Stripe customer.
- [x] 4.3 Implement `lib/dal/subscription.ts` — `getActiveTier(userId)` and
      the subscription upsert helpers, every function scoped by `userId`.
- [x] 4.4 Build `app/(app)/billing/page.tsx` — current plan, an upgrade
      button (Free) or a manage-billing button (Premium).

## 5. Free-tier cap enforcement

- [x] 5.1 Wire the free-tier cap into `app/api/uploads/presign/route.ts` — a
      Free user already holding 5 materials is refused before a presigned POST
      is issued.
- [x] 5.2 Re-check the cap in the `finalizeUpload` and `savePastedText`
      server actions before persisting a material (defense in depth against a
      presign-then-finalize race).

## 6. Claude harness

- [x] 6.1 Add the `webhook-security-reviewer` sub-agent
      (`.claude/agents/webhook-security-reviewer.md`).
- [x] 6.2 Add the `webhook-idempotency-reviewer` and `stripe-state-reviewer`
      sub-agents.
- [x] 6.3 Add the `stripe-webhooks` project skill
      (`.claude/skills/stripe-webhooks/SKILL.md` + `references/`).
- [x] 6.4 Add `CODEOWNERS` at the repo root gating
      `app/api/stripe/webhook/route.ts`.

## 7. Tests

- [x] 7.1 Write `tests/unit/webhook-verify.test.ts` — DB-free, network-free:
      a tampered body / bad signature is rejected, a valid signature passes.
- [x] 7.2 Write `tests/unit/webhook-idempotency.test.ts` — DB-free (mock the
      `db` client): the same event delivered twice creates exactly one row and
      runs exactly one side effect.
- [x] 7.3 Write `tests/scripts/test-webhook-replay.sh` — uses the Stripe CLI
      to fire all four event types and double-deliver each.

## 8. Verification

- [x] 8.1 Run `webhook-security-reviewer`, `webhook-idempotency-reviewer`, and
      `stripe-state-reviewer` against the Stripe code; resolve all findings.
- [x] 8.2 Run `dal-isolation-reviewer` against `lib/dal/subscription.ts`.
- [x] 8.3 Confirm `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
      `pnpm test:unit`, and `pnpm build` all pass; confirm `openspec validate`
      is clean.
