// Global 404 UI — rendered for unknown routes and for `notFound()` calls
// (e.g. a cross-user collection id in /library/[collectionId]).

import Link from "next/link";

export const metadata = {
  title: "Page not found — Ilm AI",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-6 text-center">
      <p className="text-sm font-semibold text-slate-500">404</p>
      <h1 className="text-2xl font-bold tracking-tight">Page not found</h1>
      <p className="text-sm text-slate-600">
        The page you are looking for does not exist or you do not have access to
        it.
      </p>
      <div className="flex justify-center gap-3">
        <Link
          href="/"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
