// Stripe webhook signature verification.
//
// THE RULE (audited by `webhook-security-reviewer`): verify the signature
// against the RAW request body, using the Stripe SDK — never a hand-rolled
// HMAC, and never after parsing the body as JSON.
//
// Stripe signs the exact bytes of the request body. `req.json()` parses those
// bytes, and any re-serialization is NOT byte-identical (whitespace, key
// order, number formatting all drift) — so a JSON round-trip silently breaks
// verification. The webhook route therefore passes `await req.text()` (the
// raw string) straight into `verifyStripeSignature`.
//
// `stripe.webhooks.constructEvent` performs the HMAC-SHA256 check, the
// timestamp-tolerance check (replay defense), and the JSON parse in one call.

import { stripe, type Stripe } from "@/lib/stripe/client";

/** The signing secret for the webhook endpoint — from env, never a literal. */
function webhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is not configured.");
  }
  return secret;
}

/**
 * Verify a Stripe webhook delivery and return the parsed event.
 *
 * @param rawBody   the EXACT request body string — `await req.text()`, never
 *                  `req.json()`.
 * @param signature the value of the `stripe-signature` request header.
 * @returns the verified, parsed `Stripe.Event`.
 * @throws  if the signature header is missing, the body was tampered with, or
 *          the timestamp is outside the tolerance window. The webhook route
 *          turns any throw into a 400.
 */
export function verifyStripeSignature(
  rawBody: string,
  signature: string | null,
): Stripe.Event {
  if (!signature) {
    throw new Error("Missing stripe-signature header.");
  }
  // constructEvent throws Stripe.errors.StripeSignatureVerificationError on a
  // bad signature, a tampered body, or a stale timestamp.
  return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret());
}
