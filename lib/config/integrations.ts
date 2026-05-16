// Runtime detection of which external integrations are actually configured.
//
// The three external integrations — Google OAuth, Stripe, and the Telegram
// bot — must DEGRADE GRACEFULLY when their keys are absent or are demo
// placeholders, and must work fully once real keys are supplied in `.env`.
// This module is the single, audited place that answers "is integration X
// configured?" so every consumer (auth pages, billing page, API routes, the
// reminder/streak jobs, the Stripe client) makes the same decision the same
// way.
//
// THE DETECTION RULE — a value counts as "configured" only when it is:
//   - present (not `undefined`),
//   - non-empty after trimming whitespace (an `STRIPE_SECRET_KEY=` line in
//     `.env` yields an empty string, NOT `undefined` — `?? fallback` does not
//     guard it; this is defect H-5), and
//   - not one of the known demo placeholders this repo ships with.
//
// A consumer can then either run the real integration or render an honest
// "demo mode / not configured" state — never an opaque crash on click.

/**
 * Substrings that mark a value as a demo placeholder rather than a real
 * secret. Matching is case-insensitive and substring-based, so any of the
 * placeholders this repo ships in `.env.example` / its own fallbacks — and
 * obvious variants — are caught.
 */
const PLACEHOLDER_MARKERS = [
  "placeholder",
  "unconfigured",
  "replace-with",
  "replace_with",
  "your-",
  "your_",
  "changeme",
  "change-me",
  "example",
  "todo",
  "xxxx",
];

/**
 * The fully-zeroed Telegram token shape (`000000000:...`) used as the bot's
 * own placeholder. A real Telegram token never has an all-zero numeric id, so
 * this is a safe extra signal beyond the substring markers above.
 */
const ZEROED_TELEGRAM_ID = /^0+:/;

/**
 * Whether a single environment value is a usable, real secret.
 *
 * Returns `false` for `undefined`, an empty / whitespace-only string, and any
 * value containing a known placeholder marker. Returns `true` otherwise.
 *
 * Exported so it can be unit-tested directly and reused by callers that need
 * to vet a value this module does not have a dedicated predicate for.
 */
export function isConfiguredValue(value: string | undefined | null): boolean {
  if (value == null) return false;
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_MARKERS.some((marker) => lower.includes(marker))) {
    return false;
  }
  return true;
}

/**
 * Whether Google OAuth is configured — BOTH the client id and the client
 * secret must be real, non-placeholder values. When this is `false` the
 * login / signup pages hide the "Continue with Google" control so a visitor
 * never clicks a button that opaque-fails into a broken OAuth redirect (H-3).
 */
export function isGoogleOAuthConfigured(): boolean {
  return (
    isConfiguredValue(process.env.AUTH_GOOGLE_ID) &&
    isConfiguredValue(process.env.AUTH_GOOGLE_SECRET)
  );
}

/**
 * Whether the Telegram bot token is a real, usable token.
 *
 * Beyond the shared placeholder check, the bot's own fallback token has an
 * all-zero numeric id (`000000000:...`); a real token never does, so that
 * shape is rejected too. When this is `false` the reminder / streak jobs skip
 * bot initialisation entirely instead of logging a caught `401`.
 */
export function isTelegramConfigured(): boolean {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!isConfiguredValue(token)) return false;
  // `isConfiguredValue` already proved `token` is a non-empty string.
  return !ZEROED_TELEGRAM_ID.test(token!.trim());
}

/**
 * Whether the Stripe SECRET KEY is a real, usable key.
 *
 * This is the precise fix for H-5: `lib/stripe/client.ts` previously used
 * `process.env.STRIPE_SECRET_KEY ?? placeholder`, which only substitutes a
 * fallback for `undefined` — an `STRIPE_SECRET_KEY=` line (empty string) slips
 * straight through to `new Stripe("")`, which throws at import time. This
 * predicate treats empty / whitespace / placeholder all as "not configured".
 */
export function isStripeSecretConfigured(): boolean {
  return isConfiguredValue(process.env.STRIPE_SECRET_KEY);
}

/**
 * Whether Stripe is configured well enough to run a real billing flow:
 * Checkout needs BOTH a real secret key AND a real Premium price id. The
 * billing page uses this to choose between the live billing controls and the
 * honest "demo mode" state; the checkout route uses it to fail cleanly.
 */
export function isStripeBillingConfigured(): boolean {
  return (
    isStripeSecretConfigured() &&
    isConfiguredValue(process.env.STRIPE_PRICE_PREMIUM)
  );
}

/**
 * Whether the Stripe webhook receiver is configured — it needs a real secret
 * key (to construct the SDK) and a real webhook signing secret (to verify
 * incoming events).
 */
export function isStripeWebhookConfigured(): boolean {
  return (
    isStripeSecretConfigured() &&
    isConfiguredValue(process.env.STRIPE_WEBHOOK_SECRET)
  );
}
