// Zod schemas for the front-door router (ai-c3).

import { z } from "zod";

/**
 * The five intents the router classifies messages into.
 *
 * Strict tool use grammar-constrains the model's output so it MUST
 * be one of these strings. Adding a new value here requires updating
 * the routing function in `router.graph.ts` AND updating the
 * router prompt to describe the new intent.
 */
export const Intent = z
  .enum(["companion", "quiz", "plan", "gap_report", "unclear"])
  .describe(
    "The user's intent: 'companion' for a grounded chat about a " +
      "material; 'quiz' to take a quiz; 'plan' to generate a " +
      "learning plan; 'gap_report' to see knowledge gaps; " +
      "'unclear' if the intent isn't obvious from the message.",
  );
export type Intent = z.infer<typeof Intent>;

/**
 * The router's structured decision per message.
 */
export const RouterDecision = z.object({
  intent: Intent,
  confidence: z
    .number()
    .min(0)
    .max(1)
    .describe(
      "Your self-estimated confidence in this classification. " +
        "0.0 = pure guess; 1.0 = absolutely certain. " +
        "Be honest — under-confidence routes to a clarification " +
        "path which is the right outcome on ambiguous inputs.",
    ),
  clarification: z
    .string()
    .nullable()
    .describe(
      "A single follow-up question to ask the learner when intent " +
        "is unclear OR confidence is below threshold. Set to null " +
        "ONLY when intent is clear and confidence is high.",
    ),
});
export type RouterDecision = z.infer<typeof RouterDecision>;

/** Spec-level confidence threshold; below this we always ask to clarify. */
export const ROUTER_CONFIDENCE_THRESHOLD = 0.65;
