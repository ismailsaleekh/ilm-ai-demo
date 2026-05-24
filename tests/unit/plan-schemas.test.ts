// tests/unit/plan-schemas.test.ts
//
// Static tests for the PlanScaffold / TopicPlan / LearningPlan
// schemas.

import { describe, it, expect } from "vitest";
import {
  PlanScaffold,
  TopicPlan,
  LearningPlan,
} from "@/lib/ai/schemas/plan.schemas";

describe("PlanScaffold", () => {
  const valid = {
    topics: ["intro", "deeper", "review"],
    weeks: 4,
    targetDate: "2026-07-01",
  };

  it("accepts 1–8 topics", () => {
    expect(() => PlanScaffold.parse(valid)).not.toThrow();
    expect(() => PlanScaffold.parse({ ...valid, topics: ["only-one"] })).not.toThrow();
    expect(() =>
      PlanScaffold.parse({ ...valid, topics: Array(8).fill("t").map((t, i) => `${t}-${i}`) }),
    ).not.toThrow();
  });

  it("rejects 0 topics", () => {
    expect(() => PlanScaffold.parse({ ...valid, topics: [] })).toThrow();
  });

  it("rejects 9+ topics", () => {
    expect(() =>
      PlanScaffold.parse({
        ...valid,
        topics: Array(9).fill("t").map((t, i) => `${t}-${i}`),
      }),
    ).toThrow();
  });

  it("rejects weeks > 12", () => {
    expect(() => PlanScaffold.parse({ ...valid, weeks: 13 })).toThrow();
  });
});

describe("TopicPlan", () => {
  it("requires a non-empty weekBreakdown", () => {
    expect(() =>
      TopicPlan.parse({
        topic: "topic",
        weekBreakdown: [],
      }),
    ).toThrow();
  });

  it("rejects estimatedHours > 40", () => {
    expect(() =>
      TopicPlan.parse({
        topic: "topic",
        weekBreakdown: [
          { week: 1, focus: "x".repeat(10), materialIds: ["m"], estimatedHours: 50 },
        ],
      }),
    ).toThrow();
  });
});

describe("LearningPlan", () => {
  it("requires pendingApproval to be a boolean", () => {
    expect(() =>
      LearningPlan.parse({
        weeks: [
          {
            week: 1,
            topicBlocks: [
              { topic: "t", focus: "f", materialIds: ["m"], estimatedHours: 1 },
            ],
          },
        ],
        generatedAt: "2026-05-23T00:00:00Z",
        pendingApproval: "yes" as unknown as boolean,
      }),
    ).toThrow();
  });
});
