// In-app billing-history retrieval.
//
// Project spec F3 lists "billing history" as part of the in-app subscription
// management page (defect H-4 — the app previously delegated ALL history to
// the Stripe customer portal, a spec divergence). This module fetches a
// user's recent invoices from Stripe and shapes them into a small,
// render-ready view the billing page lists directly.
//
// GRACEFUL DEGRADATION (R3): when Stripe is not configured — a placeholder /
// empty secret key — this NEVER calls the Stripe API (which would throw with
// a fake key). It returns a `notConfigured` view so the billing page renders
// an honest "demo mode" empty state. A user with no Stripe customer yet
// (every Free user who has not started a Checkout) returns an `empty` view.
// Any unexpected Stripe error is caught and degrades to `unavailable` — the
// billing page still renders, history just shows a soft "couldn't load"
// note. Billing history never crashes the page.

import { stripe } from "@/lib/stripe/client";
import { isStripeSecretConfigured } from "@/lib/config/integrations";

/** One invoice row, shaped for direct rendering. */
export type InvoiceLine = {
  /** Stripe invoice id — stable React key. */
  id: string;
  /** Invoice creation time. */
  created: Date;
  /** Amount due, in the invoice's minor units (e.g. cents). */
  amountDue: number;
  /** ISO 4217 currency code, upper-cased for display. */
  currency: string;
  /** Stripe invoice status (`paid`, `open`, `void`, `uncollectible`, …). */
  status: string;
  /** Hosted invoice page URL, when Stripe provides one. */
  hostedInvoiceUrl: string | null;
  /** Hosted PDF URL, when Stripe provides one. */
  invoicePdf: string | null;
};

/**
 * The billing-history view the billing page renders.
 *
 *   - `notConfigured` — Stripe is not configured (demo mode). No API call.
 *   - `empty`         — Stripe is configured and the user has no invoices
 *                       yet (e.g. a Free user who never started Checkout).
 *   - `ready`         — invoices were fetched; `invoices` holds them.
 *   - `unavailable`   — an unexpected Stripe error; history is shown as a
 *                       soft failure note, the rest of the page is fine.
 */
export type BillingHistoryView =
  | { state: "notConfigured" }
  | { state: "empty" }
  | { state: "ready"; invoices: InvoiceLine[] }
  | { state: "unavailable" };

/** How many recent invoices the in-app history lists. */
const HISTORY_LIMIT = 12;

/**
 * Fetch the recent billing history for a user.
 *
 * @param stripeCustomerId - the user's Stripe customer id, or `null` when the
 *   user has no Stripe customer yet. The caller MUST source this from the
 *   subscriptions DAL keyed by the session `userId` — never from request
 *   input — so a user can never read another user's invoices.
 */
export async function getBillingHistory(
  stripeCustomerId: string | null,
): Promise<BillingHistoryView> {
  // Demo mode: no real Stripe key — do not touch the Stripe API.
  if (!isStripeSecretConfigured()) {
    return { state: "notConfigured" };
  }

  // A user with no Stripe customer has, by definition, no invoices.
  if (!stripeCustomerId) {
    return { state: "empty" };
  }

  try {
    const page = await stripe.invoices.list({
      customer: stripeCustomerId,
      limit: HISTORY_LIMIT,
    });

    if (page.data.length === 0) {
      return { state: "empty" };
    }

    const invoices: InvoiceLine[] = page.data.map((invoice) => ({
      id: invoice.id ?? `invoice-${invoice.created}`,
      created: new Date(invoice.created * 1000),
      amountDue: invoice.amount_due,
      currency: (invoice.currency ?? "usd").toUpperCase(),
      status: invoice.status ?? "unknown",
      hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
      invoicePdf: invoice.invoice_pdf ?? null,
    }));

    return { state: "ready", invoices };
  } catch (err) {
    // A Stripe-side failure must never crash the billing page — degrade to a
    // soft "unavailable" note and keep the rest of the page rendering.
    console.error("[billing-history] failed to load invoices", err);
    return { state: "unavailable" };
  }
}

/**
 * Format an invoice amount for display, e.g. `1500` + `USD` → `"$15.00"` when
 * the currency has a known symbol, else `"15.00 USD"`. Stripe amounts are in
 * the currency's minor unit; this assumes a 2-decimal currency, which covers
 * USD/EUR/GBP and every currency this demo would plausibly use.
 */
export function formatInvoiceAmount(
  amountMinor: number,
  currency: string,
): string {
  const major = (amountMinor / 100).toFixed(2);
  const symbols: Record<string, string> = {
    USD: "$",
    EUR: "€",
    GBP: "£",
  };
  const symbol = symbols[currency.toUpperCase()];
  return symbol ? `${symbol}${major}` : `${major} ${currency.toUpperCase()}`;
}
