// The login page.
//
// This is a SERVER component so it can read `process.env` (via
// `GoogleSignIn`) at render time to decide whether the Google OAuth control
// is shown — see `../google-sign-in.tsx` (defect H-3). The interactive
// email/password form lives in the `LoginForm` client child.

import Link from "next/link";

import { GoogleSignIn } from "../google-sign-in";
import { LoginForm } from "./login-form";

export const metadata = {
  title: "Sign in — Ilm AI",
};

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
        <p className="mt-1 text-sm text-slate-600">Welcome back to Ilm AI.</p>
      </div>

      <LoginForm />

      <GoogleSignIn />

      <p className="text-sm text-slate-600">
        No account?{" "}
        <Link href="/signup" className="font-medium underline">
          Sign up
        </Link>
      </p>
    </main>
  );
}
