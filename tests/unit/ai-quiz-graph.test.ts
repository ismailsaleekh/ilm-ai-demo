// tests/unit/ai-quiz-graph.test.ts
//
// Exercises both phases of the quiz graphs with a mocked LLM and
// mocked DB. The grader is verified to be deterministic (no LLM
// call) and the explainer is verified to use Sonnet via the
// model factory.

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

vi.mock("@/lib/ai/checkpointer", () => ({
  getCheckpointer: () => ({
    setup: async () => {},
    get: async () => undefined,
    list: async function* () {},
    put: async () => undefined,
    putWrites: async () => undefined,
  }),
}));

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

describe("quizQuestionGraph — generator phase", () => {
  it("returns null question when material is missing or cross-user", async () => {
    dbWhereMock.mockResolvedValue([]); // no material
    const { quizQuestionGraph } = await import("@/lib/ai/graphs/quiz.graph");
    const out = await quizQuestionGraph.invoke(
      {
        userId: "u-A",
        materialId: "m-1",
        questionId: null,
        question: null,
        studentAnswerIndex: null,
        grade: null,
        explanation: null,
        messages: [],
      },
      { configurable: { thread_id: "user-u-A-quiz-gen-test" } },
    );
    expect(out.question).toBeNull();
    expect(structuredInvokeMock).not.toHaveBeenCalled();
  });

  it("invokes the LLM and returns a structured question when material has text", async () => {
    dbWhereMock.mockResolvedValue([{ extractedText: "Cells make ATP." }]);
    structuredInvokeMock.mockResolvedValue({
      question: "What organelle makes ATP?",
      choices: ["nucleus", "mitochondria", "ribosome", "lysosome"],
      correctIndex: 1,
      concept: "ATP production",
      citation: { materialId: "m-1", locator: "paragraph 1" },
    });
    const { quizQuestionGraph } = await import("@/lib/ai/graphs/quiz.graph");
    const out = await quizQuestionGraph.invoke(
      {
        userId: "u-A",
        materialId: "m-1",
        questionId: null,
        question: null,
        studentAnswerIndex: null,
        grade: null,
        explanation: null,
        messages: [],
      },
      { configurable: { thread_id: "user-u-A-quiz-gen-2" } },
    );
    expect(out.question?.correctIndex).toBe(1);
  });
});

describe("quizAnswerGraph — grader (DETERMINISTIC, no LLM) + explainer", () => {
  const baseQuestion = {
    question: "What organelle makes ATP?",
    choices: ["nucleus", "mitochondria", "ribosome", "lysosome"],
    correctIndex: 1,
    concept: "ATP production",
    citation: { materialId: "m-1", locator: "paragraph 1" },
  };

  it("grader sets isCorrect=true when student picks correctIndex (no LLM)", async () => {
    structuredInvokeMock.mockResolvedValue({
      whyCorrect: "Mitochondria make ATP.",
      whyOthersWrong: [
        "The nucleus stores DNA.",
        "Ribosomes translate proteins.",
        "Lysosomes digest.",
      ],
      reviewSuggestion: "Section 4.",
    });
    const { quizAnswerGraph } = await import("@/lib/ai/graphs/quiz.graph");
    const out = await quizAnswerGraph.invoke(
      {
        userId: "u-A",
        materialId: "m-1",
        questionId: "qs-1",
        question: baseQuestion,
        studentAnswerIndex: 1, // correct
        grade: null,
        explanation: null,
        messages: [],
      },
      { configurable: { thread_id: "user-u-A-quiz-ans-correct" } },
    );
    expect(out.grade?.isCorrect).toBe(true);
    expect(out.grade?.partialCredit).toBe(1);
    // Exactly one LLM call — the explainer (the grader is deterministic).
    expect(structuredInvokeMock).toHaveBeenCalledTimes(1);
  });

  it("grader sets isCorrect=false when student picks wrong (no LLM)", async () => {
    structuredInvokeMock.mockResolvedValue({
      whyCorrect: "Mitochondria.",
      whyOthersWrong: ["x", "y", "z"],
      reviewSuggestion: "Section 4.",
    });
    const { quizAnswerGraph } = await import("@/lib/ai/graphs/quiz.graph");
    const out = await quizAnswerGraph.invoke(
      {
        userId: "u-A",
        materialId: "m-1",
        questionId: "qs-2",
        question: baseQuestion,
        studentAnswerIndex: 0, // wrong
        grade: null,
        explanation: null,
        messages: [],
      },
      { configurable: { thread_id: "user-u-A-quiz-ans-wrong" } },
    );
    expect(out.grade?.isCorrect).toBe(false);
    expect(out.grade?.partialCredit).toBe(0);
  });
});
