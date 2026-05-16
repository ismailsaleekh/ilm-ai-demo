# Webhook receiver — threat model & verification checklist

Reference for the `stripe-webhooks` skill. Loaded when a webhook route or
handler is being implemented or reviewed.

## What a webhook receiver is exposed to

A webhook endpoint is a public URL that mutates application state. Its threat
surface:

- **Forged requests.** Anyone who learns the URL can POST to it. Without
  signature verification, an attacker could grant themselves Premium by
  POSTing a fake `checkout.session.completed`.
- **Replayed requests.** A captured genuine request can be re-sent. The
  signature's timestamp check and the idempotency ledger both defend here.
- **Duplicate delivery.** Stripe delivers AT LEAST once — a slow response, a
  network blip, or a Stripe-side retry all cause genuine duplicates. This is
  normal traffic, not an attack, and must be harmless.
- **Out-of-order delivery.** Two events for the same subscription can arrive
  in the wrong order. The handler must converge to the true state regardless.
- **Tampered bodies.** A man-in-the-middle altering the payload must be
  detected — which is exactly what signing the raw bytes provides.

## Stripe retry behavior (why status codes matter)

Stripe considers any `2xx` a success. Any other response — `4xx` OR `5xx` —
is a failure, and Stripe retries with exponential backoff for up to ~3 days.

Consequences:

- Returning `4xx` for an event type you do not handle creates a **retry
  storm**: Stripe keeps re-sending an event that will never succeed. Return
  `200` and ignore unknown types.
- Returning `5xx` because a handler threw also causes retries. If the failure
  is transient, that may be desirable — but uncontrolled it is a storm. This
  project logs handler failures and returns `200`; the `queued` ledger row is
  re-processed on the next genuine delivery, and handlers are convergent.

## Idempotency: insert-then-process

The `stripe_events` table has a UNIQUE constraint on `event_id`. The receiver:

1. `INSERT ... ON CONFLICT (event_id) DO NOTHING` — atomic dedup at the DB.
2. If a row was inserted → the event is new → run the side effect, then mark
   the row `processed`.
3. If the insert conflicted and the existing row is `processed` → it is a
   true replay → return 200, no side effect.
4. If the insert conflicted and the existing row is `queued` → a prior
   delivery crashed between the insert and the side effect → re-process.

The side effect and the `processed` marker commit in one transaction, so the
ledger never claims success for an effect that did not commit.

## Verification checklist

- [ ] Raw body via `req.text()`, never `req.json()`.
- [ ] Signature verified via `stripe.webhooks.constructEvent` (SDK).
- [ ] Signing secret from `process.env`, never a literal.
- [ ] Missing / invalid signature → 400.
- [ ] UNIQUE constraint on `stripe_events.event_id` in schema AND migration.
- [ ] Insert-then-process; a processed replay → 200, no side effect.
- [ ] A `queued` row (crash recovery) is re-processed, not skipped.
- [ ] Side effect + ledger-status update commit in one transaction.
- [ ] Unknown event types → 200, never 4xx.
- [ ] Handlers refetch state from the Stripe API, never trust the payload.
- [ ] A unit test double-delivers an event and asserts one row / one effect.
