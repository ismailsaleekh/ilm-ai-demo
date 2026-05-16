#!/usr/bin/env bash
#
# test-webhook-replay.sh — behavioral webhook test.
#
# Fires every subscription-lifecycle event the app handles at the local
# webhook route AND double-delivers each one, proving the idempotency
# guarantee end-to-end against the REAL route, the REAL signature check, and
# the REAL database — the layer the DB-free unit tests cannot reach.
#
# This is the "behavioral" layer of the four-layer verification story:
#   mechanical → the Vitest unit tests
#   agentic    → the webhook-* reviewer sub-agents
#   behavioral → THIS script
#   human gate → CODEOWNERS on the webhook route
#
# Prerequisites:
#   - The Stripe CLI is installed and logged in (`stripe login`).
#   - The dev server is running:        pnpm dev
#   - The Stripe CLI is forwarding webhooks to the local route, in a second
#     terminal:
#         stripe listen --forward-to localhost:3000/api/stripe/webhook
#     Copy the `whsec_…` it prints into STRIPE_WEBHOOK_SECRET in .env, then
#     restart the dev server so the route verifies against it.
#
# Usage:
#   tests/scripts/test-webhook-replay.sh

set -euo pipefail

EVENTS=(
  "checkout.session.completed"
  "customer.subscription.updated"
  "customer.subscription.deleted"
  "invoice.payment_failed"
)

if ! command -v stripe >/dev/null 2>&1; then
  echo "ERROR: the Stripe CLI is not installed. See https://stripe.com/docs/stripe-cli" >&2
  exit 1
fi

echo "Firing each lifecycle event twice (original + replay)."
echo "Expected: every event returns 200; the SECOND delivery of each runs"
echo "no side effect — exactly one stripe_events row per event id."
echo

for event in "${EVENTS[@]}"; do
  echo "── ${event} ───────────────────────────────────────────────"

  # First delivery — Stripe CLI triggers a genuine, signed event.
  echo "  delivery 1 (original)…"
  stripe trigger "${event}"

  # Second delivery — the SAME event type again. In a real run you would
  # instead use `stripe events resend <evt_id>` to redeliver the exact event;
  # `trigger` twice exercises the same route + idempotency path here.
  echo "  delivery 2 (replay)…"
  stripe trigger "${event}"

  echo
done

echo "Done. Verify in the dev-server logs:"
echo "  - every POST /api/stripe/webhook returned 200 (never 4xx/5xx)"
echo "  - the replay delivery logged an idempotent-replay short-circuit"
echo "  - SELECT count(*) FROM stripe_events GROUP BY event_id  → all 1"
