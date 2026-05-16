// Auth.js v5 (next-auth) — full Node-runtime configuration for Ilm AI.
//
// This file spreads the Edge-safe base config (auth.config.ts) and adds the
// pieces that need the Node runtime: the Drizzle adapter and the Credentials
// provider, whose authorize() reads the database and verifies the password
// with @node-rs/argon2.
//
// Providers:
//   - Google       → OAuth sign-in (defined in auth.config.ts).
//   - Credentials  → email/password, verified against an Argon2id hash.
//
// Session strategy: JWT — REQUIRED, since the Credentials provider is
// incompatible with the database session strategy in Auth.js v5, and it
// satisfies the project spec's "JWT-based session management".

import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";

import { authConfig } from "@/auth.config";
import { db } from "@/lib/db";
import { users, accounts, sessions, verificationTokens } from "@/lib/db/schema";
import { verifyPassword } from "@/lib/auth/password";
import { signInSchema } from "@/lib/auth/schemas";
import { rateLimitSignIn, clearRateLimit } from "@/lib/auth/rate-limit";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  providers: [
    ...authConfig.providers,
    Credentials({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw) {
        // Validate shape first — never trust raw form input.
        const parsed = signInSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        // Throttle online password guessing before touching the database.
        if (!rateLimitSignIn(email).allowed) return null;

        const [user] = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        // Same null return for "no such user" and "wrong password" — the
        // caller surfaces one generic "invalid email or password" message and
        // cannot tell the two cases apart.
        if (!user?.passwordHash) return null;

        const ok = await verifyPassword(user.passwordHash, password);
        if (!ok) return null;

        // Successful sign-in resets the identifier's attempt counter.
        clearRateLimit(email);
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
} satisfies NextAuthConfig);
