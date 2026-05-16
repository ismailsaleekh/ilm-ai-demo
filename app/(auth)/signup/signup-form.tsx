"use client";

// The account-creation form — the interactive part of the signup page.
//
// Extracted from `page.tsx` so the PAGE can be a server component: only a
// server component can read `process.env` at render time to decide whether
// the Google OAuth control is shown (defect H-3 / M-3 — see
// `../google-sign-in.tsx`). This child owns the `useActionState` form.

import { useActionState } from "react";

import { registerUser } from "../actions";

export function SignupForm() {
  const [state, formAction, pending] = useActionState(registerUser, undefined);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Name
        <input
          name="name"
          type="text"
          autoComplete="name"
          required
          className="rounded-md border border-slate-300 px-3 py-2 font-normal"
        />
      </label>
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
          autoComplete="new-password"
          required
          minLength={10}
          className="rounded-md border border-slate-300 px-3 py-2 font-normal"
        />
        <span className="text-xs font-normal text-slate-500">
          At least 10 characters.
        </span>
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
        {pending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
