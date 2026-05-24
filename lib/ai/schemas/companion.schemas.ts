// Zod schemas for the learning companion (ai-c1).
//
// `CompanionAnswer` is the node-boundary contract — Sonnet 4.6 produces
// it via `withStructuredOutput()` (strict tool use, grammar-constrained)
// and the route handler streams it to the UI.

import { z } from "zod";
import { Citation } from "./shared.schemas";

/**
 * The companion's structured answer to a learner's question.
 *
 * Three fields. Two are non-nullable (`text`, `askedFollowup`); the
 * citation is nullable only when no material was loaded (the
 * "please pick a material" gate response).
 */
export const CompanionAnswer = z.object({
  text: z
    .string()
    .min(1)
    .describe(
      "The companion's reply to the learner, written in a warm Socratic " +
        "style. Aim for 1–6 sentences. End with a follow-up question " +
        "when natural (don't force one). Cite the material when relevant " +
        "(see the citation field).",
    ),
  citation: Citation.nullable().describe(
    "The material section the answer is grounded in. MUST be non-null " +
      "when answering a question about a loaded material. Set to null " +
      "ONLY when no material is loaded (the gate response). Never " +
      "fabricate a citation: if you can't ground the answer in the " +
      "material, say so in `text` and leave citation null.",
  ),
  askedFollowup: z
    .boolean()
    .describe(
      "True iff `text` ends with a follow-up question for the learner. " +
        "Used by the UI to render a hint that another exchange is " +
        "invited.",
    ),
});

export type CompanionAnswer = z.infer<typeof CompanionAnswer>;
