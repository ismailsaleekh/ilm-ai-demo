// tests/unit/ai-companion-graph.test.ts
//
// Exercises the companion graph end-to-end with a mocked LLM and a
// mocked DAL. Verifies:
//   - cross-user material id resolves to the "please pick" gate
//   - the gate response carries citation: null
//   - the LLM is invoked with the material content when present
//   - the structured response is propagated through state

import { describe, it, expect, vi, beforeEach } from "vitest";

const dbWhereMock = vi.fn();
const structuredInvokeMock = vi.fn();

vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (...args: unknown[]) => dbWhereMock(...args),
      }),
    }),
  },
}));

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
  dbWhereMock.mockReset();
  structuredInvokeMock.mockReset();
});

describe("companionGraph", () => {
  it("returns the gate response when no material is loaded", async () => {
    dbWhereMock.mockResolvedValue([]); // no rows — material missing or not owned
    const { companionGraph } = await import(
      "@/lib/ai/graphs/companion.graph"
    );
    const { HumanMessage } = await import("@langchain/core/messages");

    const result = await companionGraph.invoke(
      {
        userId: "u-A",
        materialId: "m-belongs-to-someone-else",
        materialText: null,
        answer: null,
        messages: [new HumanMessage("What is the main idea?")],
      },
      {
        configurable: { thread_id: "user-u-A-companion-test-1" },
      },
    );

    expect(result.answer).toBeDefined();
    expect(result.answer?.citation).toBeNull();
    // Gate response: politely asks the learner to pick a material.
    expect(result.answer?.text).toMatch(
      /don't have that material|pick one from your library/i,
    );
    // The LLM MUST NOT have been called.
    expect(structuredInvokeMock).not.toHaveBeenCalled();
  });

  it("invokes the LLM with material content when present", async () => {
    dbWhereMock.mockResolvedValue([
      { extractedText: "The mitochondria is the powerhouse of the cell." },
    ]);
    structuredInvokeMock.mockResolvedValue({
      text: "What part of the cell generates ATP?",
      citation: { materialId: "m-1", locator: "paragraph 1" },
      askedFollowup: true,
    });
    const { companionGraph } = await import(
      "@/lib/ai/graphs/companion.graph"
    );
    const { HumanMessage } = await import("@langchain/core/messages");

    const result = await companionGraph.invoke(
      {
        userId: "u-A",
        materialId: "m-1",
        materialText: null,
        answer: null,
        messages: [new HumanMessage("What does the mitochondria do?")],
      },
      {
        configurable: { thread_id: "user-u-A-companion-test-2" },
      },
    );

    expect(structuredInvokeMock).toHaveBeenCalledOnce();
    expect(result.answer?.citation?.materialId).toBe("m-1");
    expect(result.answer?.askedFollowup).toBe(true);
  });
});
