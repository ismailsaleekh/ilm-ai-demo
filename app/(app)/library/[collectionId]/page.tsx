// Single-collection view — part of the (app) route group.
//
// `getCollection` is scoped by the session userId, so a `collectionId`
// belonging to another user resolves to null and this page renders a 404.
// Cross-user access is therefore "not found", never a leak of existence.

import { notFound, redirect } from "next/navigation";
import Link from "next/link";

import { getSessionUser } from "@/lib/dal/sessions";
import { getCollection, listCollections } from "@/lib/dal/collections";
import { listMaterialsInCollection } from "@/lib/dal/materials";
import { UploadPanel } from "../upload-panel";
import { MaterialList } from "../material-list";

export default async function CollectionPage({
  params,
}: {
  params: Promise<{ collectionId: string }>;
}) {
  const { collectionId } = await params;

  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");

  // Scoped by userId — a cross-user collectionId resolves to null → 404.
  const collection = await getCollection(sessionUser.id, collectionId);
  if (!collection) notFound();

  const [materials, allCollections] = await Promise.all([
    listMaterialsInCollection(sessionUser.id, collectionId),
    listCollections(sessionUser.id),
  ]);

  const collectionOptions = allCollections.map((c) => ({
    id: c.id,
    name: c.name,
  }));

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-8 px-6 py-12">
      <div>
        <Link href="/library" className="text-sm text-slate-600 underline">
          ← Back to library
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">
          {collection.name}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {materials.length} {materials.length === 1 ? "material" : "materials"}{" "}
          in this collection.
        </p>
      </div>

      <UploadPanel collectionId={collection.id} />

      <section
        aria-labelledby="collection-materials-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="collection-materials-heading" className="text-sm font-semibold">
          Materials
        </h2>
        <MaterialList
          materials={materials}
          collections={collectionOptions}
          emptyMessage={`“${collection.name}” has no materials yet — upload a file or paste text above to add one.`}
        />
      </section>
    </main>
  );
}
