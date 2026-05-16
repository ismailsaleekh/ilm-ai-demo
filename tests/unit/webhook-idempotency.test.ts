import { describe, it, expect, beforeEach, vi } from "vitest";

// DB-free: the Drizzle `db` client is mocked with an in-memory `stripe_events`
// store that ENFORCES the UNIQUE constraint on `event_id` — exactly the
// constraint the real migration creates. This suite proves the spec-level
// "Idempotent Event Processing" requirement WITHOUT a live Postgres, so
// `pnpm test:unit` (the Stop-hook gate) runs anywhere.
//
// The two scenarios from openspec/specs/subscriptions/spec.md:
//   - Duplicate delivery: the same event delivered twice creates exactly ONE
//     row and runs the side effect exactly ONCE.
//   - Crash between insert and side effect: a row left status='queued' is
//     re-processed on the next delivery (NOT skipped as a duplicate).

// ── In-memory mock of the `stripe_events` table ──────────────────────────────
//
// One array of rows; the mocked `insert().onConflictDoNothing()` refuses a
// second row with the same `event_id`, just like the real UNIQUE index.

type EventRow = {
  id: string;
  eventId: string;
  type: string;
  status: "queued" | "processed";
};

let rows: EventRow[] = [];
let seq = 0;

function makeDb() {
  return {
    insert: () => ({
      values: (vals: { eventId: string; type: string }) => ({
        onConflictDoNothing: () => ({
          returning: () => {
            // UNIQUE(event_id): a row with this id already exists → no insert.
            if (rows.some((r) => r.eventId === vals.eventId)) {
              return Promise.resolve([]);
            }
            const row: EventRow = {
              id: `row_${++seq}`,
              eventId: vals.eventId,
              type: vals.type,
              status: "queued",
            };
            rows.push(row);
            return Promise.resolve([{ id: row.id }]);
          },
        }),
      }),
    }),
    select: () => ({
      from: () => ({
        where: (matcher: (r: EventRow) => boolean) => ({
          limit: () =>
            Promise.resolve(rows.filter(matcher).map((r) => ({ ...r }))),
        }),
      }),
    }),
    update: () => ({
      set: (patch: Partial<EventRow>) => ({
        where: (matcher: (r: EventRow) => boolean) => {
          for (const r of rows) {
            if (matcher(r)) Object.assign(r, patch);
          }
          return Promise.resolve();
        },
      }),
    }),
  };
}

// drizzle-orm's `sql` template is used by idempotency.ts to build the
// event-id predicate; the mock's `where`/`update` accept a row-matcher
// function instead, so `sql` is stubbed to return such a matcher built from
// the interpolated event id.
vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    sql: (_strings: TemplateStringsArray, ...values: unknown[]) => {
      // idempotency.ts writes  sql`${stripeEvents.eventId} = ${eventId}`
      // → values[1] is the event id we filter on.
      const eventId = String(values[values.length - 1]);
      return (r: EventRow) => r.eventId === eventId;
    },
  };
});

vi.mock("@/lib/db", () => ({ db: makeDb() }));

// Imported AFTER the mocks are registered.
const { recordEvent, markEventProcessed } =
  await import("@/lib/stripe/webhook/idempotency");

beforeEach(() => {
  rows = [];
  seq = 0;
});

// A faithful stand-in for the webhook route's processing loop:
//   recordEvent → if new, run the side effect → markEventProcessed.
// `sideEffect` counts how many times the effect actually ran.
async function deliver(
  eventId: string,
  type: string,
  sideEffect: () => void,
): Promise<{ processed: boolean }> {
  const isNew = await recordEvent(eventId, type);
  if (!isNew) return { processed: false }; // idempotent replay → 200, no effect
  sideEffect();
  await markEventProcessed(eventId);
  return { processed: true };
}

describe("webhook idempotency — duplicate delivery", () => {
  it("a brand-new event is processed once", async () => {
    let effects = 0;
    const result = await deliver(
      "evt_abc123",
      "customer.subscription.updated",
      () => {
        effects += 1;
      },
    );
    expect(result.processed).toBe(true);
    expect(effects).toBe(1);
    expect(rows.length).toBe(1);
  });

  it("the SAME event delivered twice: one row, one side effect", async () => {
    let effects = 0;
    const run = () => {
      effects += 1;
    };

    // First delivery — processed.
    const first = await deliver(
      "evt_abc123",
      "customer.subscription.updated",
      run,
    );
    // Second delivery of the identical event — Stripe re-delivery.
    const second = await deliver(
      "evt_abc123",
      "customer.subscription.updated",
      run,
    );

    expect(first.processed).toBe(true);
    expect(second.processed).toBe(false); // replay → 200, no side effect
    expect(effects).toBe(1); // the side effect ran EXACTLY once
    expect(rows.length).toBe(1); // exactly ONE stripe_events row
    expect(rows[0].status).toBe("processed");
  });

  it("three deliveries of the same event still run the effect once", async () => {
    let effects = 0;
    const run = () => {
      effects += 1;
    };
    await deliver("evt_xyz", "checkout.session.completed", run);
    await deliver("evt_xyz", "checkout.session.completed", run);
    await deliver("evt_xyz", "checkout.session.completed", run);
    expect(effects).toBe(1);
    expect(rows.length).toBe(1);
  });

  it("distinct events are each processed once", async () => {
    let effects = 0;
    const run = () => {
      effects += 1;
    };
    await deliver("evt_one", "customer.subscription.updated", run);
    await deliver("evt_two", "customer.subscription.deleted", run);
    expect(effects).toBe(2);
    expect(rows.length).toBe(2);
  });
});

describe("webhook idempotency — crash between insert and side effect", () => {
  it("a queued row (prior crash) is re-processed, not skipped", async () => {
    // First delivery crashes AFTER the recordEvent insert but BEFORE the side
    // effect — so the row exists with status 'queued' and was never marked
    // processed.
    const firstIsNew = await recordEvent("evt_crash", "invoice.payment_failed");
    expect(firstIsNew).toBe(true);
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe("queued");
    // (no side effect, no markEventProcessed — simulating the crash)

    // Stripe re-delivers. recordEvent must detect the 'queued' row and report
    // the event as still needing processing — NOT silently skip it.
    let effects = 0;
    const result = await deliver("evt_crash", "invoice.payment_failed", () => {
      effects += 1;
    });
    expect(result.processed).toBe(true); // re-processed
    expect(effects).toBe(1);
    expect(rows.length).toBe(1); // still exactly one row (no duplicate)
    expect(rows[0].status).toBe("processed"); // now finalized
  });

  it("once a queued row is finalized, further deliveries are skipped", async () => {
    // Crash, then recover (as above)…
    await recordEvent("evt_crash2", "invoice.payment_failed");
    let effects = 0;
    await deliver("evt_crash2", "invoice.payment_failed", () => {
      effects += 1;
    });
    // …a later delivery is now a plain replay.
    const again = await deliver("evt_crash2", "invoice.payment_failed", () => {
      effects += 1;
    });
    expect(again.processed).toBe(false);
    expect(effects).toBe(1);
    expect(rows.length).toBe(1);
  });
});
