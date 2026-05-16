"use client";

import { useActionState } from "react";
import { updateProfile } from "../actions";
import type { UserProfile } from "@/lib/dal/users";

export function ProfileForm({ profile }: { profile: UserProfile }) {
  const [state, formAction, pending] = useActionState(updateProfile, undefined);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Name
        <input
          name="name"
          type="text"
          defaultValue={profile.name ?? ""}
          required
          className="rounded-md border border-slate-300 px-3 py-2 font-normal"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Email
        <input
          type="email"
          value={profile.email}
          readOnly
          aria-readonly="true"
          className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-normal text-slate-500"
        />
        <span className="text-xs font-normal text-slate-500">
          Email cannot be changed.
        </span>
      </label>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Learning goal
        <textarea
          name="learningGoal"
          defaultValue={profile.learningGoal ?? ""}
          rows={3}
          className="rounded-md border border-slate-300 px-3 py-2 font-normal"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Target date
        <input
          name="targetDate"
          type="date"
          defaultValue={profile.targetDate ?? ""}
          className="rounded-md border border-slate-300 px-3 py-2 font-normal"
        />
      </label>

      {state?.status === "error" ? (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      ) : null}
      {state?.status === "ok" ? (
        <p role="status" className="text-sm text-green-700">
          Profile saved.
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}
