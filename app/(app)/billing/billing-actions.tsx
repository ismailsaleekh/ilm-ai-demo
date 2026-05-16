"use client";

// The billing-page action buttons.
//
//   Free    → "Upgrade to Premium": POST /api/stripe/checkout, then redirect
//             the browser to the Stripe-hosted Checkout URL.
//   Premium → "Manage billing": POST /api/stripe/portal, then redirect to the
//             Stripe customer portal.
//
// GRACEFUL DEGRADATION (R3 / H-5): when Stripe is not configured the page
// passes `demoMode`, and this component renders a clearly DISABLED button
// with an honest "demo mode" note instead of a live control. There is no
// click that opaque-fails — the disabled button cannot be submitted, and the
// API routes also reject a direct POST in demo mode as a second line of
// defense.
//
// Both live routes resolve the user from the session and reply with a Stripe
// URL; this component only kicks off the request and follows the redirect.

import { useState } from "react";

export function BillingActions({
  isPremium,
  demoMode,
}: {
  isPremium: boolean;
  demoMode: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go(endpoint: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !body.url) {
        throw new Error(body.error ?? "Something went wrong.");
      }
      window.location.href = body.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  // Demo mode: Stripe is not configured. Render a disabled control with an
  // honest explanation — never a button that fails opaquely on click.
  if (demoMode) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled
          aria-disabled="true"
          className="cursor-not-allowed self-start rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-400"
        >
          {isPremium ? "Manage billing" : "Upgrade to Premium"}
        </button>
        <p className="text-sm text-slate-500">
          Billing is in demo mode — Stripe is not configured in this
          environment, so checkout and the customer portal are disabled. With
          real Stripe keys in <code>.env</code> this flow works end to end.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {isPremium ? (
        <button
          type="button"
          onClick={() => go("/api/stripe/portal")}
          disabled={busy}
          className="self-start rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {busy ? "Opening…" : "Manage billing"}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => go("/api/stripe/checkout")}
          disabled={busy}
          className="self-start rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {busy ? "Redirecting…" : "Upgrade to Premium"}
        </button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
