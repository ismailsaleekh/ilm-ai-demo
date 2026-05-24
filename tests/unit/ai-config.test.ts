// tests/unit/ai-config.test.ts
//
// Tests for the AI_ENABLED demo-mode predicate. The predicate is the
// single source of truth for whether an AI route attempts a real
// Anthropic call or returns a canned demo response.

import { describe, it, expect, beforeEach, afterEach } from "vitest";

const ORIGINAL_KEY = process.env.ANTHROPIC_API_KEY;

async function importFresh() {
  // The config module reads the env var once at import time. Vitest's
  // module cache is per-test-file by default; we vary the env between
  // assertions by importing dynamically and clearing the cache.
  const mod = await import("@/lib/ai/config?t=" + Date.now());
  return mod as typeof import("@/lib/ai/config");
}

describe("AI_ENABLED predicate", () => {
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterEach(() => {
    if (ORIGINAL_KEY === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = ORIGINAL_KEY;
  });

  it("is false when ANTHROPIC_API_KEY is unset", async () => {
    const { AI_ENABLED } = await importFresh();
    expect(AI_ENABLED).toBe(false);
  });

  it("is false when ANTHROPIC_API_KEY is the empty string", async () => {
    process.env.ANTHROPIC_API_KEY = "";
    const { AI_ENABLED } = await importFresh();
    expect(AI_ENABLED).toBe(false);
  });

  it("is false when ANTHROPIC_API_KEY starts with 'placeholder' (any case)", async () => {
    process.env.ANTHROPIC_API_KEY = "placeholder-set-a-real-key";
    let mod = await importFresh();
    expect(mod.AI_ENABLED).toBe(false);

    process.env.ANTHROPIC_API_KEY = "PLACEHOLDER-uppercase";
    mod = await importFresh();
    expect(mod.AI_ENABLED).toBe(false);
  });

  it("is true when ANTHROPIC_API_KEY is a non-placeholder value", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-xxxxxxxxxxxxxxxx";
    const { AI_ENABLED } = await importFresh();
    expect(AI_ENABLED).toBe(true);
  });
});

describe("requireAIEnabled / AIDisabledError", () => {
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterEach(() => {
    if (ORIGINAL_KEY === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = ORIGINAL_KEY;
  });

  it("throws AIDisabledError when AI is not enabled", async () => {
    const { requireAIEnabled, AIDisabledError } = await importFresh();
    expect(() => requireAIEnabled()).toThrow(AIDisabledError);
  });

  it("does not throw when AI is enabled", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-xxxxxxxxxxxx";
    const { requireAIEnabled } = await importFresh();
    expect(() => requireAIEnabled()).not.toThrow();
  });

  it("AIDisabledError carries the AI_DISABLED code", async () => {
    const { AIDisabledError } = await importFresh();
    const e = new AIDisabledError();
    expect(e.code).toBe("AI_DISABLED");
    expect(e.name).toBe("AIDisabledError");
  });
});

describe("demoModeResponse", () => {
  it("includes the feature label, demoMode: true, and a setup hint", async () => {
    const { demoModeResponse } = await importFresh();
    const r = demoModeResponse("companion chat");
    expect(r.demoMode).toBe(true);
    expect(r.message).toContain("companion chat");
    expect(r.setupHint).toContain("ANTHROPIC_API_KEY");
  });
});
