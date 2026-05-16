"use server";

// Server actions for the (app) route group.
//
// `updateProfile` edits the signed-in user's profile. The userId is taken from
// the session via the DAL — NEVER from the form — so a user can only ever
// update their own row. `signOutAction` clears the session.

import { revalidatePath } from "next/cache";

import { signOut } from "@/lib/auth";
import { getSessionUser } from "@/lib/dal/sessions";
import { updateUserProfile } from "@/lib/dal/users";
import { profileUpdateSchema } from "@/lib/auth/schemas";

export type ProfileFormState =
  | { status: "ok" }
  | { status: "error"; message: string }
  | undefined;

/** Update the session user's profile (name, learning goal, target date). */
export async function updateProfile(
  _prev: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  // userId comes from the session — the form never supplies an id.
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }

  const parsed = profileUpdateSchema.safeParse({
    name: formData.get("name"),
    learningGoal: formData.get("learningGoal"),
    targetDate: formData.get("targetDate"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid input.",
    };
  }

  const updated = await updateUserProfile(sessionUser.id, parsed.data);
  if (!updated) {
    return { status: "error", message: "Could not update your profile." };
  }

  revalidatePath("/profile");
  return { status: "ok" };
}

/** Sign the current user out and return to the login page. */
export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
