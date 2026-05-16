"use server";

// Server actions for the (app) route group.
//
// `updateProfile` edits the signed-in user's profile. The userId is taken from
// the session via the DAL — NEVER from the form — so a user can only ever
// update their own row. `signOutAction` clears the session.
//
// The Telegram actions (`generateTelegramLinkCode`, `saveReminderTime`,
// `unlinkTelegramAccount`) drive the in-app half of Feature 4. Each one resolves
// the userId from the session, so a user can only ever mint a code for, set a
// reminder time on, or unlink their own linkage.

import { revalidatePath } from "next/cache";

import { signOut } from "@/lib/auth";
import { getSessionUser } from "@/lib/dal/sessions";
import { updateUserProfile } from "@/lib/dal/users";
import { profileUpdateSchema } from "@/lib/auth/schemas";
import {
  ensureTelegramLink,
  linkCodeStore,
  setReminderTime,
  unlinkTelegram,
} from "@/lib/dal/telegram";
import { mintLinkCode } from "@/lib/telegram/linkCode";
import { reminderTimeSchema } from "@/lib/telegram/schemas";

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

/* ------------------------------------------------------------------------- *
 * Feature 4 — Telegram linkage (the in-app half).                            *
 * ------------------------------------------------------------------------- */

/**
 * The state the Telegram section's `useActionState` hooks render. A freshly
 * minted plaintext code is returned ONCE here and never persisted (only its
 * SHA-256 hash is stored — see `lib/telegram/linkCode.ts`).
 */
export type TelegramActionState =
  | { status: "code"; code: string }
  | { status: "ok"; message: string }
  | { status: "error"; message: string }
  | undefined;

/**
 * Mint a one-time Telegram link code for the session user and return the
 * plaintext for one-time display. The code is high-entropy, stored only as a
 * SHA-256 hash, valid for 300s, and survives at most 5 verification attempts —
 * all enforced in `lib/telegram/linkCode.ts`. The userId comes from the
 * session, so a user can only ever mint a code for their own account.
 */
export async function generateTelegramLinkCode(): Promise<TelegramActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }

  try {
    // A telegram_links row must exist before its link-code columns are written.
    await ensureTelegramLink(sessionUser.id);
    const { code } = await mintLinkCode(sessionUser.id, linkCodeStore);
    revalidatePath("/profile");
    return { status: "code", code };
  } catch (err) {
    console.error("[telegram] mint link code failed", err);
    return {
      status: "error",
      message: "Could not generate a link code. Please try again.",
    };
  }
}

/**
 * Save (or clear) the session user's daily-reminder time. An empty value
 * clears the reminder. The "HH:MM" value is validated before any write; the
 * userId comes from the session.
 */
export async function saveReminderTime(
  _prev: TelegramActionState,
  formData: FormData,
): Promise<TelegramActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }

  const parsed = reminderTimeSchema.safeParse(formData.get("reminderTime"));
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid reminder time.",
    };
  }

  try {
    const value = parsed.data === "" ? null : parsed.data;
    await setReminderTime(sessionUser.id, value);
    revalidatePath("/profile");
    return {
      status: "ok",
      message: value
        ? `Daily reminder set for ${value}.`
        : "Daily reminder turned off.",
    };
  } catch (err) {
    console.error("[telegram] save reminder time failed", err);
    return {
      status: "error",
      message: "Could not save your reminder time. Please try again.",
    };
  }
}

/**
 * Unlink the session user's Telegram chat. Clears the linked chat id and any
 * pending link code; the reminder time and streak are preserved. The userId
 * comes from the session.
 */
export async function unlinkTelegramAccount(): Promise<TelegramActionState> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { status: "error", message: "Your session has expired." };
  }

  try {
    await unlinkTelegram(sessionUser.id);
    revalidatePath("/profile");
    return { status: "ok", message: "Telegram account unlinked." };
  } catch (err) {
    console.error("[telegram] unlink failed", err);
    return {
      status: "error",
      message: "Could not unlink your Telegram account. Please try again.",
    };
  }
}
