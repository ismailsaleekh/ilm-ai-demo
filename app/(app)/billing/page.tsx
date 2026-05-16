// Billing page — part of the (app) route group, protected by middleware.ts.
//
// Shows the signed-in user's current plan, the in-app billing history
// (spec F3 — defect H-4), and the right action for the plan:
//   - Free    → an "Upgrade to Premium" button (starts Stripe Checkout).
//   - Premium → a "Manage billing" button (opens the Stripe customer portal).
//
// GRACEFUL DEGRADATION (R3 / H-5): when Stripe is not configured (a
// placeholder / empty `STRIPE_SECRET_KEY`, or no Premium price id) the page
// renders an honest "demo mode" notice, the action button is disabled with an
// explanation, and billing history shows a clean empty state — NOTHING
// opaque-fails on click. With real Stripe keys in `.env` the page is fully
// live.
//
// The page resolves the current user from the session and reads only that
// user's billing view through the DAL — there is no path here that can read
// another user's subscription or invoices.

import { redirect } from "next/navigation";

import { getSessionUser } from "@/lib/dal/sessions";
import {
  getBillingView,
  countMaterials,
  getStripeCustomerId,
} from "@/lib/dal/subscription";
import { FREE_TIER_MATERIAL_CAP } from "@/lib/stripe/products";
import { isStripeBillingConfigured } from "@/lib/config/integrations";
import { getBillingHistory } from "@/lib/stripe/billing-history";
import { BillingActions } from "./billing-actions";
import { BillingHistory } from "./billing-history";

export const metadata = {
  title: "Billing — Ilm AI",
};

export default async function BillingPage() {
  // Defense in depth: middleware redirects unauthenticated traffic, but the
  // page re-checks the session and the DAL scopes every query by userId.
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");

  const [billing, materialCount, stripeCustomerId] = await Promise.all([
    getBillingView(sessionUser.id),
    countMaterials(sessionUser.id),
    getStripeCustomerId(sessionUser.id),
  ]);

  const isPremium = billing.tier === "premium";
  // Demo mode when Stripe billing is not fully configured. The flag drives
  // the demo notice, the disabled action button, and the history empty state.
  const demoMode = !isStripeBillingConfigured();
  const history = await getBillingHistory(stripeCustomerId);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-6 py-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Billing</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your Ilm AI subscription.
        </p>
      </div>

      {demoMode ? (
        <p
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          Billing is in <strong>demo mode</strong> — Stripe is not configured in
          this environment. Checkout and the customer portal are disabled so
          nothing fails unexpectedly. With real Stripe keys in <code>.env</code>{" "}
          the full upgrade flow works.
        </p>
      ) : null}

      <section className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Current plan</h2>
          <span
            className={
              isPremium
                ? "rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white"
                : "rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
            }
          >
            {isPremium ? "Premium" : "Free"}
          </span>
        </div>

        {isPremium ? (
          <p className="text-sm text-slate-600">
            Unlimited materials. Thank you for supporting Ilm AI.
            {billing.status && billing.status !== "active" ? (
              <span className="mt-1 block text-amber-700">
                Subscription status: {billing.status}.
              </span>
            ) : null}
          </p>
        ) : (
          <p className="text-sm text-slate-600">
            Up to {FREE_TIER_MATERIAL_CAP} materials. You are using{" "}
            {materialCount} of {FREE_TIER_MATERIAL_CAP}. Upgrade to Premium for
            an unlimited library.
          </p>
        )}
      </section>

      <BillingActions isPremium={isPremium} demoMode={demoMode} />

      <BillingHistory view={history} />
    </main>
  );
}
