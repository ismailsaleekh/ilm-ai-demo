// POST /api/stripe/checkout — start a Stripe Checkout session to upgrade to
// Premium.
//
// Security posture:
//   - The user is resolved from the Auth.js session — never from the body.
//   - The Premium price id comes from the environment, never a literal.
//   - A Stripe customer is created once and reused (the customer-id ⇄ userId
//     link the webhook later resolves); a repeat upgrade attempt does not
//     create a duplicate customer.
//
// The browser POSTs here; the route replies with the Stripe-hosted Checkout
// URL, and the billing page redirects to it.

import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { stripe } from "@/lib/stripe/client";
import { PREMIUM_PRICE_ID } from "@/lib/stripe/products";
import { isStripeBillingConfigured } from "@/lib/config/integrations";
import { sessionUserFromSession } from "@/lib/dal/sessions";
import {
  getStripeCustomerId,
  getActiveTier,
  linkStripeCustomer,
} from "@/lib/dal/subscription";

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

// Wrapped with the Auth.js `auth()` helper so the session resolves inside the
// request scope (`req.auth`). A standalone `auth()` call inside a Route
// Handler under Next.js 16 throws `headers() outside a request scope`.
export const POST = auth(async (request): Promise<NextResponse> => {
  const sessionUser = sessionUserFromSession(request.auth);
  if (!sessionUser) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  // Graceful degradation (H-5): when Stripe is not configured — a placeholder
  // or empty secret key, or no Premium price id — never call the Stripe API
  // with a doomed credential. The billing page already shows a "demo mode"
  // state instead of an upgrade button, so this is a defense-in-depth guard
  // for a direct POST; it returns a clean, explicit message, not an opaque
  // 500 from a thrown Stripe error.
  if (!isStripeBillingConfigured() || !PREMIUM_PRICE_ID) {
    return NextResponse.json(
      {
        error:
          "Billing is in demo mode — Stripe is not configured in this " +
          "environment.",
      },
      { status: 503 },
    );
  }

  // Already Premium — nothing to upgrade.
  if ((await getActiveTier(sessionUser.id)) === "premium") {
    return NextResponse.json(
      { error: "You are already on the Premium plan." },
      { status: 409 },
    );
  }

  // Reuse the Stripe customer if one already exists for this user.
  let customerId = await getStripeCustomerId(sessionUser.id);
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: sessionUser.email,
      metadata: { userId: sessionUser.id },
    });
    customerId = customer.id;
    // Establish the customer-id ⇄ userId link before Checkout, so the
    // webhook can resolve the resulting subscription back to this user.
    await linkStripeCustomer(sessionUser.id, customerId);
  }

  const checkout = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: PREMIUM_PRICE_ID, quantity: 1 }],
    success_url: `${appUrl()}/billing?upgraded=1`,
    cancel_url: `${appUrl()}/billing?canceled=1`,
    // Carry the userId so a checkout.session.completed event is attributable
    // even before the subscription row is fully populated.
    client_reference_id: sessionUser.id,
    metadata: { userId: sessionUser.id },
  });

  if (!checkout.url) {
    return NextResponse.json(
      { error: "Could not start checkout." },
      { status: 502 },
    );
  }

  return NextResponse.json({ url: checkout.url });
});
