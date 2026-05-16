// Edge middleware — optimistic protection for the (app) route group.
//
// This is a fast, Edge-runtime auth check that redirects obviously
// unauthenticated traffic away from protected routes. It is a UX
// optimization, NOT the security boundary: the Data Access Layer (lib/dal/),
// which scopes every query by the session userId, is the authoritative gate.
//
// It uses the Edge-safe `authConfig` directly — NOT lib/auth.ts — because the
// Drizzle adapter and Argon2 hashing cannot run on the Edge runtime. The
// `authorized` callback in auth.config.ts decides what counts as protected.

import type { NextRequest, NextFetchEvent } from "next/server";
import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";

const { auth } = NextAuth(authConfig);

// `auth` from NextAuth() is also the Auth.js middleware handler (one of its
// call overloads). Next.js 16's static analysis only recognizes a
// `function`/default export as middleware — not a destructured binding — so
// we wrap it in a named function. The cast bridges Auth.js's broad overloaded
// signature to Next.js's middleware signature.
type MiddlewareFn = (
  request: NextRequest,
  event: NextFetchEvent,
) => Response | Promise<Response>;

const authMiddleware = auth as unknown as MiddlewareFn;

export default function middleware(
  request: NextRequest,
  event: NextFetchEvent,
) {
  return authMiddleware(request, event);
}

export const config = {
  // Run on the (app) route group — /profile, /library, /billing — and skip
  // Next.js internals, the auth API, and static assets.
  matcher: ["/profile/:path*", "/library/:path*", "/billing/:path*"],
};
