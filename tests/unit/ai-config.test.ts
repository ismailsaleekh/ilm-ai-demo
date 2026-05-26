// tests/unit/ai-config.test.ts
//
// Tests for the AI_ENABLED demo-mode predicate. The predicate is the
// single source of truth for whether an AI route attempts a real
// provider call or returns a canned demo response.
//
// AI_ENABLED / AI_PROVIDER are computed at module-import time from env.
// To vary the env per case we (1) stub env vars with vi.stubEnv and
// (2) vi.resetModules() so a fresh `import` re-evaluates the module
// (a query-string cache-bust does NOT re-evaluate transitive deps).

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

async function loadConfig() {
  vi.resetModules();
  return import("@/lib/ai/config");
}

beforeEach(() => {
  // Start each case with NO live keys configured.
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("OPENROUTER_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("AI_ENABLED predicate", () => {
  it("is false when no key is set", async () => {
    const { AI_ENABLED, AI_PROVIDER } = await loadConfig();
    expect(AI_ENABLED).toBe(false);
    expect(AI_PROVIDER).toBe("none");
  });

  it("is false when ANTHROPIC_API_KEY is the empty string", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { AI_ENABLED } = await loadConfig();
    expect(AI_ENABLED).toBe(false);
  });

  it("is false when ANTHROPIC_API_KEY starts with 'placeholder' (any case)", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "placeholder-set-a-real-key");
    let mod = await loadConfig();
    expect(mod.AI_ENABLED).toBe(false);

    vi.stubEnv("ANTHROPIC_API_KEY", "PLACEHOLDER-uppercase");
    mod = await loadConfig();
    expect(mod.AI_ENABLED).toBe(false);
  });

  it("is true (provider=anthropic) when ANTHROPIC_API_KEY is a real value", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-xxxxxxxxxxxxxxxx");
    const { AI_ENABLED, AI_PROVIDER } = await loadConfig();
    expect(AI_ENABLED).toBe(true);
    expect(AI_PROVIDER).toBe("anthropic");
  });

  it("is true (provider=openrouter) when OPENROUTER_API_KEY is a real value", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-xxxxxxxx");
    const { AI_ENABLED, AI_PROVIDER } = await loadConfig();
    expect(AI_ENABLED).toBe(true);
    expect(AI_PROVIDER).toBe("openrouter");
  });

  it("prefers OpenRouter when both keys are present", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-xxxx");
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-xxxx");
    const { AI_PROVIDER } = await loadConfig();
    expect(AI_PROVIDER).toBe("openrouter");
  });
});

describe("requireAIEnabled / AIDisabledError", () => {
  it("throws AIDisabledError when AI is not enabled", async () => {
    const { requireAIEnabled, AIDisabledError } = await loadConfig();
    expect(() => requireAIEnabled()).toThrow(AIDisabledError);
  });

  it("does not throw when AI is enabled", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-xxxxxxxxxxxx");
    const { requireAIEnabled } = await loadConfig();
    expect(() => requireAIEnabled()).not.toThrow();
  });

  it("AIDisabledError carries the AI_DISABLED code", async () => {
    const { AIDisabledError } = await loadConfig();
    const e = new AIDisabledError();
    expect(e.code).toBe("AI_DISABLED");
    expect(e.name).toBe("AIDisabledError");
  });
});

describe("demoModeResponse", () => {
  it("includes the feature label, demoMode: true, and a setup hint", async () => {
    const { demoModeResponse } = await loadConfig();
    const r = demoModeResponse("companion chat");
    expect(r.demoMode).toBe(true);
    expect(r.message).toContain("companion chat");
    expect(r.setupHint).toContain("ANTHROPIC_API_KEY");
  });
});
