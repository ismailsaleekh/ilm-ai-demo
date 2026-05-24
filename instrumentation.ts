// Next.js instrumentation hook — the single, correct place to bootstrap
// process-wide singletons when the app boots.
//
// WHY HERE: `register()` is called once per server process, before any
// request is served. That is exactly the lifecycle our boot-time
// singletons need — start them once at boot, not per-request and not
// per-module-import.
//
// WHAT BOOTS HERE:
//   1. LangGraph PostgresSaver setup (Session 2 — ai-c0). Idempotent
//      schema migration that creates the four `langgraph_*` tables on
//      first run.
//   2. node-cron Telegram scheduler (Session 1 — F4). Daily-reminder
//      and streak jobs.
//
// THE GUARDS, in order:
//   1. RUNTIME GUARD — `register()` also runs in the Edge runtime,
//      where node-cron timers and LangGraph's PostgresSaver do not
//      belong. We start them ONLY when `NEXT_RUNTIME === "nodejs"`.
//   2. SINGLE REGISTRATION — each subsystem is idempotent on its own
//      (`startScheduler()` returns already-registered tasks without
//      creating duplicates; `setupCheckpointer()` short-circuits after
//      the first successful run).
//   3. CRASH ISOLATION — each bootstrap is wrapped in try/catch so a
//      single subsystem failure never aborts app startup. With a
//      placeholder `TELEGRAM_BOT_TOKEN` or `ANTHROPIC_API_KEY`, the
//      registrations still succeed (Telegram cron schedules register
//      without making outbound calls; the LangGraph checkpointer setup
//      is purely a DB migration that does not require any LLM key).

export async function register(): Promise<void> {
  // Edge runtime has no place for node-cron timers or PostgresSaver —
  // nodejs only.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // 1) LangGraph checkpointer — Session 2.
  try {
    // Dynamically imported so the LangGraph dependency is never pulled
    // into a non-nodejs bundle.
    const { setupCheckpointer } = await import("@/lib/ai/checkpointer");
    await setupCheckpointer();
  } catch (err) {
    // A checkpointer setup failure must never take down the app.
    console.error(
      "[instrumentation] LangGraph checkpointer setup failed — AI features will fail at runtime",
      err,
    );
  }

  // 2) Telegram scheduler — Session 1 (F4).
  try {
    // Imported dynamically so the node-cron dependency is never pulled
    // into a non-nodejs bundle.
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
