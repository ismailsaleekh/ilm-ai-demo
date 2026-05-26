"use server";

// Server actions for the materials library.
//
// Every action resolves the user from the Auth.js session via the DAL —
// NEVER from the form or any client-supplied id — so a user can only ever
// touch their own materials and collections. The DAL scopes every query by
// that session userId; a cross-user id resolves to null, which these actions
// surface as a "not found" outcome.

import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/dal/sessions";
import {
  createCollection,
  deleteCollection,
  getCollection,
  renameCollection,
} from "@/lib/dal/collections";
import {
  createMaterial,
  deleteMaterial,
  getMaterial,
  renameMaterial,
  setMaterialCollection,
} from "@/lib/dal/materials";
import { getActiveTier, countMaterials } from "@/lib/dal/subscription";
import { FREE_TIER_MATERIAL_CAP } from "@/lib/stripe/products";
import { newStorageKey } from "@/lib/storage/keys";
import { buildDownloadUrl } from "@/lib/storage/presign";
import {
  deleteObject,
  getObjectBytes,
  getObjectSize,
  putTextObject,
} from "@/lib/storage/objects";
import { validateUploadBytes } from "@/lib/storage/validate";
import { extractText, normalizeExtracted } from "@/lib/storage/extract-text";
import { collectionNameSchema, pastedTextSchema } from "@/lib/storage/schemas";

export type ActionState =
  | { status: "ok"; message?: string }
  | { status: "error"; message: string }
  | undefined;

/**
 * Free-tier cap check (F3). Returns `true` when `userId` is at or over the
 * Free-tier material cap and must be refused; `false` when the upload may
 * proceed (Premium, or Free under the cap). Re-checked at finalize time so a
 * presigned POST requested while under the cap cannot be finalized after
 * another upload has pushed the user to the cap.
 */
async function isAtFreeTierCap(userId: string): Promise<boolean> {
  if ((await getActiveTier(userId)) !== "free") return false;
  return (await countMaterials(userId)) >= FREE_TIER_MATERIAL_CAP;
}

/** The user-facing message shown when an upload is refused by the cap. */
const CAP_MESSAGE = `Free plan is limited to ${FREE_TIER_MATERIAL_CAP} materials. Upgrade to Premium for unlimited uploads.`;

/**
 * Finalize an upload after the browser has posted the file to S3.
 *
 * This is where the upload-security model is enforced: the object's REAL
 * bytes are fetched and magic-byte validated — the client Content-Type is
 * never trusted. A material whose content does not match an allowed type is
 * rejected and its stray object deleted.
 */
export async function finalizeUpload(input: {
  materialId: string;
  key: string;
  filename: string;
  collectionId?: string | null;
}): Promise<ActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }

  // Defence in depth: the key must sit under this user's prefix.
  if (!input.key.startsWith(`users/${sessionUser.id}/`)) {
    return { status: "error", message: "Invalid upload." };
  }

  // Free-tier cap re-check (F3): a presigned POST may have been issued while
  // the user was under the cap; refuse to persist if they have since reached
  // it. The stray uploaded object is removed.
  if (await isAtFreeTierCap(sessionUser.id)) {
    await deleteObject(input.key);
    return { status: "error", message: CAP_MESSAGE };
  }

  // If a collection was chosen, confirm the session user owns it.
  if (input.collectionId) {
    const collection = await getCollection(sessionUser.id, input.collectionId);
    if (!collection) {
      await deleteObject(input.key);
      return { status: "error", message: "Collection not found." };
    }
  }

  // ── Magic-byte validation of the REAL bytes ──
  let bytes: Uint8Array;
  try {
    bytes = await getObjectBytes(input.key);
  } catch {
    return { status: "error", message: "Upload could not be read back." };
  }

  const verdict = await validateUploadBytes(bytes, "");
  if (!verdict.ok) {
    // Reject the spoof and delete the stray object.
    await deleteObject(input.key);
    return {
      status: "error",
      message: `Upload rejected: ${verdict.reason}.`,
    };
  }

  const size = await getObjectSize(input.key);

  // Extract plain text now (deterministic parse — no LLM, no tokens) so the
  // AI layer can ground in this material's content. Best-effort: a failure
  // or a no-text file leaves extractedText null and the upload still
  // succeeds. We already hold the validated bytes + content type.
  const extractedText = await extractText(bytes, verdict.contentType);

  const material = await createMaterial(sessionUser.id, {
    id: input.materialId,
    filename: input.filename,
    storageKey: input.key,
    contentType: verdict.contentType,
    sizeBytes: size,
    kind: "file",
    collectionId: input.collectionId ?? null,
    extractedText,
  });
  if (!material) {
    await deleteObject(input.key);
    return { status: "error", message: "Could not save the material." };
  }

  revalidatePath("/library");
  return { status: "ok", message: "Material uploaded." };
}

/** Save pasted text as a `text/plain` material through the storage path. */
export async function savePastedText(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }

  const parsed = pastedTextSchema.safeParse({
    filename: formData.get("filename"),
    content: formData.get("content"),
    collectionId: formData.get("collectionId") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid input.",
    };
  }
  const { filename, content, collectionId } = parsed.data;

  // Free-tier cap (F3): pasted text is a material like any other.
  if (await isAtFreeTierCap(sessionUser.id)) {
    return { status: "error", message: CAP_MESSAGE };
  }

  if (collectionId) {
    const collection = await getCollection(sessionUser.id, collectionId);
    if (!collection) {
      return { status: "error", message: "Collection not found." };
    }
  }

  // Pasted text takes the same storage path as an uploaded .txt file.
  const { materialId, key } = newStorageKey(sessionUser.id);
  const size = await putTextObject(key, content);

  const material = await createMaterial(sessionUser.id, {
    id: materialId,
    filename,
    storageKey: key,
    contentType: "text/plain",
    sizeBytes: size,
    kind: "pasted",
    collectionId: collectionId ?? null,
    // Pasted text IS the extracted text — no parsing needed, just the
    // same normalize + cap the file path applies.
    extractedText: normalizeExtracted(content) || null,
  });
  if (!material) {
    await deleteObject(key);
    return { status: "error", message: "Could not save the text." };
  }

  revalidatePath("/library");
  return { status: "ok", message: "Text saved." };
}

/**
 * Build a short-lived download URL for a material — AFTER verifying the
 * session user owns it. A `materialId` belonging to another user resolves to
 * null in the DAL, so this returns an error (the route equivalent of a 404)
 * and never mints a URL for someone else's file.
 */
export async function getDownloadUrl(
  materialId: string,
): Promise<{ url: string } | { error: string }> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) return { error: "Not authenticated." };

  const material = await getMaterial(sessionUser.id, materialId);
  if (!material) return { error: "Material not found." };

  const url = await buildDownloadUrl(material.storageKey, material.filename);
  return { url };
}

/** Rename a material's display filename. */
export async function renameMaterialAction(
  materialId: string,
  filename: string,
): Promise<ActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }
  const trimmed = filename.trim();
  if (!trimmed) {
    return { status: "error", message: "Filename is required." };
  }
  const updated = await renameMaterial(sessionUser.id, materialId, trimmed);
  if (!updated) {
    return { status: "error", message: "Material not found." };
  }
  revalidatePath("/library");
  return { status: "ok" };
}

/** Move a material into a collection, or out of any collection (`null`). */
export async function moveMaterialAction(
  materialId: string,
  collectionId: string | null,
): Promise<ActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }
  if (collectionId) {
    const collection = await getCollection(sessionUser.id, collectionId);
    if (!collection) {
      return { status: "error", message: "Collection not found." };
    }
  }
  const updated = await setMaterialCollection(
    sessionUser.id,
    materialId,
    collectionId,
  );
  if (!updated) {
    return { status: "error", message: "Material not found." };
  }
  revalidatePath("/library");
  return { status: "ok" };
}

/** Delete a material and remove its stored object. */
export async function deleteMaterialAction(
  materialId: string,
): Promise<ActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }
  const deleted = await deleteMaterial(sessionUser.id, materialId);
  if (!deleted) {
    return { status: "error", message: "Material not found." };
  }
  // Remove the object too — the DB row is already gone.
  await deleteObject(deleted.storageKey);
  revalidatePath("/library");
  return { status: "ok", message: "Material deleted." };
}

/** Create a new user-named collection. */
export async function createCollectionAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }
  const parsed = collectionNameSchema.safeParse(formData.get("name"));
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid name.",
    };
  }
  const created = await createCollection(sessionUser.id, parsed.data);
  if (!created) {
    return { status: "error", message: "Could not create the collection." };
  }
  revalidatePath("/library");
  return { status: "ok", message: "Collection created." };
}

/** Rename a collection. */
export async function renameCollectionAction(
  collectionId: string,
  name: string,
): Promise<ActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }
  const parsed = collectionNameSchema.safeParse(name);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid name.",
    };
  }
  const updated = await renameCollection(
    sessionUser.id,
    collectionId,
    parsed.data,
  );
  if (!updated) {
    return { status: "error", message: "Collection not found." };
  }
  revalidatePath("/library");
  revalidatePath(`/library/${collectionId}`);
  return { status: "ok" };
}

/** Delete a collection — its materials remain as uncollected materials. */
export async function deleteCollectionAction(
  collectionId: string,
): Promise<ActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }
  const ok = await deleteCollection(sessionUser.id, collectionId);
  if (!ok) {
    return { status: "error", message: "Collection not found." };
  }
  revalidatePath("/library");
  return { status: "ok", message: "Collection deleted." };
}
