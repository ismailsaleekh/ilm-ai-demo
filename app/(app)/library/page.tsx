// Library index — part of the (app) route group, protected by middleware.ts.
//
// The page resolves the current user from the session (the DAL is the
// authoritative gate) and loads only that user's collections and materials.
// There is no code path here that can read another user's data.

import { redirect } from "next/navigation";

import { getSessionUser } from "@/lib/dal/sessions";
import { listCollections } from "@/lib/dal/collections";
import { listMaterials } from "@/lib/dal/materials";
import { UploadPanel } from "./upload-panel";
import { CollectionsPanel } from "./collections-panel";
import { MaterialList } from "./material-list";

export const metadata = {
  title: "Your library — Ilm AI",
};

export default async function LibraryPage() {
  // Defense in depth: middleware redirects unauthenticated traffic, but the
  // page re-checks the session itself and the DAL scopes every query by userId.
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");

  const [collections, materials] = await Promise.all([
    listCollections(sessionUser.id),
    listMaterials(sessionUser.id),
  ]);

  const collectionOptions = collections.map((c) => ({
    id: c.id,
    name: c.name,
  }));
  const uncollected = materials.filter((m) => m.collectionId === null);

  // A brand-new user has nothing at all — no collections and no materials.
  // Rather than a screen of bare "(0)" headers (defect H-7), lead with a
  // short welcoming explainer so the first post-signup click is never a
  // blank, unexplained page. The upload + collection forms below are the
  // primary calls to action.
  const isEmptyLibrary = collections.length === 0 && materials.length === 0;

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Your library</h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload learning materials and organize them into collections.
        </p>
      </div>

      {isEmptyLibrary ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5">
          <h2 className="text-sm font-semibold text-slate-800">
            Your library is empty
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Get started by uploading a file (PDF, Word, or plain text) or
            pasting text below. You can also create a collection — like “Cloud
            Architecture” or “Tax Law” — to group related materials.
          </p>
        </div>
      ) : null}

      <UploadPanel />
      <CollectionsPanel collections={collections} />

      <section
        aria-labelledby="uncollected-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="uncollected-heading" className="text-sm font-semibold">
          Uncollected materials ({uncollected.length})
        </h2>
        <MaterialList
          materials={uncollected}
          collections={collectionOptions}
          emptyMessage={
            materials.length === 0
              ? "Nothing uploaded yet — add your first material above."
              : "Every material is filed into a collection. Nice and tidy."
          }
        />
      </section>
    </main>
  );
}
