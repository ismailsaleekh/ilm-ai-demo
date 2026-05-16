// Landing page — the public entry point at `/`.
//
// Unauthenticated visitors get a clear product intro and the two primary
// calls to action (Log in / Sign up). Authenticated visitors are sent
// straight to their library so the front door is never a dead end.

import Link from "next/link";
import { redirect } from "next/navigation";

import { getSessionUser } from "@/lib/dal/sessions";

export const metadata = {
  title: "Ilm AI — Session Demo Edition",
  description:
    "A personal learning materials manager with authentication, file upload, Stripe-billed subscriptions, and a Telegram reminder bot.",
};

const features = [
  {
    title: "Profiles & auth",
    body: "Email/password and Google sign-in, with a private profile for your learning goal and target date.",
  },
  {
    title: "Materials library",
    body: "Upload PDFs, documents, or pasted text and organize them into your own named collections.",
  },
  {
    title: "Subscriptions",
    body: "Start free, then upgrade to Premium with Stripe Checkout for an unlimited library.",
  },
  {
    title: "Telegram bot",
    body: "Link your account for daily reminders, streaks, and a /status command on the go.",
  },
];

export default async function Home() {
  // If the visitor is already signed in, the landing page is not useful —
  // send them to the app rather than show login/signup CTAs.
  const sessionUser = await getSessionUser();
  if (sessionUser) redirect("/library");

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-10 px-6 py-16">
      <div className="flex flex-col gap-4">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Ilm AI — Session Demo Edition
        </h1>
        <p className="max-w-2xl text-lg text-slate-600">
          A personal learning materials manager. Keep your study materials
          organized, upgrade when you outgrow the free tier, and stay on track
          with Telegram reminders.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          href="/signup"
          className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
        >
          Sign up
        </Link>
        <Link
          href="/login"
          className="rounded-md border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
        >
          Log in
        </Link>
      </div>

      <section
        aria-label="What Ilm AI does"
        className="grid gap-4 sm:grid-cols-2"
      >
        {features.map((feature) => (
          <div
            key={feature.title}
            className="flex flex-col gap-1.5 rounded-lg border border-slate-200 p-4"
          >
            <h2 className="text-sm font-semibold">{feature.title}</h2>
            <p className="text-sm text-slate-600">{feature.body}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
