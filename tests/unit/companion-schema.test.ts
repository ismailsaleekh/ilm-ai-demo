// tests/unit/companion-schema.test.ts
//
// Static tests for the CompanionAnswer Zod schema. Validates the
// node-boundary contract every downstream consumer relies on.

import { describe, it, expect } from "vitest";
import { CompanionAnswer } from "@/lib/ai/schemas/companion.schemas";

describe("CompanionAnswer", () => {
  it("accepts a grounded answer with a non-null citation", () => {
    const parsed = CompanionAnswer.parse({
      text: "Mitochondria generate ATP via oxidative phosphorylation. " +
        "What's one input to that process?",
      citation: { materialId: "m-1", locator: "section 4.2" },
      askedFollowup: true,
    });
    expect(parsed.citation).not.toBeNull();
    expect(parsed.askedFollowup).toBe(true);
  });

  it("accepts a gate response with citation: null", () => {
    const parsed = CompanionAnswer.parse({
      text: "Pick a material from your library and ask again.",
      citation: null,
      askedFollowup: false,
    });
    expect(parsed.citation).toBeNull();
  });

  it("rejects an empty `text`", () => {
    expect(() =>
      CompanionAnswer.parse({
        text: "",
        citation: null,
        askedFollowup: false,
      }),
    ).toThrow();
  });

  it("rejects a malformed citation", () => {
    expect(() =>
      CompanionAnswer.parse({
        text: "x",
        citation: { materialId: "", locator: "section 1" },
        askedFollowup: false,
      }),
    ).toThrow();
  });

  it("rejects non-boolean askedFollowup", () => {
    expect(() =>
      CompanionAnswer.parse({
        text: "x",
        citation: null,
        askedFollowup: "yes" as unknown as boolean,
      }),
    ).toThrow();
  });
});
