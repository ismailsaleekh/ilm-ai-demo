// tests/unit/ai-models.test.ts
//
// Tests that the model factory pins the correct Anthropic model id
// per tier. The exact strings were verified against
// https://platform.claude.com/docs/en/docs/about-claude/models on
// 2026-05-24.

import { describe, it, expect, beforeEach, afterEach } from "vitest";

const ORIGINAL_KEY = process.env.ANTHROPIC_API_KEY;

async function importFresh() {
  const mod = await import("@/lib/ai/models?t=" + Date.now());
  return mod as typeof import("@/lib/ai/models");
}

describe("MODEL_IDS — pinned Anthropic models (May 2026 GA)", () => {
  it("routing tier is exactly 'claude-haiku-4-5'", async () => {
    const { MODEL_IDS, modelIdFor } = await importFresh();
    expect(MODEL_IDS.routing).toBe("claude-haiku-4-5");
    expect(modelIdFor("routing")).toBe("claude-haiku-4-5");
  });

  it("generation tier is exactly 'claude-sonnet-4-6'", async () => {
    const { MODEL_IDS, modelIdFor } = await importFresh();
    expect(MODEL_IDS.generation).toBe("claude-sonnet-4-6");
    expect(modelIdFor("generation")).toBe("claude-sonnet-4-6");
  });

  it("reasoning tier is exactly 'claude-opus-4-7'", async () => {
    const { MODEL_IDS, modelIdFor } = await importFresh();
    expect(MODEL_IDS.reasoning).toBe("claude-opus-4-7");
    expect(modelIdFor("reasoning")).toBe("claude-opus-4-7");
  });
});

describe("MODEL_PRICING — verified May 2026", () => {
  it("matches the published per-MTok pricing on platform.claude.com", async () => {
    const { MODEL_PRICING } = await importFresh();
    expect(MODEL_PRICING.routing).toEqual({
      inputPerMTok: 1,
      outputPerMTok: 5,
    });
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
  beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterEach(() => {
    if (ORIGINAL_KEY === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = ORIGINAL_KEY;
  });

  it("throws AIDisabledError when ANTHROPIC_API_KEY is a placeholder", async () => {
    process.env.ANTHROPIC_API_KEY = "placeholder-x";
    const { createModel } = await importFresh();
    const { AIDisabledError } = await import("@/lib/ai/config?fresh=" + Date.now());
    expect(() => createModel("routing")).toThrow(AIDisabledError);
  });

  it("constructs a ChatAnthropic instance when AI is enabled", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    const { createModel } = await importFresh();
    const m = createModel("generation");
    // ChatAnthropic's constructor stores model name on `.lc_kwargs.model`
    // or `.model` depending on the version; we check via the public
    // properties LangChain exposes.
    expect(m).toBeDefined();
    // The model identifier should be set; the exact accessor depends on
    // LangChain version, so we do a stringify-based check that's robust
    // to API surface changes.
    const serialized = JSON.stringify(m);
    expect(serialized).toContain("claude-sonnet-4-6");
  });
});
