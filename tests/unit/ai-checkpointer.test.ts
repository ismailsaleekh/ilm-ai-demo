// tests/unit/ai-checkpointer.test.ts
//
// Tests the PostgresSaver bootstrap is idempotent and properly
// short-circuits on repeated calls. The actual Postgres interaction
// is mocked — the test verifies our wrapper's contract (singleton,
// dedupe-in-flight, short-circuit after success), not Postgres.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const ORIGINAL_URL = process.env.DATABASE_URL;

const setupCalls: number[] = [];

vi.mock("@langchain/langgraph-checkpoint-postgres", () => {
  return {
    PostgresSaver: class {
      static fromConnString(_url: string) {
        return new this();
      }
      async setup() {
        setupCalls.push(Date.now());
      }
    },
  };
});

beforeEach(() => {
  setupCalls.length = 0;
  process.env.DATABASE_URL = "postgresql://x";
});

afterEach(() => {
  if (ORIGINAL_URL === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = ORIGINAL_URL;
});

async function importFresh() {
  // Re-import to clear the module-scoped singleton between tests.
  const mod = await import(
    "@/lib/ai/checkpointer?t=" + Date.now() + "-" + Math.random()
  );
  return mod as typeof import("@/lib/ai/checkpointer");
}

describe("getCheckpointer", () => {
  it("requires DATABASE_URL", async () => {
    delete process.env.DATABASE_URL;
    const { getCheckpointer } = await importFresh();
    expect(() => getCheckpointer()).toThrow(/DATABASE_URL/);
  });

  it("returns the same instance across calls (singleton)", async () => {
    const { getCheckpointer } = await importFresh();
    const a = getCheckpointer();
    const b = getCheckpointer();
    expect(a).toBe(b);
  });
});

describe("setupCheckpointer", () => {
  it("calls PostgresSaver.setup() exactly once on first invocation", async () => {
    const { setupCheckpointer } = await importFresh();
    await setupCheckpointer();
    expect(setupCalls.length).toBe(1);
  });

  it("is idempotent — repeated calls do not re-run setup", async () => {
    const { setupCheckpointer } = await importFresh();
    await setupCheckpointer();
    await setupCheckpointer();
    await setupCheckpointer();
    expect(setupCalls.length).toBe(1);
  });

  it("dedupes concurrent calls into a single setup() invocation", async () => {
    const { setupCheckpointer } = await importFresh();
    await Promise.all([
      setupCheckpointer(),
      setupCheckpointer(),
      setupCheckpointer(),
    ]);
    expect(setupCalls.length).toBe(1);
  });
});
