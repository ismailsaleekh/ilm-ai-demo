// The signup page.
//
// This is a SERVER component so it can read `process.env` (via
// `GoogleSignIn`) at render time to decide whether the Google OAuth control
// is shown — see `../google-sign-in.tsx` (defect H-3 / M-3). The interactive
// account-creation form lives in the `SignupForm` client child.

import Link from "next/link";

import { GoogleSignIn } from "../google-sign-in";
import { SignupForm } from "./signup-form";

export const metadata = {
  title: "Create account — Ilm AI",
};

export default function SignupPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Create account</h1>
        <p className="mt-1 text-sm text-slate-600">
          Start organizing your learning with Ilm AI.
        </p>
      </div>

      <SignupForm />

      <GoogleSignIn />

      <p className="text-sm text-slate-600">
        Already have an account?{" "}
        <Link href="/login" className="font-medium underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}
