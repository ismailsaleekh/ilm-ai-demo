"use client";

// The collections panel: a create-collection form plus the list of the
// user's collections, each linking to its own page with rename/delete.

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import type { CollectionSummary } from "@/lib/dal/collections";
import {
  createCollectionAction,
  deleteCollectionAction,
  renameCollectionAction,
  type ActionState,
} from "./actions";

export function CollectionsPanel({
  collections,
}: {
  collections: CollectionSummary[];
}) {
  const [state, formAction, pending] = useActionState(
    createCollectionAction,
    undefined as ActionState,
  );

  return (
    <section
      aria-labelledby="collections-heading"
      className="flex flex-col gap-4 rounded-lg border border-slate-200 p-4"
    >
      <h2 id="collections-heading" className="text-sm font-semibold">
        Collections
      </h2>

      <form action={formAction} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-xs font-medium">
          New collection name
          <input
            name="name"
            type="text"
            required
            placeholder="e.g. Cloud Architecture"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="self-start rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create collection"}
        </button>
        {state?.status === "error" ? (
          <p role="alert" className="text-sm text-red-600">
            {state.message}
          </p>
        ) : null}
      </form>

      {collections.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-500">
          No collections yet. Create one above to group related materials —
          collections are your own named folders.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100">
          {collections.map((collection) => (
            <CollectionRow key={collection.id} collection={collection} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CollectionRow({ collection }: { collection: CollectionSummary }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleRename() {
    const next = window.prompt("Rename collection", collection.name);
    if (next === null) return;
    startTransition(async () => {
      const result = await renameCollectionAction(collection.id, next);
      if (result?.status === "error") setError(result.message);
      else router.refresh();
    });
  }

  function handleDelete() {
    if (
      !window.confirm(
        `Delete "${collection.name}"? Its materials stay in your library.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const result = await deleteCollectionAction(collection.id);
      if (result?.status === "error") setError(result.message);
      else router.refresh();
    });
  }

  return (
    <li className="flex flex-wrap items-center gap-3 py-3 text-sm">
      <Link
        href={`/library/${collection.id}`}
        className="font-medium underline"
      >
        {collection.name}
      </Link>
      <span className="text-xs text-slate-500">
        {collection.materialCount}{" "}
        {collection.materialCount === 1 ? "material" : "materials"}
      </span>
      <button
        type="button"
        onClick={handleRename}
        disabled={pending}
        className="text-xs font-medium text-slate-700 underline disabled:opacity-50"
      >
        Rename
      </button>
      <button
        type="button"
        onClick={handleDelete}
        disabled={pending}
        className="text-xs font-medium text-red-600 underline disabled:opacity-50"
      >
        Delete
      </button>
      {error ? (
        <p role="alert" className="w-full text-xs text-red-600">
          {error}
        </p>
      ) : null}
    </li>
  );
}
