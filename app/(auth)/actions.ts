"use server";

// Server actions for the auth pages.
//
// `registerUser` creates an email/password account, hashes the password with
// Argon2id, and signs the new user in. `authenticate` runs the Credentials
// sign-in. Both return a plain string error (or never return, on redirect) so
// the client form can render a single generic message.

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { AuthError } from "next-auth";

import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { signIn } from "@/lib/auth";
import { hashPassword } from "@/lib/auth/password";
import { signUpSchema } from "@/lib/auth/schemas";
import { isGoogleOAuthConfigured } from "@/lib/config/integrations";

export type FormState = { error: string } | undefined;

/** Create a new email/password account, then sign the user in. */
export async function registerUser(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { name, email, password } = parsed.data;

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  // Generic message — does not reveal whether the email belongs to a
  // Google-OAuth-only account.
  if (existing) {
    return { error: "That email is already registered." };
  }

  const passwordHash = await hashPassword(password);
  await db.insert(users).values({ name, email, passwordHash });

  // signIn with redirectTo throws a redirect on success — control does not
  // return past it on the happy path. A non-redirect failure (e.g. an
  // AuthError such as a rate-limit) must NOT escape as an uncaught error: the
  // account WAS created, so we surface a precise message telling the user to
  // sign in, rather than leaving them on a blank/500 screen (defect M-4).
  try {
    await signIn("credentials", { email, password, redirectTo: "/profile" });
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        error:
          "Your account was created, but signing you in automatically failed. Please sign in.",
      };
    }
    throw error; // a redirect (success) — re-throw so Next.js handles it.
  }
  return undefined;
}

/** Sign in an existing user with email/password. */
export async function authenticate(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirectTo: "/profile",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      // One generic message for every failure — never reveal which field
      // (email vs password) was wrong.
      return { error: "Invalid email or password." };
    }
    throw error; // a redirect (success) — re-throw so Next.js handles it.
  }
  return undefined;
}

/**
 * Start the Google OAuth flow.
 *
 * Defense in depth for H-3: the login / signup UI already hides this control
 * when Google OAuth is not configured (`GoogleSignIn` checks
 * `isGoogleOAuthConfigured()`), so this action is normally unreachable in the
 * demo. Should it ever be invoked anyway — a stale form, a direct POST — it
 * redirects cleanly to `/login` instead of handing empty credentials to the
 * Google provider, which would produce a broken OAuth redirect.
 */
export async function signInWithGoogle(): Promise<void> {
  if (!isGoogleOAuthConfigured()) {
    redirect("/login");
  }
  await signIn("google", { redirectTo: "/profile" });
  redirect("/profile");
}
