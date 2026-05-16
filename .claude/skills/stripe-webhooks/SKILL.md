---
name: stripe-webhooks
description: Conventions for implementing Stripe (and provider) webhook
  receivers — raw-body signature verification, idempotency keys, refetch-don't-trust,
  and 2xx-for-unknown-events. Use when implementing or modifying any webhook
  route or webhook event handler.
user-invocable: false
paths: app/api/stripe/**, app/api/telegram/**, lib/stripe/webhook/**
---

## Webhook conventions for this project

A webhook receiver is a public, internet-reachable endpoint that triggers
state changes. Treat every request as hostile until verified, and every
delivery as a possible duplicate.

1. **Read the RAW body — `req.text()`, never `req.json()`.** The provider
   signs the exact bytes of the request body. `req.json()` parses them, and
   re-serialization is not byte-identical (whitespace, key order, number
   formatting), so a JSON round-trip silently breaks signature verification.

2. **Verify with the provider SDK, never a hand-rolled HMAC.**
   `stripe.webhooks.constructEvent(rawBody, signatureHeader, secret)` checks
   the HMAC, the timestamp tolerance (replay defense), and parses — in one
   call. A hand-rolled check invites timing-unsafe comparisons and a missing
   timestamp check.

3. **The signing secret comes from the environment.** Read
   `process.env.STRIPE_WEBHOOK_SECRET` — never a source literal. A request
   with a missing or invalid signature is rejected with a 400.

4. **Idempotency via a UNIQUE constraint on the event id.** The provider
   guarantees at-LEAST-once delivery. Put a UNIQUE constraint on the event-id
   column (`stripe_events.event_id`) and use insert-then-process: insert the
   id first, run the side effect only if the insert was new. A re-delivery
   hits the constraint and the route returns 200 with no side effect.

5. **Recover a crash between insert and side effect.** A ledger row left
   `status='queued'` means a prior delivery inserted the row but crashed
   before its effect. Re-process such a row on the next delivery — do not
   skip it as a "duplicate". Handlers must be convergent (refetch + upsert)
   so a re-run is safe.

6. **Unknown event types return 200, never 4xx.** The provider retries any
   non-2xx response for days. A 4xx on an event type you do not handle is a
   retry storm against an endpoint that can never succeed. Acknowledge and
   ignore.

7. **Refetch state from the API — never trust the payload.** Webhook delivery
   is unordered. Handlers must refetch the current object from the provider
   API (`stripe.subscriptions.retrieve`) and write that, so a stale or
   out-of-order event still converges to the true current state.

## Why this matters

See `references/webhook-threat-model.md` for the threat model, the Stripe
retry behavior, and the verification checklist the `webhook-security-reviewer`,
`webhook-idempotency-reviewer`, and `stripe-state-reviewer` sub-agents apply.
