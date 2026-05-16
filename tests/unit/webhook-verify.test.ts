import { describe, it, expect, beforeAll } from "vitest";

// DB-free and network-free: this suite proves the Stripe webhook signature
// check. It uses the Stripe SDK's own `generateTestHeaderString` helper to
// mint a genuine signature for a payload + secret entirely offline — no live
// Stripe account, no Postgres — so `pnpm test:unit` (the Stop-hook gate) runs
// anywhere.
//
// What it proves:
//   - A request whose signature matches the raw body + secret is accepted and
//     parsed into a Stripe event.
//   - A tampered body (signed bytes != delivered bytes) is rejected.
//   - A missing signature header is rejected.
//   - A wrong secret is rejected.
// This is the central claim of the Webhook Signature Verification requirement.

// The secret must be set BEFORE the verify module is imported, because
// `verify.ts` reads `process.env.STRIPE_WEBHOOK_SECRET` when it runs.
const TEST_SECRET = "whsec_test_secret_for_unit_tests";
process.env.STRIPE_WEBHOOK_SECRET = TEST_SECRET;

import Stripe from "stripe";
import { verifyStripeSignature } from "@/lib/stripe/webhook/verify";

// A minimal but well-formed Stripe event payload (raw JSON string — the exact
// bytes that get signed).
const EVENT_BODY = JSON.stringify({
  id: "evt_test_verify_001",
  object: "event",
  type: "customer.subscription.updated",
  data: { object: { id: "sub_test_001", object: "subscription" } },
});

let stripe: Stripe;

beforeAll(() => {
  // The Stripe client here is only used for its offline test-header helper —
  // no network call is made.
  stripe = new Stripe("sk_test_dummy", { apiVersion: "2026-04-22.dahlia" });
});

/** Mint a genuine `stripe-signature` header for `body` signed with `secret`. */
function sign(body: string, secret: string): string {
  return stripe.webhooks.generateTestHeaderString({
    payload: body,
    secret,
  });
}

describe("verifyStripeSignature — a valid delivery is accepted", () => {
  it("returns the parsed event when the signature matches the raw body", () => {
    const header = sign(EVENT_BODY, TEST_SECRET);
    const event = verifyStripeSignature(EVENT_BODY, header);
    expect(event.id).toBe("evt_test_verify_001");
    expect(event.type).toBe("customer.subscription.updated");
  });
});

describe("verifyStripeSignature — bad input is rejected", () => {
  it("rejects a body tampered with after signing", () => {
    // The signature is computed over EVENT_BODY, but a different body is
    // delivered — exactly what a man-in-the-middle would produce.
    const header = sign(EVENT_BODY, TEST_SECRET);
    const tampered = EVENT_BODY.replace("sub_test_001", "sub_attacker_999");
    expect(() => verifyStripeSignature(tampered, header)).toThrow();
  });

  it("rejects a missing signature header", () => {
    expect(() => verifyStripeSignature(EVENT_BODY, null)).toThrow(/signature/i);
  });

  it("rejects a signature minted with the wrong secret", () => {
    const header = sign(EVENT_BODY, "whsec_a_different_wrong_secret");
    expect(() => verifyStripeSignature(EVENT_BODY, header)).toThrow();
  });

  it("rejects a syntactically invalid signature header", () => {
    expect(() =>
      verifyStripeSignature(EVENT_BODY, "not-a-signature"),
    ).toThrow();
  });
});
