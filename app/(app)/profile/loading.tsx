// Segment-level loading UI for /profile.
//
// Scoped deliberately to this leaf segment rather than living at the app
// root: a root-level `loading.tsx` wraps EVERY route in a Suspense boundary,
// which commits a 200 response before a server component can call
// `notFound()` — that turned a cross-user `/library/[collectionId]` probe
// into a 200 instead of a 404. Segment-scoped loading files keep the loading
// UX exactly where data-fetch latency warrants it, without intercepting the
// 404 status of the `[collectionId]` route (which has no `loading.tsx`
// ancestor and therefore reports 404 correctly).

export default function ProfileLoading() {
  return (
    <main
      className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6"
      aria-busy="true"
    >
      <div
        className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-slate-900"
        role="status"
        aria-label="Loading your profile"
      />
      <p className="text-sm text-slate-600">Loading your profile…</p>
    </main>
  );
}
