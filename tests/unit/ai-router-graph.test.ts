// tests/unit/ai-router-graph.test.ts
//
// Exercises the front-door router with a mocked classifier. Verifies:
//   - high-confidence intents route to their destination
//   - low-confidence intents route to ask_clarification
//   - intent=unclear always routes to ask_clarification regardless
//     of confidence
//   - the 20-input golden test (mocked classifier responses)

import { describe, it, expect, vi, beforeEach } from "vitest";

const structuredInvokeMock = vi.fn();

vi.mock("@/lib/ai/checkpointer", async () => {
  // Real in-memory checkpointer — fully implements BaseCheckpointSaver
  // (getTuple/list/put/putWrites), which the Pregel loop calls on invoke.
  const { MemorySaver } = await vi.importActual<
    typeof import("@langchain/langgraph")
  >("@langchain/langgraph");
  return { getCheckpointer: () => new MemorySaver() };
});

vi.mock("@/lib/ai/models", () => ({
  createModel: () => ({
    withStructuredOutput: () => ({
      invoke: (...args: unknown[]) => structuredInvokeMock(...args),
    }),
  }),
}));

beforeEach(() => {
  structuredInvokeMock.mockReset();
});

async function invokeRouter(message: string) {
  const { assistantGraph } = await import("@/lib/ai/graphs/router.graph");
  const { HumanMessage } = await import("@langchain/core/messages");
  return await assistantGraph.invoke(
    {
      userId: "u-A",
      decision: null,
      destination: null,
      messages: [new HumanMessage(message)],
    },
    { configurable: { thread_id: `user-u-A-assistant-test-${Math.random()}` } },
  );
}

describe("router — high-confidence intents route correctly", () => {
  it("companion at 0.95 → companion", async () => {
    structuredInvokeMock.mockResolvedValue({
      intent: "companion",
      confidence: 0.95,
      clarification: null,
    });
    const out = await invokeRouter("Explain section 3 of the textbook");
    expect(out.destination).toBe("companion");
  });

  it("quiz at 0.9 → quiz", async () => {
    structuredInvokeMock.mockResolvedValue({
      intent: "quiz",
      confidence: 0.9,
      clarification: null,
    });
    const out = await invokeRouter("Quiz me on chapter 5");
    expect(out.destination).toBe("quiz");
  });

  it("plan at 0.85 → plan", async () => {
    structuredInvokeMock.mockResolvedValue({
      intent: "plan",
      confidence: 0.85,
      clarification: null,
    });
    const out = await invokeRouter("Build me a 4-week learning plan");
    expect(out.destination).toBe("plan");
  });

  it("gap_report at 0.8 → gap_report", async () => {
    structuredInvokeMock.mockResolvedValue({
      intent: "gap_report",
      confidence: 0.8,
      clarification: null,
    });
    const out = await invokeRouter("Where am I weakest?");
    expect(out.destination).toBe("gap_report");
  });
});

describe("router — fallback path", () => {
  it("unclear (any confidence) → ask_clarification", async () => {
    structuredInvokeMock.mockResolvedValue({
      intent: "unclear",
      confidence: 0.99, // even high
      clarification: "Could you say more about what you want?",
    });
    const out = await invokeRouter("hi");
    expect(out.destination).toBe("ask_clarification");
  });

  it("intent=quiz at confidence < 0.65 → ask_clarification", async () => {
    structuredInvokeMock.mockResolvedValue({
      intent: "quiz",
      confidence: 0.5,
      clarification: "Quiz on what topic?",
    });
    const out = await invokeRouter("test me");
    expect(out.destination).toBe("ask_clarification");
  });

  it("intent=companion at exactly 0.65 routes to companion (boundary)", async () => {
    structuredInvokeMock.mockResolvedValue({
      intent: "companion",
      confidence: 0.65,
      clarification: null,
    });
    const out = await invokeRouter("Tell me about chapter 1");
    expect(out.destination).toBe("companion");
  });
});

describe("router — 20-input golden coverage (mocked classifier)", () => {
  // The mock returns a different decision per input — we verify the
  // routing function maps decision → destination correctly.
  const golden: Array<{
    input: string;
    decision: { intent: string; confidence: number; clarification: string | null };
    expected: string;
  }> = [
    { input: "Explain X", decision: { intent: "companion", confidence: 0.9, clarification: null }, expected: "companion" },
    { input: "What does Y mean?", decision: { intent: "companion", confidence: 0.85, clarification: null }, expected: "companion" },
    { input: "I'm confused about Z", decision: { intent: "companion", confidence: 0.78, clarification: null }, expected: "companion" },
    { input: "Discuss the paragraph", decision: { intent: "companion", confidence: 0.7, clarification: null }, expected: "companion" },
    { input: "Quiz me", decision: { intent: "quiz", confidence: 0.95, clarification: null }, expected: "quiz" },
    { input: "Test my understanding", decision: { intent: "quiz", confidence: 0.85, clarification: null }, expected: "quiz" },
    { input: "Give me a question", decision: { intent: "quiz", confidence: 0.8, clarification: null }, expected: "quiz" },
    { input: "Multiple choice please", decision: { intent: "quiz", confidence: 0.75, clarification: null }, expected: "quiz" },
    { input: "Build a study plan", decision: { intent: "plan", confidence: 0.9, clarification: null }, expected: "plan" },
    { input: "Schedule my week", decision: { intent: "plan", confidence: 0.85, clarification: null }, expected: "plan" },
    { input: "What should I study?", decision: { intent: "plan", confidence: 0.7, clarification: null }, expected: "plan" },
    { input: "Plan for 4 weeks", decision: { intent: "plan", confidence: 0.95, clarification: null }, expected: "plan" },
    { input: "Where am I weak?", decision: { intent: "gap_report", confidence: 0.9, clarification: null }, expected: "gap_report" },
    { input: "Show my gaps", decision: { intent: "gap_report", confidence: 0.85, clarification: null }, expected: "gap_report" },
    { input: "Which concepts do I miss?", decision: { intent: "gap_report", confidence: 0.8, clarification: null }, expected: "gap_report" },
    { input: "My progress report", decision: { intent: "gap_report", confidence: 0.7, clarification: null }, expected: "gap_report" },
    { input: "hi", decision: { intent: "unclear", confidence: 0.3, clarification: "What can I help with?" }, expected: "ask_clarification" },
    { input: "help", decision: { intent: "unclear", confidence: 0.4, clarification: "What kind of help?" }, expected: "ask_clarification" },
    { input: "thanks", decision: { intent: "unclear", confidence: 0.5, clarification: "Anything else I can help with?" }, expected: "ask_clarification" },
    { input: "quiz me on something", decision: { intent: "quiz", confidence: 0.55, clarification: "On which material?" }, expected: "ask_clarification" },
  ];

  for (const g of golden) {
    it(`"${g.input}" → ${g.expected}`, async () => {
      structuredInvokeMock.mockResolvedValue(g.decision);
      const out = await invokeRouter(g.input);
      expect(out.destination).toBe(g.expected);
    });
  }
});
