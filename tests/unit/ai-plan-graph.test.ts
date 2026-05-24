// tests/unit/ai-plan-graph.test.ts
//
// Exercises the orchestrator-worker plan graph. Verifies:
//   - parallel workers each contribute a TopicPlan
//   - the synthesizer sees all of them
//   - the topicPlans reducer aggregates concurrent writes
//
// LLM responses are mocked; the graph runtime is real (so we test
// the actual fan-out behavior).

import { describe, it, expect, vi, beforeEach } from "vitest";

const orchestratorOutput = {
  topics: ["topic-A", "topic-B", "topic-C"],
  weeks: 3,
  targetDate: "2026-07-01",
};

const workerOutputs: Record<string, unknown> = {
  "topic-A": {
    topic: "topic-A",
    weekBreakdown: [
      { week: 1, focus: "intro A", materialIds: ["m1"], estimatedHours: 4 },
    ],
  },
  "topic-B": {
    topic: "topic-B",
    weekBreakdown: [
      { week: 2, focus: "intro B", materialIds: ["m2"], estimatedHours: 4 },
    ],
  },
  "topic-C": {
    topic: "topic-C",
    weekBreakdown: [
      { week: 3, focus: "intro C", materialIds: ["m3"], estimatedHours: 4 },
    ],
  },
};

const synthesizerOutput = {
  weeks: [
    {
      week: 1,
      topicBlocks: [
        { topic: "topic-A", focus: "intro A", materialIds: ["m1"], estimatedHours: 4 },
      ],
    },
    {
      week: 2,
      topicBlocks: [
        { topic: "topic-B", focus: "intro B", materialIds: ["m2"], estimatedHours: 4 },
      ],
    },
    {
      week: 3,
      topicBlocks: [
        { topic: "topic-C", focus: "intro C", materialIds: ["m3"], estimatedHours: 4 },
      ],
    },
  ],
  generatedAt: "2026-05-23T00:00:00Z",
  pendingApproval: true,
};

let invokeCallCount = 0;

vi.mock("@/lib/ai/checkpointer", () => ({
  getCheckpointer: () => ({
    setup: async () => {},
    get: async () => undefined,
    list: async function* () {},
    put: async () => undefined,
    putWrites: async () => undefined,
  }),
}));

vi.mock("@/lib/dal/materials", () => ({
  listMaterials: async () => [
    { id: "m1", filename: "a.pdf", collectionId: null },
    { id: "m2", filename: "b.pdf", collectionId: null },
    { id: "m3", filename: "c.pdf", collectionId: null },
  ],
}));

vi.mock("@/lib/dal/collections", () => ({
  listCollections: async () => [],
}));

// The invocation order in the graph is: orchestrator → N parallel
// workers → synthesizer. We track call count to return the right
// mock response per invocation (orchestrator first, then any
// worker, then synthesizer).
vi.mock("@/lib/ai/models", () => ({
  createModel: () => ({
    withStructuredOutput: () => ({
      invoke: async (
        _messages: unknown,
        _opts?: unknown,
      ): Promise<unknown> => {
        invokeCallCount++;
        // First call = orchestrator
        if (invokeCallCount === 1) return orchestratorOutput;
        // Calls 2..N+1 = workers (N = number of topics).
        // We can't know which worker is calling without inspecting
        // the messages — but for the test all workers return their
        // structurally-similar TopicPlan; we cycle through the map.
        if (invokeCallCount <= 1 + orchestratorOutput.topics.length) {
          const idx = invokeCallCount - 2;
          const topic = orchestratorOutput.topics[idx];
          return workerOutputs[topic];
        }
        // Last call = synthesizer
        return synthesizerOutput;
      },
    }),
  }),
}));

beforeEach(() => {
  invokeCallCount = 0;
});

describe("planGraph — orchestrator-worker with parallel fan-out", () => {
  it("ends with a LearningPlan containing all 3 topics across 3 weeks", async () => {
    const { planGraph } = await import("@/lib/ai/graphs/plan.graph");
    const out = await planGraph.invoke(
      {
        userId: "u-A",
        goal: "test goal",
        targetDate: "2026-07-01",
        scaffold: null,
        topicPlans: [],
        currentTopic: null,
        plan: null,
        messages: [],
      },
      { configurable: { thread_id: "user-u-A-plan-test" } },
    );
    expect(out.plan).toBeDefined();
    expect(out.plan?.weeks).toHaveLength(3);
    expect(out.plan?.pendingApproval).toBe(true);
    // The aggregating reducer collected all three workers' outputs.
    expect(out.topicPlans).toHaveLength(3);
    expect(out.topicPlans.map((tp) => tp.topic).sort()).toEqual([
      "topic-A",
      "topic-B",
      "topic-C",
    ]);
  });

  it("calls the model 5 times total (1 orchestrator + 3 workers + 1 synthesizer)", async () => {
    const { planGraph } = await import("@/lib/ai/graphs/plan.graph");
    await planGraph.invoke(
      {
        userId: "u-A",
        goal: "test goal",
        targetDate: "2026-07-01",
        scaffold: null,
        topicPlans: [],
        currentTopic: null,
        plan: null,
        messages: [],
      },
      { configurable: { thread_id: "user-u-A-plan-test-2" } },
    );
    expect(invokeCallCount).toBe(5);
  });
});
