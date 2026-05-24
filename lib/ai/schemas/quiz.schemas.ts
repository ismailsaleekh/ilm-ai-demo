// Zod schemas for the quiz feature (ai-c2).
//
// Three schemas — one per node boundary:
//   - QuizQuestion : generator → grader/UI/db
//   - GradeResult  : grader → explainer/db
//   - Explanation  : explainer → UI/db

import { z } from "zod";
import { Citation } from "./shared.schemas";

/** A multiple-choice question generated from a material. */
export const QuizQuestion = z.object({
  question: z
    .string()
    .min(10)
    .describe(
      "The question stem — plain language, one concept, neither too easy " +
        "nor a trick. Avoid 'all of the above'.",
    ),
  choices: z
    .array(z.string().min(1))
    .length(4)
    .describe(
      "Exactly 4 plausible answer choices. Each is distinct; distractors " +
        "are wrong but plausibly tempting to a learner who hasn't read " +
        "the material carefully.",
    ),
  correctIndex: z
    .number()
    .int()
    .min(0)
    .max(3)
    .describe(
      "The 0-indexed position of the correct choice in `choices`.",
    ),
  concept: z
    .string()
    .min(2)
    .describe(
      "The single concept this question tests, in 1–8 words. Used by " +
        "downstream gap-detection to categorise mistakes.",
    ),
  citation: Citation.describe(
    "The material section the question is based on.",
  ),
});
export type QuizQuestion = z.infer<typeof QuizQuestion>;

/** The deterministic grade result. */
export const GradeResult = z.object({
  questionId: z
    .string()
    .min(1)
    .describe("The id of the quiz_sessions row this grade is for."),
  studentAnswerIndex: z
    .number()
    .int()
    .min(0)
    .max(3)
    .describe("The 0-indexed choice the learner picked."),
  isCorrect: z
    .boolean()
    .describe("True iff `studentAnswerIndex === question.correctIndex`."),
  partialCredit: z
    .number()
    .min(0)
    .max(1)
    .describe(
      "Always 0 or 1 for multiple-choice. Reserved for future open-ended " +
        "questions where graders may assign 0.0–1.0.",
    ),
});
export type GradeResult = z.infer<typeof GradeResult>;

/** The post-grade explanation. */
export const Explanation = z.object({
  whyCorrect: z
    .string()
    .min(10)
    .describe(
      "1–3 sentences: why the correct choice is right, grounded in the " +
        "material content.",
    ),
  whyOthersWrong: z
    .array(z.string().min(5))
    .length(3)
    .describe(
      "Exactly 3 entries, one per distractor (in choice-order, skipping " +
        "the correct choice). Each is 1–2 sentences and explains why " +
        "that choice was tempting but wrong.",
    ),
  reviewSuggestion: z
    .string()
    .min(5)
    .describe(
      "A specific section of the material the learner should re-read to " +
        "reinforce the concept. Refer to it by the same locator the " +
        "QuizQuestion's citation uses.",
    ),
});
export type Explanation = z.infer<typeof Explanation>;
