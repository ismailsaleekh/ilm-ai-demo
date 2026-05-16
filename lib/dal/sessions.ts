// Data Access Layer — sessions.
//
// With the JWT session strategy the session lives in the signed cookie, so
// there is normally no `sessions` row to read. This module is the audited
// place that resolves "the current user" for server code, and — like every
// DAL module — it is keyed on the session `userId`, never on request input.

import type { Session } from "next-auth";

import { auth } from "@/lib/auth";

/** The minimal identity the rest of the app needs from a session. */
export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
};

/**
 * Resolve the authenticated user for the current request from the Auth.js
 * session. Returns `null` when there is no valid session. This is the
 * sanctioned source of a `userId` for DAL calls from Server Components and
 * Server Actions — never an id taken from request input.
 *
 * Route Handlers must NOT call this: under Next.js 16 the standalone `auth()`
 * helper loses the request scope inside a Route Handler. Route Handlers wrap
 * their handler with the Auth.js `auth()` helper and shape `req.auth` with
 * `sessionUserFromSession()` below.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await auth();
  return sessionUserFromSession(session);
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

/**
 * Shape an already-resolved Auth.js `Session` into a `SessionUser`, or `null`
 * when the session is missing/incomplete. PURE — it does not call `auth()` and
 * therefore needs no request scope.
 *
 * Route Handlers MUST resolve the session with the Auth.js `auth()` wrapper
 * (`export const POST = auth(async (req) => …)`) and pass `req.auth` here.
 * Calling the standalone `auth()` helper inside a Route Handler under
 * Next.js 16 loses the request scope (its internal `headers()` runs outside
 * it) and throws; the `auth()` wrapper resolves the session inside the request
 * scope and exposes it on `req.auth`. Server Components and Server Actions are
 * unaffected and keep calling `getSessionUser()` directly.
 */
export function sessionUserFromSession(
  session: Session | null,
): SessionUser | null {
  const user = session?.user;
  if (!user?.id || !user.email) return null;
  return { id: user.id, email: user.email, name: user.name ?? null };
}
