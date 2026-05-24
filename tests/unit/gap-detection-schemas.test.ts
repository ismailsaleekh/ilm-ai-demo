// tests/unit/gap-detection-schemas.test.ts

import { describe, it, expect } from "vitest";
import {
  ConceptStruggle,
  GapReport,
} from "@/lib/ai/schemas/gap-detection.schemas";

describe("ConceptStruggle", () => {
  const valid = {
    concept: "ATP production",
    attempts: 5,
    correctRate: 0.4,
    evidenceQuestionIds: ["q-1", "q-2"],
    insight: "The learner consistently picks the nucleus instead of mitochondria.",
    reviewSuggestion: "Section 4.2",
  };

  it("accepts a valid struggle", () => {
    expect(() => ConceptStruggle.parse(valid)).not.toThrow();
  });

  it("rejects correctRate > 1", () => {
    expect(() =>
      ConceptStruggle.parse({ ...valid, correctRate: 1.5 }),
    ).toThrow();
  });

  it("requires evidenceQuestionIds to be non-empty", () => {
    expect(() =>
      ConceptStruggle.parse({ ...valid, evidenceQuestionIds: [] }),
    ).toThrow();
  });
});

describe("GapReport", () => {
  const valid = {
    windowStart: "2026-05-01",
    windowEnd: "2026-05-24",
    totalQuizzes: 10,
    overallCorrectRate: 0.7,
    struggles: [],
    encouragement: "You're doing well across the board.",
  };

  it("accepts a valid empty-struggles report", () => {
    expect(() => GapReport.parse(valid)).not.toThrow();
  });

  it("rejects > 8 struggles", () => {
    const tooMany = Array(9).fill({
      concept: "x",
      attempts: 2,
      correctRate: 0.5,
      evidenceQuestionIds: ["q"],
      insight: "x".repeat(20),
      reviewSuggestion: "section",
    });
    expect(() =>
      GapReport.parse({ ...valid, struggles: tooMany }),
    ).toThrow();
  });
});
