"use client";

// The Telegram section of the /profile page — the in-app half of Feature 4.
//
// Three controls, each backed by a server action in `../actions.ts`:
//   - Generate link code — mints a one-time code (high-entropy, stored only as
//     a SHA-256 hash, 300s TTL, 5-attempt cap; all enforced server-side) and
//     shows the plaintext ONCE for the user to send to the bot as /start <code>.
//   - Daily reminder time — an "HH:MM" input; an empty value turns it off.
//   - Unlink — clears the linked chat (a confirmation guards the click).
//
// No secret is ever rendered from server state: the linked/pending flags come
// from `getTelegramLinkView`, which never returns the code hash. The plaintext
// code only ever exists in the action result of the request that minted it.

import { useActionState, useState, useTransition } from "react";

import {
  generateTelegramLinkCode,
  saveReminderTime,
  unlinkTelegramAccount,
  type TelegramActionState,
} from "../actions";
import type { TelegramLinkView } from "@/lib/dal/telegram";

/** Telegram bot handle (without the leading @), if one is configured. */
const BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;

export function TelegramSection({ link }: { link: TelegramLinkView }) {
  return (
    <section
      aria-labelledby="telegram-heading"
      className="flex flex-col gap-4 rounded-lg border border-slate-200 p-5"
    >
      <div>
        <h2
          id="telegram-heading"
          className="text-lg font-semibold tracking-tight"
        >
          Telegram bot
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Link Telegram to get a daily study reminder and streak updates. Send{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">
            /status
          </code>{" "}
          to the bot anytime to check your streak and goal.
        </p>
      </div>

      <LinkStatus link={link} />
      <ReminderTimeForm reminderTime={link.reminderTime} />
    </section>
  );
}

/** The linked / not-linked state plus the matching primary control. */
function LinkStatus({ link }: { link: TelegramLinkView }) {
  if (link.linked) {
    return (
      <div className="flex flex-col gap-3 rounded-md bg-green-50 p-4">
        <p className="text-sm font-medium text-green-800">
          <span aria-hidden="true">✓ </span>Telegram is linked.
        </p>
        <p className="text-sm text-green-700">
          Current streak: {link.streakCount}{" "}
          {link.streakCount === 1 ? "day" : "days"}.
        </p>
        <UnlinkControl />
      </div>
    );
  }

  return <GenerateCodeControl codePending={link.codePending} />;
}

/** Generate-code button + one-time code display. */
function GenerateCodeControl({ codePending }: { codePending: boolean }) {
  const [state, setState] = useState<TelegramActionState>(undefined);
  const [pending, startTransition] = useTransition();

  function generate() {
    startTransition(async () => {
      setState(await generateTelegramLinkCode());
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">
        {codePending
          ? "You have a link code pending. Generate a new one if it has expired."
          : "Telegram is not linked yet. Generate a one-time code to connect it."}
      </p>

      <button
        type="button"
        onClick={generate}
        disabled={pending}
        className="self-start rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:opacity-60"
      >
        {pending ? "Generating…" : "Generate link code"}
      </button>

      {state?.status === "code" ? (
        <div className="flex flex-col gap-2 rounded-md border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-medium text-slate-800">
            Your one-time link code
          </p>
          <code className="select-all rounded bg-white px-3 py-2 font-mono text-base tracking-wider text-slate-900">
            {state.code}
          </code>
          <p className="text-xs text-slate-600">
            Send this to the bot as{" "}
            <span className="font-mono">/start {state.code}</span>. It expires
            in 5 minutes and can be used once.
          </p>
          {BOT_USERNAME ? (
            <a
              href={`https://t.me/${BOT_USERNAME}?start=${state.code}`}
              target="_blank"
              rel="noopener noreferrer"
              className="self-start text-sm font-medium text-slate-900 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            >
              Open Telegram and link now
            </a>
          ) : null}
        </div>
      ) : null}

      {state?.status === "error" ? (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

/** Unlink button, guarded by a native confirm(). */
function UnlinkControl() {
  const [state, setState] = useState<TelegramActionState>(undefined);
  const [pending, startTransition] = useTransition();

  function unlink() {
    if (
      !window.confirm(
        "Unlink Telegram? You will stop receiving reminders until you link again.",
      )
    ) {
      return;
    }
    startTransition(async () => {
      setState(await unlinkTelegramAccount());
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={unlink}
        disabled={pending}
        className="self-start rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:opacity-60"
      >
        {pending ? "Unlinking…" : "Unlink Telegram"}
      </button>
      {state?.status === "error" ? (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

/** The daily-reminder time form. An empty value clears the reminder. */
function ReminderTimeForm({ reminderTime }: { reminderTime: string | null }) {
  const [state, formAction, pending] = useActionState(
    saveReminderTime,
    undefined,
  );

  return (
    <form action={formAction} className="flex flex-col gap-2">
      <label
        htmlFor="reminderTime"
        className="text-sm font-medium text-slate-800"
      >
        Daily reminder time
      </label>
      <p className="text-xs text-slate-600">
        When to send the daily study reminder (24-hour time, leave blank to turn
        it off).
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          id="reminderTime"
          name="reminderTime"
          type="time"
          defaultValue={reminderTime ?? ""}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save reminder"}
        </button>
      </div>

      {state?.status === "error" ? (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      ) : null}
      {state?.status === "ok" ? (
        <p role="status" className="text-sm text-green-700">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
