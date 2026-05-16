// Tier model for Ilm AI's two-tier subscription.
//
// There are exactly two tiers — Free and Premium. Stripe price identifiers
// are environment-supplied, NEVER hard-coded: a price id is account-specific
// and changes between test and live mode, so committing one would break the
// other environment and leak account detail. `lib/stripe/products.ts` is the
// single place those env values are read.

/** The two subscription tiers. */
export type Tier = "free" | "premium";

/**
 * The Free tier's material cap. A Free user may hold at most this many
 * materials; Premium is unlimited. The upload path
 * (`app/api/uploads/presign` + the `finalizeUpload` / `savePastedText`
 * server actions) enforces this number.
 */
export const FREE_TIER_MATERIAL_CAP = 5;

/**
 * The Stripe price id for the Premium plan. Read from the environment so the
 * same code runs against a test-mode and a live-mode Stripe account without a
 * change. Empty until configured — the Checkout route surfaces that as an
 * error rather than calling Stripe with a blank price.
 */
export const PREMIUM_PRICE_ID = process.env.STRIPE_PRICE_PREMIUM ?? "";

/**
 * Resolve the tier a given Stripe subscription status maps to. Only an
 * `active` or `trialing` subscription grants Premium; every other status
 * (`past_due`, `canceled`, `unpaid`, `incomplete`, …) — and no subscription
 * at all — is Free.
 */
export function tierForStatus(status: string | null | undefined): Tier {
  return status === "active" || status === "trialing" ? "premium" : "free";
}

/** Whether a tier has an unlimited materials library. */
export function isUnlimited(tier: Tier): boolean {
  return tier === "premium";
}
