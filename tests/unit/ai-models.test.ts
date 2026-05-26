// tests/unit/ai-models.test.ts
//
// Tests the per-tier model factory. The Anthropic model ids were
// verified against platform.claude.com/docs on 2026-05-24.
//
// createModel reads AI_PROVIDER/AI_ENABLED (computed at import time
// from env), so env-dependent cases use vi.stubEnv + vi.resetModules
// to force a fresh module evaluation.

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

async function loadModels() {
  vi.resetModules();
  return import("@/lib/ai/models");
}

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("OPENROUTER_API_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("MODEL_IDS — pinned Anthropic models (May 2026 GA)", () => {
  it("routing tier is exactly 'claude-haiku-4-5'", async () => {
    const { MODEL_IDS } = await loadModels();
    expect(MODEL_IDS.routing).toBe("claude-haiku-4-5");
  });

  it("generation tier is exactly 'claude-sonnet-4-6'", async () => {
    const { MODEL_IDS } = await loadModels();
    expect(MODEL_IDS.generation).toBe("claude-sonnet-4-6");
  });

  it("reasoning tier is exactly 'claude-opus-4-7'", async () => {
    const { MODEL_IDS } = await loadModels();
    expect(MODEL_IDS.reasoning).toBe("claude-opus-4-7");
  });

  it("modelIdFor returns the Anthropic id per tier when on Anthropic", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const { modelIdFor } = await loadModels();
    expect(modelIdFor("routing")).toBe("claude-haiku-4-5");
    expect(modelIdFor("generation")).toBe("claude-sonnet-4-6");
    expect(modelIdFor("reasoning")).toBe("claude-opus-4-7");
  });

  it("modelIdFor returns the DeepSeek slug for every tier when on OpenRouter", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-test");
    const { modelIdFor } = await loadModels();
    expect(modelIdFor("routing")).toBe("deepseek/deepseek-v4-pro");
    expect(modelIdFor("generation")).toBe("deepseek/deepseek-v4-pro");
    expect(modelIdFor("reasoning")).toBe("deepseek/deepseek-v4-pro");
  });
});

describe("MODEL_PRICING — verified May 2026", () => {
  it("matches the published per-MTok pricing on platform.claude.com", async () => {
    const { MODEL_PRICING } = await loadModels();
    expect(MODEL_PRICING.routing).toEqual({ inputPerMTok: 1, outputPerMTok: 5 });
    expect(MODEL_PRICING.generation).toEqual({
      inputPerMTok: 3,
      outputPerMTok: 15,
    });
    expect(MODEL_PRICING.reasoning).toEqual({
      inputPerMTok: 5,
      outputPerMTok: 25,
    });
  });
});

describe("createModel — demo-mode guard", () => {
  it("throws AIDisabledError when no live key is configured", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "placeholder-x");
    const { createModel } = await loadModels();
    const { AIDisabledError } = await import("@/lib/ai/config");
    expect(() => createModel("routing")).toThrow(AIDisabledError);
  });

  it("constructs an Anthropic model (claude-sonnet-4-6) when on Anthropic", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const { createModel } = await loadModels();
    const m = createModel("generation");
    expect(m).toBeDefined();
    // Accessor varies by LangChain version; a stringify check is robust.
    expect(JSON.stringify(m)).toContain("claude-sonnet-4-6");
  });

  it("constructs an OpenRouter model (DeepSeek) when on OpenRouter", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-test");
    const { createModel } = await loadModels();
    const m = createModel("generation");
    expect(m).toBeDefined();
    expect(JSON.stringify(m)).toContain("deepseek/deepseek-v4-pro");
  });
});
