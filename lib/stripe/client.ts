// Shared Stripe SDK client for Ilm AI.
//
// One `Stripe` instance, reused everywhere billing code runs: the Checkout
// and portal routes, and the webhook handlers. The secret key comes ONLY from
// `process.env.STRIPE_SECRET_KEY` — never a source literal — so a key is
// never committed and the `webhook-security-reviewer` sub-agent's "secret
// from env" check passes.
//
// `apiVersion` is pinned to the version the SDK (stripe 22.1.1) was generated
// against, so a Stripe-side default-version change cannot silently alter the
// shapes this code depends on.
//
// GRACEFUL DEGRADATION (defect H-5): the previous code used
// `process.env.STRIPE_SECRET_KEY ?? placeholder`. The `??` operator only
// substitutes the fallback when the value is `undefined` — an
// `STRIPE_SECRET_KEY=` line in `.env` produces an EMPTY STRING, which `??`
// passes straight through to `new Stripe("")`, and the Stripe constructor
// THROWS on an empty string at module-import time, crashing the build and
// every route that imports billing code. The fix routes the decision through
// `isStripeSecretConfigured()` (which treats empty / whitespace / placeholder
// all as "not configured") and only ever hands the `Stripe` constructor a
// known-valid string. The app therefore never throws at import — whether the
// key is unset, empty, a placeholder, or real.

import Stripe from "stripe";

import { isStripeSecretConfigured } from "@/lib/config/integrations";

/**
 * A syntactically-valid placeholder secret key used when `STRIPE_SECRET_KEY`
 * is unset, empty, or a demo placeholder. The Stripe SDK constructor rejects
 * an empty string, so importing this module must never pass `""`; it always
 * passes either the configured key or this placeholder. The placeholder is
 * NOT a usable key — any real Stripe API call made with it fails fast against
 * Stripe, which is the correct "billing is not configured" behavior. No
 * genuine secret is ever a source literal.
 */
const PLACEHOLDER_SECRET_KEY = "sk_test_unconfigured_placeholder";

/**
 * Whether a real Stripe secret key is configured. Re-exported from the shared
 * integration-config module so billing routes can branch on it without
 * importing the client at all (the client is import-safe regardless, but a
 * route that wants to *avoid* a doomed Stripe call checks this first).
 */
export { isStripeSecretConfigured } from "@/lib/config/integrations";

/**
 * The secret key actually handed to the SDK constructor.
 *
 * `isStripeSecretConfigured()` is the single source of truth: when it reports
 * the env var is a real key we use it verbatim; otherwise we substitute the
 * placeholder so the constructor never sees an empty string. This guarantees
 * `new Stripe(...)` below cannot throw, in EVERY env state — unset, empty
 * (`STRIPE_SECRET_KEY=`), whitespace, placeholder, or real.
 */
const STRIPE_SECRET_KEY = isStripeSecretConfigured()
  ? process.env.STRIPE_SECRET_KEY!.trim()
  : PLACEHOLDER_SECRET_KEY;

// Reuse the client across hot-reloads in development.
const globalForStripe = globalThis as unknown as { __ilmStripe?: Stripe };

export const stripe =
  globalForStripe.__ilmStripe ??
  new Stripe(STRIPE_SECRET_KEY, {
    // Pinned to the SDK's generated version — deterministic object shapes.
    apiVersion: "2026-04-22.dahlia",
    typescript: true,
    appInfo: { name: "ilm-ai-demo" },
  });

if (process.env.NODE_ENV !== "production") globalForStripe.__ilmStripe = stripe;

export type { Stripe };
