"use client";

// Renders a list of materials with per-row actions: download (via a
// short-lived presigned GET fetched on demand), rename, delete, and — when
// collections exist — move between collections.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { MaterialView } from "@/lib/dal/materials";
import {
  deleteMaterialAction,
  getDownloadUrl,
  moveMaterialAction,
  renameMaterialAction,
} from "./actions";
import { formatBytes, formatDate, formatType } from "./format";

type CollectionOption = { id: string; name: string };

export function MaterialList({
  materials,
  collections,
  emptyMessage = "No materials here yet.",
}: {
  materials: MaterialView[];
  collections: CollectionOption[];
  /** Context-specific empty-state copy (defect H-7). */
  emptyMessage?: string;
}) {
  if (materials.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-500">
        {emptyMessage}
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-slate-100">
      {materials.map((material) => (
        <MaterialRow
          key={material.id}
          material={material}
          collections={collections}
        />
      ))}
    </ul>
  );
}

function MaterialRow({
  material,
  collections,
}: {
  material: MaterialView;
  collections: CollectionOption[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function handleDownload() {
    setError(null);
    const result = await getDownloadUrl(material.id);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    window.location.href = result.url;
  }

  function handleRename() {
    const next = window.prompt("Rename material", material.filename);
    if (next === null) return;
    startTransition(async () => {
      const result = await renameMaterialAction(material.id, next);
      if (result?.status === "error") setError(result.message);
      else router.refresh();
    });
  }

  function handleDelete() {
    if (!window.confirm(`Delete "${material.filename}"?`)) return;
    startTransition(async () => {
      const result = await deleteMaterialAction(material.id);
      if (result?.status === "error") setError(result.message);
      else router.refresh();
    });
  }

  function handleMove(collectionId: string) {
    startTransition(async () => {
      const result = await moveMaterialAction(
        material.id,
        collectionId === "" ? null : collectionId,
      );
      if (result?.status === "error") setError(result.message);
      else router.refresh();
    });
  }

  function handleToggleFavorite() {
    setError(null);
    startTransition(async () => {
      const response = await fetch(`/api/materials/${material.id}/favorite`, {
        method: "POST",
      });
      if (!response.ok) {
        setError("Could not update favorite.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-1 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleToggleFavorite}
          disabled={pending}
          aria-pressed={material.isFavorite}
          aria-label={
            material.isFavorite
              ? `Remove ${material.filename} from favorites`
              : `Add ${material.filename} to favorites`
          }
          className="text-base leading-none text-amber-500 disabled:opacity-50"
        >
          {material.isFavorite ? "★" : "☆"}
        </button>
        <span className="text-sm font-medium">{material.filename}</span>
        <span className="text-xs text-slate-500">
          {formatType(material.contentType)} · {formatBytes(material.sizeBytes)}{" "}
          · {formatDate(material.createdAt)}
          {material.kind === "pasted" ? " · pasted" : ""}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <button
          type="button"
          onClick={handleDownload}
          className="font-medium text-slate-700 underline"
        >
          Download
        </button>
        <button
          type="button"
          onClick={handleRename}
          disabled={pending}
          className="font-medium text-slate-700 underline disabled:opacity-50"
        >
          Rename
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={pending}
          className="font-medium text-red-600 underline disabled:opacity-50"
        >
          Delete
        </button>
        {collections.length > 0 ? (
          <label className="flex items-center gap-1 text-slate-500">
            Collection
            <select
              aria-label={`Collection for ${material.filename}`}
              value={material.collectionId ?? ""}
              disabled={pending}
              onChange={(e) => handleMove(e.target.value)}
              className="rounded border border-slate-300 px-1 py-0.5"
            >
              <option value="">(none)</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      ) : null}
    </li>
  );
}
