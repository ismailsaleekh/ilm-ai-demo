// The streak-check job.
//
// THE RELIABILITY RULES (audited by `job-reliability-reviewer`, and a
// spec-level requirement — see openspec/specs/telegram-bot/spec.md "Streak
// Notifications" / "Scheduled Job Reliability"):
//
//   - IDEMPOTENT: the job derives whether to notify purely from the stored
//     `streak_count`. Notifying is a milestone check; re-running the job the
//     same day evaluates the same counts and is safe (a real deployment would
//     also de-dupe the notification per day — kept simple for the demo).
//   - OVERLAP-GUARDED: a module-level `running` flag makes a tick a no-op
//     while the previous run has not finished.
//   - FAILURE-ISOLATED: a per-user failure is caught and logged; a whole-run
//     failure is caught so it is never thrown into the node-cron scheduler.
//
// GRACEFUL DEGRADATION (R3): like the reminder job, the streak check skips
// bot initialisation entirely when no real `TELEGRAM_BOT_TOKEN` is configured
// (and when no users are linked), so the demo's placeholder token produces no
// caught-`401` noise. It works normally once a real token is supplied.
//
// This is a plain async function — no queue, no worker process.

import {
  bot,
  ensureBotInitialized,
  isTelegramConfigured,
} from "@/lib/telegram/bot";
import { listLinkedUsers } from "@/lib/dal/telegram";

/** Overlap guard — true while a run is in flight. */
let running = false;

/** Streak lengths worth a congratulatory notification. */
export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100];

/** Whether a streak count has just reached a milestone worth announcing. */
export function isStreakMilestone(streak: number): boolean {
  return STREAK_MILESTONES.includes(streak);
}

/**
 * Run the streak-check pass.
 *
 * Notifies every linked user whose current `streak_count` is a milestone.
 * Returns the number of notifications sent (0 when the overlap guard skipped
 * the run).
 */
export async function runStreakJob(): Promise<number> {
  // Overlap guard: skip if the previous run is still active.
  if (running) {
    console.warn("[streak] previous run still active — tick skipped");
    return 0;
  }
  running = true;

  let sent = 0;
  try {
    // Graceful degradation: skip silently when only a placeholder token is
    // present — no point reaching Telegram, and no caught 401 in the log.
    if (!isTelegramConfigured()) {
      return 0;
    }

    // Fast path: nothing to notify when no users are linked.
    const links = await listLinkedUsers();
    if (links.length === 0) {
      return 0;
    }

    const ready = await ensureBotInitialized();
    if (!ready) {
      return 0;
    }

    for (const link of links) {
      if (!link.telegramChatId) continue;
      if (!isStreakMilestone(link.streakCount)) continue;

      try {
        await bot.api.sendMessage(
          link.telegramChatId,
          `${link.streakCount}-day streak — keep it up! Consistency is how ` +
            "the goal gets reached.",
        );
        sent += 1;
      } catch (err) {
        // A per-user failure is logged and does NOT abort the batch.
        console.error("[streak] notify failed", {
          userId: link.userId,
          err,
        });
      }
    }
  } catch (err) {
    // A whole-run failure is caught here so it is never thrown into node-cron.
    console.error("[streak] run failed", err);
  } finally {
    running = false;
  }
  return sent;
}
