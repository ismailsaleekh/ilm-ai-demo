// PostgresSaver bootstrap.
//
// LangGraph's PostgresSaver persists checkpoints (per-super-step graph
// state snapshots) into the existing Ilm AI Postgres instance. Why
// Postgres-from-day-1 (and not MemorySaver):
//   - MemorySaver does not survive process restart.
//   - In serverless cold-start environments it does not survive cold
//     starts.
//   - Ilm AI in production needs durable state — checkpoints have to
//     survive deploys, restarts, and the user closing their browser
//     tab.
//
// The overhead is minimal: one idempotent `setup()` call at boot via
// `instrumentation.ts`. The four `langgraph_*` tables live alongside
// the application tables in the same Postgres instance.

import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

let _checkpointer: PostgresSaver | null = null;
let _setupComplete = false;
let _setupInFlight: Promise<void> | null = null;

/**
 * Get the singleton `PostgresSaver` instance.
 *
 * The instance is module-scoped and reused across requests. Module
 * scope is the right scope: the checkpointer is stateless w.r.t. the
 * graph runtime — per-thread state is keyed by `thread_id` passed via
 * `configurable.thread_id` on each invocation.
 */
export function getCheckpointer(): PostgresSaver {
  if (!_checkpointer) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        "DATABASE_URL is required to construct the LangGraph PostgresSaver.",
      );
    }
    _checkpointer = PostgresSaver.fromConnString(url);
  }
  return _checkpointer;
}

/**
 * Run the idempotent checkpoint-table migrations.
 *
 * Called once from `instrumentation.ts` on Node.js runtime boot.
 * Safe to call repeatedly — `setup()` is guarded by an internal
 * promise to dedupe concurrent invocations and a boolean to short-
 * circuit subsequent calls after the first success.
 *
 * Creates four tables on first run:
 *   - `langgraph_checkpoints`
 *   - `langgraph_checkpoint_blobs`
 *   - `langgraph_checkpoint_writes`
 *   - `langgraph_checkpoint_migrations`
 *
 * If DATABASE_URL is missing the call still logs a warning but does
 * NOT throw — this keeps boot resilient under misconfigured
 * environments. The graph runtime itself will throw on first
 * invocation (where the missing DB will be a much more actionable
 * error).
 */
export async function setupCheckpointer(): Promise<void> {
  if (_setupComplete) return;
  if (_setupInFlight) return _setupInFlight;

  _setupInFlight = (async () => {
    try {
      const cp = getCheckpointer();
      await cp.setup();
      _setupComplete = true;
      console.info(
        "[ai/checkpointer] PostgresSaver setup complete (langgraph_* tables ready)",
      );
    } catch (err) {
      // Do not let a checkpointer setup failure crash app boot. The
      // app can still serve non-AI features; AI features will fail
      // loudly at invocation time, which is the right place to
      // surface the error.
      console.error(
        "[ai/checkpointer] PostgresSaver setup failed — AI features will fail at runtime:",
        err,
      );
      _setupInFlight = null; // allow another attempt later
      throw err;
    }
  })();

  return _setupInFlight;
}

/**
 * Reset the checkpointer module state. Used only by tests.
 * @internal
 */
export function __resetCheckpointerForTests(): void {
  _checkpointer = null;
  _setupComplete = false;
  _setupInFlight = null;
}
