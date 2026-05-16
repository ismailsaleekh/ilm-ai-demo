// Data Access Layer — users.
//
// THE ISOLATION RULE: every function here takes a `userId` as its first
// argument, and the caller MUST source that `userId` from the Auth.js session
// (never from request input — not the body, query string, route params, or
// headers). Every query is scoped by `userId`; a cross-user miss returns
// `null`, which routes translate to a 404 so existence is not leaked.
//
// This is the single audited place where per-user privacy is enforced. The
// `dal-isolation-reviewer` sub-agent checks every change against that rule.

import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users, type User } from "@/lib/db/schema";
import type { ProfileUpdateInput } from "@/lib/auth/schemas";

/** The profile-shaped view returned to the UI — no password hash, ever. */
export type UserProfile = {
  id: string;
  name: string | null;
  email: string;
  learningGoal: string | null;
  targetDate: string | null;
};

function toProfile(row: User): UserProfile {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    learningGoal: row.learningGoal,
    targetDate: row.targetDate,
  };
}

/**
 * Fetch the profile for `userId`. Returns `null` if no such user exists.
 * Because the lookup is keyed on the session `userId`, there is no way to
 * read another user's profile through this function.
 */
export async function getUserProfile(
  userId: string,
): Promise<UserProfile | null> {
  if (!userId) return null;
  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row ? toProfile(row) : null;
}

/**
 * Update the profile of `userId`. The `WHERE id = userId` clause means an
 * update can only ever touch the session user's own row — any `id` a client
 * might smuggle in the request body is irrelevant, it is never used here.
 * Returns the updated profile, or `null` if the user does not exist.
 */
export async function updateUserProfile(
  userId: string,
  input: ProfileUpdateInput,
): Promise<UserProfile | null> {
  if (!userId) return null;
  const [row] = await db
    .update(users)
    .set({
      name: input.name,
      learningGoal: input.learningGoal ? input.learningGoal : null,
      targetDate: input.targetDate ? input.targetDate : null,
    })
    .where(eq(users.id, userId))
    .returning();
  return row ? toProfile(row) : null;
}
