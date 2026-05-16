// Data Access Layer — collections.
//
// THE ISOLATION RULE (see lib/dal/users.ts): every function takes a `userId`
// as its first argument, and the caller MUST source that `userId` from the
// Auth.js session — never from request input. Every query is scoped by
// `userId`; a cross-user miss returns `null`, which routes translate to a 404
// so existence is not leaked.
//
// The `dal-isolation-reviewer` sub-agent audits this module against that rule.

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { collections, materials, type Collection } from "@/lib/db/schema";

/** A collection plus how many materials it currently holds. */
export type CollectionSummary = {
  id: string;
  name: string;
  materialCount: number;
  createdAt: Date;
};

function toSummary(row: Collection, materialCount: number): CollectionSummary {
  return {
    id: row.id,
    name: row.name,
    materialCount,
    createdAt: row.createdAt,
  };
}

/**
 * List every collection owned by `userId`, each with its material count.
 * Scoped by `userId`, so it can never surface another user's collection.
 */
export async function listCollections(
  userId: string,
): Promise<CollectionSummary[]> {
  if (!userId) return [];
  const rows = await db
    .select()
    .from(collections)
    .where(eq(collections.userId, userId));

  // Count materials per collection, also scoped by userId.
  const owned = await db
    .select({ collectionId: materials.collectionId })
    .from(materials)
    .where(eq(materials.userId, userId));

  const counts = new Map<string, number>();
  for (const m of owned) {
    if (m.collectionId) {
      counts.set(m.collectionId, (counts.get(m.collectionId) ?? 0) + 1);
    }
  }
  return rows
    .map((row) => toSummary(row, counts.get(row.id) ?? 0))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Fetch a single collection by id — but ONLY if `userId` owns it. The
 * `WHERE id = ? AND user_id = ?` clause means a `collectionId` belonging to
 * another user resolves to `null`, which the route turns into a 404.
 */
export async function getCollection(
  userId: string,
  collectionId: string,
): Promise<Collection | null> {
  if (!userId || !collectionId) return null;
  const [row] = await db
    .select()
    .from(collections)
    .where(
      and(eq(collections.id, collectionId), eq(collections.userId, userId)),
    )
    .limit(1);
  return row ?? null;
}

/** Create a new user-named collection owned by `userId`. */
export async function createCollection(
  userId: string,
  name: string,
): Promise<Collection | null> {
  if (!userId) return null;
  const [row] = await db
    .insert(collections)
    .values({ userId, name })
    .returning();
  return row ?? null;
}

/**
 * Rename a collection. The `WHERE id = ? AND user_id = ?` clause means the
 * update can only ever touch the session user's own collection.
 */
export async function renameCollection(
  userId: string,
  collectionId: string,
  name: string,
): Promise<Collection | null> {
  if (!userId || !collectionId) return null;
  const [row] = await db
    .update(collections)
    .set({ name })
    .where(
      and(eq(collections.id, collectionId), eq(collections.userId, userId)),
    )
    .returning();
  return row ?? null;
}

/**
 * Delete a collection owned by `userId`. The `materials.collection_id` FK is
 * `ON DELETE set null`, so the materials it contained stay in the library as
 * uncollected materials — they are NOT deleted. Returns `true` if a row was
 * removed, `false` if no such collection exists for this user.
 */
export async function deleteCollection(
  userId: string,
  collectionId: string,
): Promise<boolean> {
  if (!userId || !collectionId) return false;
  const deleted = await db
    .delete(collections)
    .where(
      and(eq(collections.id, collectionId), eq(collections.userId, userId)),
    )
    .returning({ id: collections.id });
  return deleted.length > 0;
}
