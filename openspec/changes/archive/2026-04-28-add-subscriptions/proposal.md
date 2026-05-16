# Proposal: add-subscriptions

## Intent
Give Ilm AI a two-tier subscription model — a free tier capped at 5 materials
and an unlimited Premium tier — billed through Stripe, so the materials
library has a sustainable commercial shape and the free-tier cap is enforced
on the C2 upload path.

## Scope
**In scope:**
- Two tiers: **Free** (at most 5 materials) and **Premium** (unlimited).
- Stripe Checkout flow for upgrading to Premium.
- Stripe customer portal for managing or cancelling an existing subscription.
- A Stripe webhook receiver covering the subscription lifecycle:
  `checkout.session.completed`, `customer.subscription.updated`,
  `customer.subscription.deleted`, `invoice.payment_failed`.
- Webhook security: raw-body signature verification via
  `stripe.webhooks.constructEvent`; unknown event types answered with 200.
- Idempotent event processing via a UNIQUE constraint on
  `stripe_events.event_id` — insert-then-process in the same transaction.
- An in-app billing page: current plan, an upgrade button, a manage-billing
  button.
- Free-tier cap enforcement wired into the existing C2 upload path
  (`app/api/uploads/presign` and the `finalizeUpload` / `savePastedText`
  server actions).
- DAL isolation extended to `lib/dal/subscription.ts` (`getActiveTier`).

**Out of scope:**
- Annual plans, coupons, proration UI, or multiple Premium tiers — one
  Premium price only.
- Invoicing / tax handling beyond what Stripe Checkout provides.
- Usage-based / metered billing.
- Refund flows beyond the Stripe-hosted customer portal.
- Telegram-bot billing notices (F4 territory).

## Approach
- The official Stripe Node SDK (`stripe`, already pinned in `package.json`)
  is wrapped in `lib/stripe/client.ts` — one shared client, secret from
  `process.env`, with a pinned `apiVersion`.
- `lib/stripe/products.ts` reads the Free/Premium price IDs from env so no
  Stripe identifier is ever a source literal.
- The webhook route reads the **raw** request body via `req.text()` — never
  `req.json()`, because JSON re-serialization changes whitespace and breaks
  the signature — and verifies it with `stripe.webhooks.constructEvent`.
  Unknown event types return 200 so Stripe does not enter a retry storm.
- Idempotency: `recordEvent` inserts a `stripe_events` row inside a
  transaction; the UNIQUE constraint on `event_id` makes a re-delivery a
  no-op. The webhook returns 200 immediately on a duplicate. A row inserted
  but left `status='queued'` (a crash between insert and side effect) is
  re-run on the next delivery; a `status='processed'` row is never re-run.
- Per-type handlers (`lib/stripe/webhook/handlers/*`) **refetch** the
  subscription from the Stripe API rather than trusting the webhook payload —
  this defends against out-of-order delivery.
- The free-tier cap is enforced in the upload path: `getActiveTier(userId)`
  plus a count of the user's materials; a Free user at 5 materials is
  refused before a presigned POST is issued.
- Follows the C1/C2 DAL pattern exactly: `lib/dal/subscription.ts` takes a
  `userId` sourced from the session, never from request input.

## Rollback plan
- Drop the tables `subscriptions` and `stripe_events`.
- Remove `lib/stripe/`, `lib/dal/subscription.ts`, the
  `app/(app)/billing/` page, and `app/api/stripe/{checkout,portal,webhook}/`.
- Revert the cap check in `app/api/uploads/presign/route.ts` and the
  `finalizeUpload` / `savePastedText` server actions — uploads become
  uncapped again.
- No production data exists pre-launch, so there is no billing-data-loss
  risk; in-flight Stripe subscriptions would simply stop being mirrored.

## Why
Feature three of four. A learning-materials manager needs a way to pay for
itself, and Stripe Checkout + webhooks is the standard shape. This is also
the highest-stakes feature for the verification harness: Stripe's own 2026
benchmark documented the specific things AI agents get wrong with webhook
receivers — missing signature verification, parsing JSON before verifying,
4xx for unknown event types (which triggers retry storms), and no
idempotency. C3 encodes those guarantees at the spec level, behind three
review sub-agents, a webhook-conventions skill, and a `CODEOWNERS` human
gate.

## What Changes
- Add `lib/stripe/client.ts` — the shared Stripe SDK client (secret from env).
- Add `lib/stripe/products.ts` — Free/Premium price IDs and tier mapping
  from env.
- Add `lib/stripe/webhook/verify.ts` — `constructEvent` on the raw body.
- Add `lib/stripe/webhook/idempotency.ts` — `recordEvent` (insert-then-process
  against the `stripe_events` UNIQUE constraint) and `markEventProcessed`.
- Add `lib/stripe/webhook/handlers/` — one handler per event type, each
  refetching subscription state from the Stripe API, plus a `dispatch`.
- Add `lib/dal/subscription.ts` — `getActiveTier(userId)` and the
  subscription upsert helpers, every function scoped by `userId`.
- Add the `subscriptions` and `stripe_events` tables to the Drizzle schema,
  plus migration `0003_subscriptions.sql` (both protected paths — the edits
  carry `// human-approved:` markers).
- Add `app/api/stripe/checkout/route.ts`, `portal/route.ts`, and
  `webhook/route.ts` (the webhook route is a protected path).
- Add `app/(app)/billing/page.tsx` — the in-app subscription page.
- Wire the free-tier cap into `app/api/uploads/presign/route.ts` and the
  `finalizeUpload` / `savePastedText` server actions.
- Add three review sub-agents: `webhook-security-reviewer`,
  `webhook-idempotency-reviewer`, `stripe-state-reviewer`.
- Add the `stripe-webhooks` project skill
  (`.claude/skills/stripe-webhooks/`).
- Add `CODEOWNERS` at the repo root gating the webhook route.

## Capabilities

### New Capabilities
- `subscriptions`: two-tier (Free/Premium) Stripe-billed subscriptions —
  Checkout, the customer portal, a signature-verified and idempotent webhook
  receiver for the subscription lifecycle, and free-tier cap enforcement on
  the materials upload path.

### Modified Capabilities
<!-- None as an OpenSpec spec delta — `subscriptions` is a new capability.
     It does change the runtime behavior of the materials upload path by
     adding a free-tier cap, but the `materials-library` spec's "within the
     size limit" upload requirement is unchanged; the cap is a NEW
     `subscriptions` requirement that the upload path consults. -->

## Impact
- **New dependencies:** none — `stripe` 22.1.1 is already pinned in
  `package.json` (pinned at C0 for this feature).
- **Database:** new tables `subscriptions`, `stripe_events`; migration
  `lib/db/migrations/0003_subscriptions.sql`.
- **Routing:** new `(app)/billing` page; `app/api/stripe/{checkout,portal,
  webhook}` routes.
- **Code:** new `lib/stripe/`; `lib/dal/` gains `subscription.ts`;
  `lib/db/schema.ts` extended (a protected path — the edit carries a
  `// human-approved:` marker); the C2 upload path gains a cap check.
- **Environment:** `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (already
  present in `.env.example`), plus new `STRIPE_PRICE_PREMIUM`,
  `STRIPE_PORTAL_RETURN_URL`, and `APP_URL`.
- **Harness:** three new review sub-agents; a new `stripe-webhooks` skill; a
  new repo-root `CODEOWNERS` file.
