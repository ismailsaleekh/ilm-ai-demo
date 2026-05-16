// Webhook idempotency — exactly-once event processing.
//
// THE INVARIANT (audited by `webhook-idempotency-reviewer`, and a spec-level
// requirement — see openspec/specs/subscriptions/spec.md "Idempotent Event
// Processing"): each delivered Stripe event is processed AT MOST ONCE.
//
// Stripe guarantees at-LEAST-once delivery — the same event can arrive more
// than once (genuine retries after a slow response, network duplicates). The
// `stripe_events` table has a UNIQUE constraint on `event_id`; this module
// turns that constraint into exactly-once processing via insert-then-process:
//
//   1. `recordEvent(id, type)` inserts a `stripe_events` row. The insert uses
//      ON CONFLICT (event_id) DO NOTHING, so a re-delivery cannot create a
//      second row.
//        - Insert created a row              → status 'queued', PROCESS it.
//        - Conflict, existing row 'queued'   → a prior delivery inserted the
//          row but crashed before the side effect — PROCESS it again (the
//          handlers are convergent, so a re-run is safe).
//        - Conflict, existing row 'processed' → already done — SKIP, the
//          route returns 200 without any side effect.
//   2. After the side effect commits, `markEventProcessed(id)` flips the row
//      to 'processed' so a later re-delivery is skipped.
//
// `recordEvent` and the subscription state write run inside ONE transaction
// at the call site (the handler), so a row is never committed without its
// effect, nor an effect without its row.

import { sql } from "drizzle-orm";
import { db, type Db } from "@/lib/db";
import { stripeEvents } from "@/lib/db/schema";

/**
 * A Drizzle transaction handle, or the base `db`. `recordEvent` and
 * `markEventProcessed` accept either, so the webhook handler can run the
 * idempotency insert and the subscription write in the SAME transaction.
 */
export type DbExecutor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Insert the idempotency-ledger row for a Stripe event, and report whether
 * the event's side effect should run.
 *
 * Returns `true` when the event is NEW (the insert created a 'queued' row) or
 * when a previous delivery left a 'queued' row (a crash between the insert and
 * the side effect — the effect must be re-run). Returns `false` when the
 * event has already been fully processed ('processed') — the caller returns
 * 200 immediately and runs no side effect.
 *
 * @param eventId the Stripe event id, e.g. "evt_abc123".
 * @param type    the Stripe event type.
 * @param executor a transaction handle (preferred) or the base `db`.
 */
export async function recordEvent(
  eventId: string,
  type: string,
  executor: DbExecutor = db,
): Promise<boolean> {
  // INSERT ... ON CONFLICT DO NOTHING RETURNING: a brand-new event returns
  // its inserted row; a re-delivery returns no row (the UNIQUE constraint
  // suppressed the insert).
  const inserted = await executor
    .insert(stripeEvents)
    .values({ eventId, type, status: "queued" })
    .onConflictDoNothing({ target: stripeEvents.eventId })
    .returning({ id: stripeEvents.id });

  if (inserted.length > 0) {
    // Brand-new event — process it.
    return true;
  }

  // The event id already exists. Read the existing row's status to decide.
  const [existing] = await executor
    .select({ status: stripeEvents.status })
    .from(stripeEvents)
    .where(sql`${stripeEvents.eventId} = ${eventId}`)
    .limit(1);

  // 'queued' → a prior delivery crashed before the side effect: re-process.
  // 'processed' → already done: skip (route returns 200, no side effect).
  return existing?.status === "queued";
}

/**
 * Mark a Stripe event's ledger row as fully processed. Called AFTER the
 * event's side effect has committed, in the same transaction, so a later
 * re-delivery of the same event is skipped by `recordEvent`.
 */
export async function markEventProcessed(
  eventId: string,
  executor: DbExecutor = db,
): Promise<void> {
  await executor
    .update(stripeEvents)
    .set({ status: "processed", processedAt: new Date() })
    .where(sql`${stripeEvents.eventId} = ${eventId}`);
}
