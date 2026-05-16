// Segment-level loading UI for /billing.
//
// Scoped deliberately to this leaf segment rather than living at the app
// root: a root-level `loading.tsx` wraps EVERY route in a Suspense boundary,
// which commits a 200 response before a server component can call
// `notFound()` — that turned a cross-user `/library/[collectionId]` probe
// into a 200 instead of a 404. Segment-scoped loading files keep the loading
// UX exactly where data-fetch latency warrants it (the billing page fetches
// the subscription view, material count, and Stripe history) without
// intercepting the 404 status of the `[collectionId]` route.

export default function BillingLoading() {
  return (
    <main
      className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6"
      aria-busy="true"
    >
      <div
        className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-slate-900"
        role="status"
        aria-label="Loading billing"
      />
      <p className="text-sm text-slate-600">Loading billing…</p>
    </main>
  );
}
