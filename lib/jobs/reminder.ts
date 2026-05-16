// The daily-reminder job.
//
// THE RELIABILITY RULES (audited by `job-reliability-reviewer`, and a
// spec-level requirement — see openspec/specs/telegram-bot/spec.md "Daily
// Reminder" / "Scheduled Job Reliability"):
//
//   - IDEMPOTENT: a user is reminded at most once per day. After sending, the
//     job records `last_reminded_on`; a second tick the same day skips that
//     user. So a re-run, or two ticks landing in the same minute, is safe.
//   - OVERLAP-GUARDED: a module-level `running` flag makes a tick a no-op
//     while the previous run has not finished — a slow run never overlaps the
//     next.
//   - FAILURE-ISOLATED: a per-user send failure is caught and logged; it never
//     aborts the batch and is never thrown into the node-cron scheduler.
//
// GRACEFUL DEGRADATION (R3): the demo runs against a PLACEHOLDER bot token.
// Previously this tick called `ensureBotInitialized()` unconditionally, so
// every per-minute run hit Telegram's `getMe` with a fake token and logged a
// caught `[reminder] run failed … 401 Unauthorized`. The job now SKIPS bot
// initialisation when no real token is configured (and, as a fast path, when
// there are no linked users at all) — a placeholder token therefore produces
// ZERO error noise. Once a real `TELEGRAM_BOT_TOKEN` is supplied the job
// initialises the bot and sends reminders exactly as before.
//
// This is a plain async function — no queue, no worker process. `scheduler.ts`
// registers it on a node-cron schedule.

import {
  bot,
  ensureBotInitialized,
  isTelegramConfigured,
} from "@/lib/telegram/bot";
import { listLinkedUsers, markReminded } from "@/lib/dal/telegram";

/** Overlap guard — true while a run is in flight. */
let running = false;

/** "HH:MM" for a Date in the scheduler's local timezone. */
function hhmm(d: Date): string {
  return d.toTimeString().slice(0, 5);
}

/** "YYYY-MM-DD" for a Date in the scheduler's local timezone. */
function isoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Run the daily-reminder pass for the given moment (defaults to now).
 *
 * Sends a reminder to every linked user whose chosen `reminder_time` matches
 * the current minute and who has not already been reminded today. Returns the
 * number of reminders actually sent (0 when the overlap guard skipped the run)
 * — handy for tests and logging.
 */
export async function runReminderJob(at: Date = new Date()): Promise<number> {
  // Overlap guard: skip if the previous run is still active.
  if (running) {
    console.warn("[reminder] previous run still active — tick skipped");
    return 0;
  }
  running = true;

  let sent = 0;
  try {
    // Graceful degradation: with only a placeholder token there is no point
    // (and no clean way) to reach Telegram — skip silently rather than log a
    // caught 401 every minute.
    if (!isTelegramConfigured()) {
      return 0;
    }

    // Fast path: nothing to send when no users are linked — avoids a
    // needless `bot.init()` round-trip on an idle demo.
    const links = await listLinkedUsers();
    if (links.length === 0) {
      return 0;
    }

    // `ensureBotInitialized()` returns false only when no real token is
    // configured — already handled above — but the boolean is honoured here
    // too so a future change cannot silently send through an uninitialised bot.
    const ready = await ensureBotInitialized();
    if (!ready) {
      return 0;
    }

    const nowHhmm = hhmm(at);
    const today = isoDay(at);

    for (const link of links) {
      // Skip users with no reminder set, a non-matching time, or one already
      // reminded today (the idempotency check).
      if (!link.reminderTime || link.reminderTime !== nowHhmm) continue;
      if (link.lastRemindedOn === today) continue;
      if (!link.telegramChatId) continue;

      try {
        await bot.api.sendMessage(
          link.telegramChatId,
          "Time for today's study session. Open Ilm AI and keep your " +
            "streak going — send /status to see where you are.",
        );
        await markReminded(link.userId, today);
        sent += 1;
      } catch (err) {
        // A per-user failure is logged and does NOT abort the batch.
        console.error("[reminder] send failed", {
          userId: link.userId,
          err,
        });
      }
    }
  } catch (err) {
    // A whole-run failure is caught here so it is never thrown into node-cron.
    console.error("[reminder] run failed", err);
  } finally {
    running = false;
  }
  return sent;
}
