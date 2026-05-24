// node-cron schedule definitions.
//
// THE APPROACH (audited by `job-reliability-reviewer`): the F4 background work
// is exactly two recurring jobs — a daily reminder and a streak check. That is
// a textbook node-cron use case: an in-process scheduler, no Redis, no worker
// process, no queue. (See build/phase0-stack-decisions.md §2 for why BullMQ
// was dropped — the shipped docker-compose.yml has no Redis.)
//
// Reliability is layered:
//   - Each cron expression is registered with an explicit `timezone`, so a
//     user's chosen reminder time means the same wall-clock time regardless of
//     where the server runs.
//   - node-cron's `noOverlap: true` is set AND each job carries its own
//     module-level overlap guard (see reminder.ts / streak.ts) — defence in
//     depth: a slow run never runs twice concurrently.
//   - The job functions catch their own failures and never throw into the
//     scheduler, so one bad run cannot stop later ticks.

import { schedule, type ScheduledTask } from "node-cron";
import { runReminderJob } from "@/lib/jobs/reminder";
import { runStreakJob } from "@/lib/jobs/streak";
import { runGapReportWeekly } from "@/lib/jobs/gap-report-weekly";

/**
 * The timezone every schedule is anchored to. A user's chosen "HH:MM" reminder
 * time is interpreted in this zone; keeping it explicit avoids the "works on
 * my laptop, wrong in prod" class of bug.
 */
export const SCHEDULER_TIMEZONE = process.env.SCHEDULER_TIMEZONE ?? "UTC";

/** The registered tasks, kept so they can be stopped on shutdown / rollback. */
const tasks: ScheduledTask[] = [];

/**
 * Register the two node-cron schedules. Idempotent — calling it twice does not
 * double-register (the second call returns the already-registered tasks).
 *
 *   - The reminder job ticks every minute; `runReminderJob` itself decides
 *     which users' chosen times match the current minute, so the schedule is
 *     a simple per-minute sweep.
 *   - The streak job runs once a day, early, after streaks for the day are
 *     settled.
 */
export function startScheduler(): ScheduledTask[] {
  if (tasks.length > 0) return tasks;

  // Every minute — the reminder sweep. runReminderJob matches `reminder_time`.
  tasks.push(
    schedule(
      "* * * * *",
      async () => {
        await runReminderJob();
      },
      {
        name: "telegram-daily-reminder",
        timezone: SCHEDULER_TIMEZONE,
        noOverlap: true,
      },
    ),
  );

  // 00:10 every day — the streak-milestone check.
  tasks.push(
    schedule(
      "10 0 * * *",
      async () => {
        await runStreakJob();
      },
      {
        name: "telegram-streak-check",
        timezone: SCHEDULER_TIMEZONE,
        noOverlap: true,
      },
    ),
  );

  // Sunday 20:00 — weekly AI gap report digest (ai-c5).
  // Auto-approval is gated by GAP_REPORT_CRON_AUTO_APPROVE=true.
  tasks.push(
    schedule(
      "0 20 * * 0",
      async () => {
        await runGapReportWeekly();
      },
      {
        name: "ai-gap-report-weekly",
        timezone: SCHEDULER_TIMEZONE,
        noOverlap: true,
      },
    ),
  );

  return tasks;
}

/** Stop every registered schedule — used on shutdown and on rollback. */
export async function stopScheduler(): Promise<void> {
  await Promise.all(tasks.map((t) => t.stop()));
  tasks.length = 0;
}
