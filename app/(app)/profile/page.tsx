// Profile page — part of the (app) route group, protected by middleware.ts.
//
// The page resolves the current user from the session (the DAL is the
// authoritative gate) and loads that user's own profile. There is no code
// path here that can read another user's data.

import { redirect } from "next/navigation";

import { getSessionUser } from "@/lib/dal/sessions";
import { getUserProfile } from "@/lib/dal/users";
import { getTelegramLinkView } from "@/lib/dal/telegram";
import { ProfileForm } from "./profile-form";
import { TelegramSection } from "./telegram-section";

export const metadata = {
  title: "Your profile — Ilm AI",
};

export default async function ProfilePage() {
  // Defense in depth: middleware redirects unauthenticated traffic, but the
  // page re-checks the session itself and the DAL scopes the query by userId.
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");

  const profile = await getUserProfile(sessionUser.id);
  if (!profile) redirect("/login");

  const telegramLink = await getTelegramLinkView(sessionUser.id);

  return (
    <main className="mx-auto flex max-w-md flex-col gap-8 px-6 py-12">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Your profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          Update your name and learning goal.
        </p>
      </div>
      <ProfileForm profile={profile} />
      <TelegramSection link={telegramLink} />
    </main>
  );
}
