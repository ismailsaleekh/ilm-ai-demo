// Zod schemas for the knowledge-gap-detection feature (ai-c5).

import { z } from "zod";

/**
 * A single concept the learner consistently struggles with.
 */
export const ConceptStruggle = z.object({
  concept: z
    .string()
    .min(2)
    .describe(
      "The concept the learner is struggling with — copied from a " +
        "QuizQuestion.concept label so it matches across features.",
    ),
  attempts: z
    .number()
    .int()
    .min(1)
    .describe(
      "How many times the learner has attempted questions tagged with " +
        "this concept in the analysis window.",
    ),
  correctRate: z
    .number()
    .min(0)
    .max(1)
    .describe(
      "Fraction correct (0.0–1.0) on questions tagged with this concept.",
    ),
  evidenceQuestionIds: z
    .array(z.string())
    .min(1)
    .describe(
      "Ids of quiz_sessions that contributed to this struggle — used " +
        "as evidence the user can drill into.",
    ),
  insight: z
    .string()
    .min(20)
    .describe(
      "1–3 sentences describing the SPECIFIC misconception the learner " +
        "has (not generic 'study more'). Grounded in their actual wrong " +
        "answers from the evidence questions.",
    ),
  reviewSuggestion: z
    .string()
    .min(10)
    .describe(
      "A specific section of one or more of their materials to re-read.",
    ),
});
export type ConceptStruggle = z.infer<typeof ConceptStruggle>;

/**
 * The synthesized gap report.
 */
export const GapReport = z.object({
  windowStart: z.string().describe("ISO date — the start of the analysis window."),
  windowEnd: z.string().describe("ISO date — the end of the analysis window."),
  totalQuizzes: z.number().int().min(0),
  overallCorrectRate: z.number().min(0).max(1),
  struggles: z
    .array(ConceptStruggle)
    .min(0)
    .max(8)
    .describe(
      "The 0–8 concepts the learner is most struggling with, in priority " +
        "order. Empty array is valid (the learner is doing well across " +
        "the board).",
    ),
  encouragement: z
    .string()
    .min(10)
    .describe(
      "A short (1–2 sentence) encouraging note that highlights " +
        "something the learner is doing WELL, to balance the gaps " +
        "framing. Grounded in their actual quiz history.",
    ),
});
export type GapReport = z.infer<typeof GapReport>;
