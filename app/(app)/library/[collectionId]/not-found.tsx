// Segment-level not-found boundary for /library/[collectionId].
//
// `getCollection` is scoped by the session userId, so a collectionId that
// belongs to another user (or does not exist) resolves to null and the page
// calls `notFound()`. Colocating this boundary with the segment makes Next.js
// resolve the not-found UI at THIS level — which sets the HTTP 404 status on
// the response reliably, rather than rendering the root not-found page with a
// 200 status. Cross-user enumeration is therefore a clean 404, never a 200.

import Link from "next/link";

export default function CollectionNotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col justify-center gap-4 px-6 text-center">
      <p className="text-sm font-semibold text-slate-500">404</p>
      <h1 className="text-2xl font-bold tracking-tight">
        Collection not found
      </h1>
      <p className="text-sm text-slate-600">
        This collection does not exist, or it is not in your library.
      </p>
      <div className="flex justify-center gap-3">
        <Link
          href="/library"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
        >
          Back to library
        </Link>
      </div>
    </main>
  );
}
