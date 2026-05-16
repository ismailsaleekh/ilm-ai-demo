// The in-app billing-history section of the billing page (defect H-4 —
// spec F3 mandates billing history inside the app, not only in the Stripe
// portal).
//
// This is a server component: it receives the already-fetched
// `BillingHistoryView` (see `lib/stripe/billing-history.ts`) and renders the
// state-appropriate UI. It never fetches — the page does that — so it has no
// loading state of its own.
//
// The four states all render cleanly, so the section is honest in every
// configuration:
//   - notConfigured → "demo mode" empty state (placeholder Stripe).
//   - empty         → "no invoices yet" empty state (configured, no history).
//   - ready         → the invoice list.
//   - unavailable   → a soft "couldn't load" note (Stripe error, page fine).

import type { BillingHistoryView } from "@/lib/stripe/billing-history";
import { formatInvoiceAmount } from "@/lib/stripe/billing-history";

/** Render a date as a short, locale-stable `YYYY-MM-DD`. */
function shortDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function BillingHistory({ view }: { view: BillingHistoryView }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4">
      <h2 className="text-sm font-semibold">Billing history</h2>

      {view.state === "notConfigured" ? (
        <p className="text-sm text-slate-500">
          No invoices yet — billing is in demo mode. Once Stripe is configured,
          every Premium payment appears here with a link to its receipt.
        </p>
      ) : null}

      {view.state === "empty" ? (
        <p className="text-sm text-slate-500">
          No invoices yet. When you upgrade to Premium, your payment history
          will appear here.
        </p>
      ) : null}

      {view.state === "unavailable" ? (
        <p className="text-sm text-slate-500">
          Billing history is temporarily unavailable. Your plan and payments are
          unaffected — please try again shortly.
        </p>
      ) : null}

      {view.state === "ready" ? (
        <ul className="flex flex-col divide-y divide-slate-100">
          {view.invoices.map((invoice) => (
            <li
              key={invoice.id}
              className="flex items-center justify-between gap-3 py-2 text-sm"
            >
              <div className="flex flex-col">
                <span className="font-medium text-slate-900">
                  {formatInvoiceAmount(invoice.amountDue, invoice.currency)}
                </span>
                <span className="text-xs text-slate-500">
                  {shortDate(invoice.created)} · {invoice.status}
                </span>
              </div>
              {(invoice.hostedInvoiceUrl ?? invoice.invoicePdf) ? (
                <a
                  href={
                    (invoice.hostedInvoiceUrl ?? invoice.invoicePdf) as string
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-slate-700 underline"
                >
                  View receipt
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
