// Edge-safe Auth.js v5 base config.
//
// This file is imported by BOTH middleware.ts (Edge runtime) and lib/auth.ts
// (Node runtime). It must therefore stay free of anything that cannot run on
// the Edge — no database client, no Argon2 hashing, no Node-only adapter.
//
// The full Node-runtime config in lib/auth.ts spreads this object and adds the
// Drizzle adapter and the Credentials provider (which need the database and
// @node-rs/argon2). This split is the documented Auth.js v5 pattern for using
// auth in middleware.

import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

const THIRTY_DAYS_IN_SECONDS = 30 * 24 * 60 * 60;

export const authConfig = {
  // JWT sessions — mandatory for the Credentials provider, and the strategy
  // middleware can read on the Edge without a database.
  session: {
    strategy: "jwt",
    maxAge: THIRTY_DAYS_IN_SECONDS,
  },
  // Harden the session cookie: not readable by JS, HTTPS-only in production,
  // and SameSite=Lax so it survives the OAuth redirect while resisting CSRF.
  cookies: {
    sessionToken: {
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  pages: {
    signIn: "/login",
  },
  // Google is Edge-safe (no DB work in the provider itself). The Credentials
  // provider is added in lib/auth.ts because its authorize() touches the
  // database and Argon2.
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
  ],
  callbacks: {
    // Optimistic route protection used by middleware. The DAL is the real gate.
    authorized({ auth: session, request }) {
      const isLoggedIn = !!session?.user;
      const path = request.nextUrl.pathname;
      const isProtected =
        path.startsWith("/profile") ||
        path.startsWith("/library") ||
        path.startsWith("/billing");
      if (isProtected) return isLoggedIn;
      return true;
    },
    // Carry the user id on the JWT so server code resolves identity without a
    // database round-trip.
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    // Expose only the id on the session — never provider tokens.
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
} satisfies NextAuthConfig;
