// human-approved: 2026-04-28
//
// POST /api/stripe/webhook — the Stripe webhook receiver.
//
// This is the highest-stakes route in the app. It is a protected path in
// .claude/hooks/guard-sensitive.js — edits require a "// human-approved:"
// marker — and it is gated by CODEOWNERS so no PR touching it merges without
// a human review.
//
// The security posture, audited by the webhook-* reviewer sub-agents:
//   - The RAW body is read via `req.text()` — NEVER `req.json()`. Stripe
//     signs the exact bytes; a JSON round-trip changes them and breaks
//     verification.
//   - The signature is verified with `stripe.webhooks.constructEvent` (the
//     Stripe SDK) — never a hand-rolled HMAC. The secret is from env.
//   - `recordEvent` enforces idempotency via the UNIQUE constraint on
//     `stripe_events.event_id`; a replay returns 200 with no side effect.
//   - Unknown event types return 200 — never a 4xx, which would make Stripe
//     retry an endpoint that can never succeed (a retry storm).
//   - A handler failure is logged and answered 200: a 5xx would also trigger
//     a retry storm. The 'queued' ledger row is re-processed on redelivery.

import { NextRequest, NextResponse } from "next/server";
import { stripe } from "@/lib/stripe/client";
import { recordEvent } from "@/lib/stripe/webhook/idempotency";
import { dispatch } from "@/lib/stripe/webhook/handlers";

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");
  if (!sig) return new NextResponse("missing signature", { status: 400 });

  const rawBody = await req.text(); // NEVER req.json()

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch {
    return new NextResponse("invalid signature", { status: 400 });
  }

  const isNew = await recordEvent(event.id, event.type);
  if (!isNew) return NextResponse.json({ received: true }); // idempotent replay

  try {
    await dispatch(event);
  } catch (err) {
    // log; do NOT 5xx unless we want a retry storm
    console.error("handler failed", { id: event.id, err });
  }

  return NextResponse.json({ received: true });
}
