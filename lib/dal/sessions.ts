// Data Access Layer — sessions.
//
// With the JWT session strategy the session lives in the signed cookie, so
// there is normally no `sessions` row to read. This module is the audited
// place that resolves "the current user" for server code, and — like every
// DAL module — it is keyed on the session `userId`, never on request input.

import { auth } from "@/lib/auth";

/** The minimal identity the rest of the app needs from a session. */
export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
};

/**
 * Resolve the authenticated user for the current request from the Auth.js
 * session. Returns `null` when there is no valid session. This is the ONLY
 * sanctioned source of a `userId` for DAL calls — route handlers must pass
 * `requireSessionUser()` / `getSessionUser()` output into the DAL, never an
 * id taken from the request.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email) return null;
  return { id: user.id, email: user.email, name: user.name ?? null };
}

/**
 * Like `getSessionUser`, but throws when unauthenticated — for code paths that
 * have already been gated and treat a missing session as a bug.
 */
export async function requireSessionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new Error("Not authenticated.");
  return user;
}
