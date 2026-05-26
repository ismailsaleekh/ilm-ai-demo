// Data Access Layer — materials.
//
// THE ISOLATION RULE (see lib/dal/users.ts): every function takes a `userId`
// as its first argument, and the caller MUST source that `userId` from the
// Auth.js session — never from request input. Every query is scoped by
// `userId`; a material owned by another user resolves to `null`, which routes
// translate to a 404 so existence is not leaked.
//
// The `dal-isolation-reviewer` and `file-upload-security-reviewer` sub-agents
// audit this module against that rule.

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { materials, type Material } from "@/lib/db/schema";

/** The material-shaped view returned to the UI. */
export type MaterialView = {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  kind: "file" | "pasted";
  collectionId: string | null;
  createdAt: Date;
};

/** Fields needed to persist a freshly uploaded (or pasted) material. */
export type NewMaterialInput = {
  /** The material UUID — also the primary key (minted with the storage key). */
  id: string;
  filename: string;
  /** The server-minted object key `users/<userId>/<uuid>`. */
  storageKey: string;
  /** The magic-byte-VERIFIED MIME type — not the client header. */
  contentType: string;
  sizeBytes: number;
  kind: "file" | "pasted";
  /** Optional target collection — must itself be owned by the same user. */
  collectionId?: string | null;
  /**
   * Plain-text extraction of the material's content (lib/storage/extract-text).
   * Populated at upload time so the AI layer can ground in the content
   * without a retrieval pipeline. Null when the type has no extractable
   * text or extraction failed — a valid, gracefully-handled state.
   */
  extractedText?: string | null;
};

function toView(row: Material): MaterialView {
  return {
    id: row.id,
    filename: row.filename,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    kind: row.kind,
    collectionId: row.collectionId,
    createdAt: row.createdAt,
  };
}

/**
 * List every material owned by `userId`, newest first. Scoped by `userId`, so
 * it can never surface another user's material.
 */
export async function listMaterials(userId: string): Promise<MaterialView[]> {
  if (!userId) return [];
  const rows = await db
    .select()
    .from(materials)
    .where(eq(materials.userId, userId));
  return rows
    .map(toView)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * List the materials inside one collection — but ONLY materials owned by
 * `userId`. Both the `collection_id` and the `user_id` predicates are
 * applied, so a guessed `collectionId` cannot surface another user's files.
 */
export async function listMaterialsInCollection(
  userId: string,
  collectionId: string,
): Promise<MaterialView[]> {
  if (!userId || !collectionId) return [];
  const rows = await db
    .select()
    .from(materials)
    .where(
      and(
        eq(materials.userId, userId),
        eq(materials.collectionId, collectionId),
      ),
    );
  return rows
    .map(toView)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/**
 * Fetch a single material by id — but ONLY if `userId` owns it. The
 * `WHERE id = ? AND user_id = ?` clause means a `materialId` belonging to
 * another user resolves to `null`, which the route turns into a 404. This is
 * the function the download path calls before minting a presigned GET.
 */
export async function getMaterial(
  userId: string,
  materialId: string,
): Promise<Material | null> {
  if (!userId || !materialId) return null;
  const [row] = await db
    .select()
    .from(materials)
    .where(and(eq(materials.id, materialId), eq(materials.userId, userId)))
    .limit(1);
  return row ?? null;
}

/**
 * Persist a freshly uploaded or pasted material for `userId`. The owning
 * `userId` is taken from the session at the call site — never from input —
 * so a material is always created under the correct owner.
 */
export async function createMaterial(
  userId: string,
  input: NewMaterialInput,
): Promise<MaterialView | null> {
  if (!userId) return null;
  const [row] = await db
    .insert(materials)
    .values({
      id: input.id,
      userId,
      collectionId: input.collectionId ?? null,
      filename: input.filename,
      storageKey: input.storageKey,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      kind: input.kind,
      extractedText: input.extractedText ?? null,
    })
    .returning();
  return row ? toView(row) : null;
}

/**
 * Rename a material (its display filename). The `WHERE id = ? AND user_id = ?`
 * clause means the update can only ever touch the session user's own row.
 */
export async function renameMaterial(
  userId: string,
  materialId: string,
  filename: string,
): Promise<MaterialView | null> {
  if (!userId || !materialId) return null;
  const [row] = await db
    .update(materials)
    .set({ filename })
    .where(and(eq(materials.id, materialId), eq(materials.userId, userId)))
    .returning();
  return row ? toView(row) : null;
}

/**
 * Move a material into a collection, or out of any collection when
 * `collectionId` is `null`. Scoped by `userId` so a user can only ever move
 * their own material. The caller MUST first confirm the target collection is
 * also owned by `userId`.
 */
export async function setMaterialCollection(
  userId: string,
  materialId: string,
  collectionId: string | null,
): Promise<MaterialView | null> {
  if (!userId || !materialId) return null;
  const [row] = await db
    .update(materials)
    .set({ collectionId })
    .where(and(eq(materials.id, materialId), eq(materials.userId, userId)))
    .returning();
  return row ? toView(row) : null;
}

/**
 * Delete a material owned by `userId`. Returns the deleted row's storage key
 * so the caller can remove the object from storage, or `null` when no such
 * material exists for this user (a cross-user delete is a no-op → 404).
 */
export async function deleteMaterial(
  userId: string,
  materialId: string,
): Promise<{ storageKey: string } | null> {
  if (!userId || !materialId) return null;
  const [row] = await db
    .delete(materials)
    .where(and(eq(materials.id, materialId), eq(materials.userId, userId)))
    .returning({ storageKey: materials.storageKey });
  return row ?? null;
}
