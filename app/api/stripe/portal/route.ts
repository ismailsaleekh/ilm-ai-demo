// POST /api/stripe/portal — open the Stripe-hosted customer portal so a
// Premium user can manage or cancel their subscription and see billing
// history.
//
// Security posture:
//   - The user is resolved from the Auth.js session — never from the body.
//   - The portal session is created for THIS user's Stripe customer only,
//     looked up by the session userId; a user can never reach another user's
//     billing.

import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { stripe } from "@/lib/stripe/client";
import { isStripeSecretConfigured } from "@/lib/config/integrations";
import { sessionUserFromSession } from "@/lib/dal/sessions";
import { getStripeCustomerId } from "@/lib/dal/subscription";

function returnUrl(): string {
  return (
    process.env.STRIPE_PORTAL_RETURN_URL ??
    `${process.env.APP_URL ?? "http://localhost:3000"}/billing`
  );
}

// Wrapped with the Auth.js `auth()` helper so the session resolves inside the
// request scope (`req.auth`). A standalone `auth()` call inside a Route
// Handler under Next.js 16 throws `headers() outside a request scope`.
export const POST = auth(async (request): Promise<NextResponse> => {
  const sessionUser = sessionUserFromSession(request.auth);
  if (!sessionUser) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  // Graceful degradation (H-5): never open a portal session against a
  // placeholder / empty Stripe secret key — return a clean "demo mode"
  // message rather than letting a thrown Stripe error surface as an opaque
  // 500. The billing page already hides the "Manage billing" button in demo
  // mode; this is the defense-in-depth guard for a direct POST.
  if (!isStripeSecretConfigured()) {
    return NextResponse.json(
      {
        error:
          "Billing is in demo mode — Stripe is not configured in this " +
          "environment.",
      },
      { status: 503 },
    );
  }

  // The Stripe customer is scoped to the session user.
  const customerId = await getStripeCustomerId(sessionUser.id);
  if (!customerId) {
    return NextResponse.json(
      { error: "No billing account found. Upgrade to Premium first." },
      { status: 404 },
    );
  }

  const portal = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl(),
  });

  return NextResponse.json({ url: portal.url });
});
