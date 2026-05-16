// Next.js instrumentation hook — the single, correct place to start the
// F4 background scheduler when the app boots.
//
// WHY HERE: `register()` is called once per server process, before any
// request is served. That is exactly the lifecycle the node-cron scheduler
// needs — start it once at boot, not per-request and not per-module-import.
//
// THE GUARDS, in order:
//   1. RUNTIME GUARD — `register()` also runs in the Edge runtime, where
//      `node-cron` (and its timers) do not belong. We start the scheduler
//      ONLY when `NEXT_RUNTIME === "nodejs"`.
//   2. SINGLE REGISTRATION — `startScheduler()` is itself idempotent (a second
//      call returns the already-registered tasks without creating new timers),
//      so even if `register()` is somehow invoked twice (a dev hot-reload
//      re-evaluating this module) no duplicate cron timers are created.
//   3. CRASH ISOLATION — registration is wrapped in try/catch so a scheduler
//      failure can never abort app startup. With a placeholder
//      `TELEGRAM_BOT_TOKEN`, registering the cron schedules still succeeds
//      (the schedules are registered here; an actual outbound Telegram call
//      only happens later, inside a job tick, and each job catches its own
//      failures — see lib/jobs/reminder.ts / streak.ts).

export async function register(): Promise<void> {
  // Edge runtime has no place for node-cron timers — nodejs only.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  try {
    // Imported dynamically so the node-cron dependency is never pulled into a
    // non-nodejs bundle.
    const { startScheduler } = await import("@/lib/jobs/scheduler");
    const tasks = startScheduler();
    console.info(
      `[instrumentation] telegram scheduler started — ${tasks.length} job(s) registered`,
    );
  } catch (err) {
    // A scheduler failure must never take down the app.
    console.error("[instrumentation] failed to start scheduler", err);
  }
}
