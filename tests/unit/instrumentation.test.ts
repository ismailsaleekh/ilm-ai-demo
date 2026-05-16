import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Proves the Next.js instrumentation hook wires the F4 scheduler correctly:
//   - it starts the scheduler ONLY in the nodejs runtime (never on Edge),
//   - it tolerates a scheduler failure without throwing into app startup.
//
// `lib/jobs/scheduler.ts` is mocked so the test never touches node-cron — the
// scheduler's own idempotency is covered by its own suite; here we only care
// that `register()` calls it under the right conditions.

const startScheduler = vi.fn(() => [{}, {}]);

vi.mock("@/lib/jobs/scheduler", () => ({
  startScheduler,
}));

const { register } = await import("@/instrumentation");

const originalRuntime = process.env.NEXT_RUNTIME;

beforeEach(() => {
  startScheduler.mockClear();
  startScheduler.mockImplementation(() => [{}, {}]);
});

afterEach(() => {
  if (originalRuntime === undefined) {
    delete process.env.NEXT_RUNTIME;
  } else {
    process.env.NEXT_RUNTIME = originalRuntime;
  }
});

describe("instrumentation register()", () => {
  it("starts the scheduler in the nodejs runtime", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    await register();
    expect(startScheduler).toHaveBeenCalledTimes(1);
  });

  it("does NOT start the scheduler in the edge runtime", async () => {
    process.env.NEXT_RUNTIME = "edge";
    await register();
    expect(startScheduler).not.toHaveBeenCalled();
  });

  it("does NOT start the scheduler when the runtime is unset", async () => {
    delete process.env.NEXT_RUNTIME;
    await register();
    expect(startScheduler).not.toHaveBeenCalled();
  });

  it("never throws even if the scheduler fails to start", async () => {
    process.env.NEXT_RUNTIME = "nodejs";
    startScheduler.mockImplementation(() => {
      throw new Error("cron blew up");
    });
    await expect(register()).resolves.toBeUndefined();
  });
});
