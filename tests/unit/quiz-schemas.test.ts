// tests/unit/quiz-schemas.test.ts
//
// Static tests for the three quiz schemas. Verifies the
// contracts every downstream consumer relies on.

import { describe, it, expect } from "vitest";
import {
  QuizQuestion,
  GradeResult,
  Explanation,
} from "@/lib/ai/schemas/quiz.schemas";

describe("QuizQuestion", () => {
  const valid = {
    question: "What is the powerhouse of the cell?",
    choices: ["nucleus", "mitochondria", "ribosome", "lysosome"],
    correctIndex: 1,
    concept: "cellular ATP production",
    citation: { materialId: "m-1", locator: "section 4.2" },
  };

  it("accepts a valid question", () => {
    expect(() => QuizQuestion.parse(valid)).not.toThrow();
  });

  it("rejects 3 choices", () => {
    expect(() =>
      QuizQuestion.parse({ ...valid, choices: valid.choices.slice(0, 3) }),
    ).toThrow();
  });

  it("rejects 5 choices", () => {
    expect(() =>
      QuizQuestion.parse({ ...valid, choices: [...valid.choices, "extra"] }),
    ).toThrow();
  });

  it("rejects correctIndex out of range", () => {
    expect(() => QuizQuestion.parse({ ...valid, correctIndex: 4 })).toThrow();
    expect(() => QuizQuestion.parse({ ...valid, correctIndex: -1 })).toThrow();
  });
});

describe("GradeResult", () => {
  it("rejects studentAnswerIndex out of range", () => {
    expect(() =>
      GradeResult.parse({
        questionId: "q-1",
        studentAnswerIndex: 4,
        isCorrect: false,
        partialCredit: 0,
      }),
    ).toThrow();
  });

  it("rejects partialCredit > 1", () => {
    expect(() =>
      GradeResult.parse({
        questionId: "q-1",
        studentAnswerIndex: 2,
        isCorrect: true,
        partialCredit: 1.5,
      }),
    ).toThrow();
  });
});

describe("Explanation", () => {
  const valid = {
    whyCorrect: "Mitochondria generate ATP via oxidative phosphorylation.",
    whyOthersWrong: [
      "The nucleus stores DNA; it does not produce ATP.",
      "Ribosomes translate mRNA to protein; not energy-producing.",
      "Lysosomes are digestive organelles; not energy-producing.",
    ],
    reviewSuggestion: "Re-read section 4.2 on cellular respiration.",
  };

  it("accepts a valid explanation", () => {
    expect(() => Explanation.parse(valid)).not.toThrow();
  });

  it("rejects 2 whyOthersWrong entries", () => {
    expect(() =>
      Explanation.parse({
        ...valid,
        whyOthersWrong: valid.whyOthersWrong.slice(0, 2),
      }),
    ).toThrow();
  });

  it("rejects 4 whyOthersWrong entries", () => {
    expect(() =>
      Explanation.parse({
        ...valid,
        whyOthersWrong: [...valid.whyOthersWrong, "extra"],
      }),
    ).toThrow();
  });
});
