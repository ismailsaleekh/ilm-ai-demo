## Context

`subscriptions` is the third capability shipped to Ilm AI, built on the
`user-auth` identity and the `materials-library` upload path. It introduces
the project's first external billing integration and its first
external-webhook receiver.

A design document is warranted because this change adds a security-sensitive
public surface (an internet-reachable webhook endpoint), a correctness-critical
invariant (exactly-once event processing under at-least-once delivery), a new
data model (`subscriptions`, `stripe_events`), and a cross-cutting behavior
change (the materials upload path now consults a billing-derived cap).

Constraints from `openspec/config.yaml`: Drizzle ORM; `lib/dal/` scopes every
query by `session.userId`; Stripe for billing; unit tests stay DB-free so the
Stop hook can run them anywhere.

## Goals / Non-Goals

**Goals:**
- Two tiers — Free (cap 5 materials) and Premium (unlimited).
- A Stripe Checkout flow to upgrade, and the Stripe customer portal to manage
  or cancel.
- A webhook receiver that verifies signatures on the raw body and processes
  each event at most once.
- Subscription state mirrored into Postgres so the app reads a tier without a
  Stripe round-trip on every request.
- The free-tier cap enforced on the C2 upload path.

**Non-Goals:**
- Annual plans, coupons, proration UIs, metered billing.
- Multiple Premium tiers — exactly one Premium price.
- Reconciliation jobs / Stripe-as-source-of-truth sweeps (a webhook receiver
  plus refetch-in-handler is sufficient for the demo's scale).

## Decisions

**Read the RAW body — `req.text()`, never `req.json()`.**
Stripe signs the exact bytes of the request body. `req.json()` parses and
would force any later re-serialization to verify against, and JSON
re-serialization is not byte-identical (whitespace, key order, number
formatting). The App Router route therefore calls `await req.text()` and
passes that string straight to `stripe.webhooks.constructEvent`. The route is
a protected path in `guard-sensitive.js`, so the edit carries a
`// human-approved:` marker.

**Verify with the Stripe SDK, never hand-rolled HMAC.**
`stripe.webhooks.constructEvent(rawBody, signatureHeader, secret)` performs
the HMAC-SHA256 check, the timestamp-tolerance check (replay defense), and
the parse, in one call. Hand-rolling HMAC invites timing-unsafe comparisons
and missing the timestamp check. The webhook secret comes from
`process.env.STRIPE_WEBHOOK_SECRET` — never a literal.

**Unknown event types return 200, never 4xx.**
Stripe retries any non-2xx response with exponential backoff for up to ~3
days. A 4xx for an event type the app does not handle would therefore create
a retry storm against an endpoint that will never succeed. The `dispatch`
function returns cleanly for an unrecognized `event.type`; the route answers
200.

**Idempotency via a UNIQUE constraint on `stripe_events.event_id`.**
Stripe guarantees at-least-once delivery — the same event can arrive more
than once (genuine retries, or network duplicates). `recordEvent(eventId,
type)` does an `INSERT ... ON CONFLICT (event_id) DO NOTHING` inside a
transaction:
- If the insert created a row, the event is new — the handler runs and the
  row is then marked `status='processed'`.
- If the insert hit the UNIQUE constraint and the existing row is already
  `status='processed'`, `recordEvent` reports "duplicate" and the route
  returns 200 without running any side effect.
- If the existing row is `status='queued'` — meaning a prior delivery
  inserted the row but crashed before the side effect — the event is
  re-processed: the handler is idempotent at the Stripe-state level (it
  upserts subscription state refetched from Stripe), so a re-run converges.

The insert and the subsequent business logic run in the **same transaction**
where the side effect is a database write, so a row is never left orphaned
without its effect committed. The `subscriptions` upsert and the
`stripe_events` status update commit together.

**Handlers REFETCH subscription state from the Stripe API.**
Webhook delivery is not ordered: a `customer.subscription.updated` and a
`customer.subscription.deleted` can arrive out of order. So each handler
calls `stripe.subscriptions.retrieve(...)` (or reads the Checkout session's
expanded subscription) and writes *that* current state — it does not trust
the `status` embedded in the webhook payload. The result is convergent: even
a stale or out-of-order event writes the true current state.

**Subscription state is mirrored into Postgres.**
A `subscriptions` table keyed by `user_id` stores the Stripe customer id,
subscription id, the resolved `tier` (`free` / `premium`), `status`, and the
current period end. `getActiveTier(userId)` reads this table — the hot path
(every upload, every page load) never calls Stripe. The webhook is the only
writer; Checkout creates the initial row.

**Free-tier cap on the upload path.**
A Free user may hold at most 5 materials. The cap is checked in two places
for defense in depth: `app/api/uploads/presign/route.ts` refuses to issue a
presigned POST when a Free user is already at 5 materials, and the
`finalizeUpload` / `savePastedText` server actions re-check before persisting
(a presigned POST could be requested while under the cap and finalized after
another upload pushed the user to the cap). `getActiveTier` plus
`countMaterials` (a scoped `COUNT`) drive the check; Premium is unlimited.

**Data Access Layer (`lib/dal/subscription.ts`).**
Following C1/C2: every exported function takes `userId` as its first
argument, sourced from the Auth.js session, never from request input.
`getActiveTier(userId)` returns `premium` only for a row whose status is
active/trialing and whose period has not lapsed; everything else — including
no row at all — is `free`. The webhook's upsert path is keyed by the Stripe
customer id, which is resolved back to a `user_id` through the same table.

**DB-free unit tests.**
`webhook-verify.test.ts` exercises the signature-verification wrapper with a
mocked Stripe client — a tampered body / bad signature is rejected, a good
signature passes — with no network. `webhook-idempotency.test.ts` mocks the
Drizzle `db` client (the same `vi.mock("@/lib/db")` pattern as
`dal-users.test.ts`) and fires the same event twice, asserting exactly one
row is inserted and exactly one side effect runs. Neither test needs Postgres
or a live Stripe account, so `pnpm test:unit` (the Stop-hook gate) runs
anywhere. The behavioral `tests/scripts/test-webhook-replay.sh` covers the
real Stripe-CLI double-delivery path.

## Risks / Trade-offs

- [Webhook delivery is at-least-once and unordered] → Mitigation: the
  `event_id` UNIQUE constraint makes processing exactly-once; handlers refetch
  from Stripe so an out-of-order event still writes the true current state.
- [A crash between the idempotency insert and the side effect could strand an
  event] → Mitigation: the insert and the side-effect DB write share one
  transaction; a `status='queued'` row is detected and re-processed on the
  next delivery, and handlers are convergent.
- [Mirrored subscription state can drift from Stripe] → Mitigation: every
  lifecycle event refetches and rewrites; the demo scale does not warrant a
  periodic reconciliation sweep (noted as a non-goal).
- [A 4xx on an unknown event would trigger a Stripe retry storm] →
  Mitigation: `dispatch` ignores unknown types and the route always answers
  200 once the signature is valid.
- [Mocking the `db` client could drift from real Drizzle behavior] →
  Mitigation: the behavioral `test-webhook-replay.sh` exercises the real
  endpoint and the real DB.

## Migration Plan

- Apply migration `lib/db/migrations/0003_subscriptions.sql` — creates
  `subscriptions` (one row per user, `user_id` FK to `users`,
  `ON DELETE cascade`) and `stripe_events` (the idempotency ledger, with the
  `UNIQUE` constraint on `event_id`).
- Configure the Stripe account: one Premium product/price, the webhook
  endpoint, and the customer portal. Set `STRIPE_SECRET_KEY`,
  `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PREMIUM`, `STRIPE_PORTAL_RETURN_URL`,
  `APP_URL`.
- No production data exists pre-launch, so no backfill is required.
- Rollback: drop the two tables, remove the Stripe code, and revert the
  upload-path cap check. See `proposal.md` "Rollback plan".

## Open Questions

- None blocking. A periodic Stripe reconciliation job is intentionally
  out of scope and recorded as a non-goal.
