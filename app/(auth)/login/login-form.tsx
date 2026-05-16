"use client";

// The email/password sign-in form — the interactive part of the login page.
//
// Extracted from `page.tsx` so the PAGE can be a server component: only a
// server component can read `process.env` at render time to decide whether
// the Google OAuth control is shown (defect H-3 — see `google-sign-in.tsx`).
// This child owns the `useActionState` form; the parent passes nothing it
// could not also render itself, keeping the client bundle minimal.

import { useActionState } from "react";

import { authenticate } from "../actions";

export function LoginForm() {
  const [state, formAction, pending] = useActionState(authenticate, undefined);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          className="rounded-md border border-slate-300 px-3 py-2 font-normal"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="rounded-md border border-slate-300 px-3 py-2 font-normal"
        />
      </label>

      {state?.error ? (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
