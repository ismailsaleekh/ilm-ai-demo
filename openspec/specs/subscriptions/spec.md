# subscriptions Specification

## Purpose
The subscriptions capability gives Ilm AI a two-tier commercial model — a Free
tier capped at 5 materials and an unlimited Premium tier — billed through
Stripe. It covers the Stripe Checkout upgrade flow, the Stripe-hosted customer
portal, and a signature-verified, idempotent webhook receiver for the
subscription lifecycle (`checkout.session.completed`,
`customer.subscription.updated`, `customer.subscription.deleted`,
`invoice.payment_failed`). It also defines the webhook-security model — raw-body
signature verification, exactly-once event processing via a UNIQUE constraint
on the event id, 200 for unknown event types, and refetch-don't-trust handlers
— and enforces the Free-tier material cap on the materials upload path.

## Requirements
### Requirement: Subscription Tiers
The system MUST offer exactly two subscription tiers: a **Free** tier and a
**Premium** tier. Every authenticated user MUST resolve to exactly one active
tier at any time; a user with no subscription record MUST be treated as
**Free**.

#### Scenario: A new user defaults to Free
- WHEN an authenticated user has never subscribed
- THEN their active tier is Free and they may hold at most 5 materials

#### Scenario: A user with an active Premium subscription is Premium
- WHEN a user has a subscription whose status is active or trialing and whose
  current period has not lapsed
- THEN their active tier is Premium and the materials cap does not apply

### Requirement: Free-Tier Material Cap
The system MUST cap a Free-tier user's library at 5 materials. When a Free
user already holds 5 materials, the upload path MUST refuse a new material —
both when a presigned upload is requested and when an upload or pasted-text
material is finalized. A Premium user's library MUST be unlimited.

#### Scenario: Free user at the cap is refused a new upload
- WHEN a Free-tier user who already holds 5 materials requests an upload
- THEN the system refuses to issue a presigned POST and returns an
  upgrade-required error, and no material is created

#### Scenario: Premium user uploads beyond five materials
- WHEN a Premium-tier user uploads a 6th material
- THEN the upload succeeds because the Free-tier cap does not apply to Premium

### Requirement: Stripe Checkout Upgrade Flow
The system MUST let a Free-tier user upgrade to Premium through a Stripe
Checkout session for the Premium price. The Premium price identifier MUST be
read from the environment, never hard-coded. The user the Checkout session is
created for MUST be taken from the authenticated session, never from request
input.

#### Scenario: Free user starts a Premium upgrade
- WHEN a signed-in Free-tier user begins an upgrade from the billing page
- THEN the system creates a Stripe Checkout session for the Premium price and
  redirects the user to Stripe's hosted checkout

### Requirement: Stripe Customer Portal
The system MUST let a Premium-tier user manage or cancel their subscription
through a Stripe-hosted customer portal session created for that user's
Stripe customer.

#### Scenario: Premium user opens the billing portal
- WHEN a signed-in Premium-tier user chooses to manage billing
- THEN the system creates a Stripe customer-portal session for their Stripe
  customer and redirects them to it

### Requirement: Webhook Signature Verification
The system MUST verify every Stripe webhook request before acting on it. The
handler MUST read the RAW request body via `req.text()` — never `req.json()`,
because JSON re-serialization changes the bytes and breaks the signature. The
signature MUST be verified with `stripe.webhooks.constructEvent`, never a
hand-rolled HMAC. The webhook signing secret MUST come from the environment.
A request whose signature header is missing or invalid MUST be rejected with
a 400.

#### Scenario: A request with a valid signature is accepted
- WHEN Stripe delivers a webhook whose signature matches the raw body and the
  signing secret
- THEN `constructEvent` returns the parsed event and processing continues

#### Scenario: A tampered body is rejected
- WHEN a webhook request arrives whose body has been altered after signing,
  or whose `stripe-signature` header is missing
- THEN `constructEvent` throws (or the header check fails) and the handler
  returns a 400 without running any side effect

### Requirement: Unknown Event Types Return 200
The system MUST respond with a 2xx status to any signature-valid webhook event
whose type it does not handle. The system MUST NOT return a 4xx for an
unhandled event type, because Stripe retries non-2xx responses and a 4xx would
cause a retry storm.

#### Scenario: An unhandled event type is acknowledged
- WHEN Stripe delivers a signature-valid event of a type the system does not
  process
- THEN the handler returns 200 and performs no side effect, so Stripe does not
  retry

### Requirement: Idempotent Event Processing
The system MUST process each delivered webhook event at most once via a
UNIQUE constraint on stripe_events.event_id. Re-delivery of an event the
system has already processed MUST return 200 without re-running side effects.

#### Scenario: Duplicate delivery
- GIVEN a webhook event with event.id "evt_abc123" has been processed and committed
- WHEN Stripe re-delivers the same event
- THEN the handler returns 200, no side effect runs, no duplicate row is created

#### Scenario: Crash between insert and side effect
- GIVEN the handler has inserted into stripe_events but crashed before the side effect
- WHEN Stripe re-delivers the event
- THEN the handler detects the existing row with status='queued' and re-runs the side effect

### Requirement: Subscription Lifecycle Handling
The system MUST handle the Stripe subscription-lifecycle events
`checkout.session.completed`, `customer.subscription.updated`,
`customer.subscription.deleted`, and `invoice.payment_failed`. For each, the
handler MUST refetch the subscription's current state from the Stripe API
rather than trusting the state embedded in the webhook payload, so that
out-of-order delivery still converges to the true current state. The
idempotency-ledger insert and the subscription state write MUST occur in the
same database transaction.

#### Scenario: Checkout completion grants Premium
- WHEN a `checkout.session.completed` event is processed for a successful
  Premium purchase
- THEN the user's subscription record is upserted to Premium with the Stripe
  customer and subscription ids, after refetching the subscription from Stripe

#### Scenario: Subscription deletion downgrades to Free
- WHEN a `customer.subscription.deleted` event is processed
- THEN the user's subscription record is updated so their active tier resolves
  to Free

#### Scenario: A failed payment is recorded
- WHEN an `invoice.payment_failed` event is processed
- THEN the subscription's status is refetched from Stripe and the record is
  updated to reflect the past-due state

### Requirement: Per-User Subscription Isolation
All data-access functions for subscriptions in `lib/dal/subscription.ts` MUST
require a `userId` parameter sourced from the session, never from request
input. Every query MUST be scoped by that `userId`. A user MUST NOT be able to
read or influence another user's subscription state.

#### Scenario: A user reads only their own tier
- WHEN `getActiveTier` is called with the session userId
- THEN it returns that user's tier and never another user's subscription state

