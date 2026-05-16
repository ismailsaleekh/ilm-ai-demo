// Object-key generation for stored materials.
//
// CONVENTION (see .claude/skills/upload-handling): object keys are
// server-minted UUIDs, NEVER a user-supplied filename. The format is
//   users/<userId>/<materialUUID>
// The user-supplied filename is kept only as `materials.filename` metadata.
//
// Using a UUID — not the filename — for the key removes path-traversal,
// overwrite, and key-guessing risks, and the `users/<userId>/` prefix makes
// per-user listing and cleanup trivial.

import { randomUUID } from "node:crypto";

/** A freshly generated key for a new material, plus the material UUID. */
export type StorageKey = {
  /** The material's UUID — also used as the `materials.id` primary key. */
  materialId: string;
  /** The full object key: `users/<userId>/<materialId>`. */
  key: string;
};

/**
 * Mint a new storage key for `userId`. The returned `materialId` is a UUID;
 * the `key` embeds it under the user's prefix. A user-supplied filename is
 * never an input here — it cannot influence the key.
 */
export function newStorageKey(userId: string): StorageKey {
  const materialId = randomUUID();
  return { materialId, key: `users/${userId}/${materialId}` };
}

/**
 * Confirm that a storage key belongs to `userId` — i.e. it sits under that
 * user's `users/<userId>/` prefix. A defence-in-depth check used before any
 * storage operation, on top of the DAL's `userId`-scoped query.
 */
export function keyBelongsToUser(key: string, userId: string): boolean {
  return key.startsWith(`users/${userId}/`);
}
