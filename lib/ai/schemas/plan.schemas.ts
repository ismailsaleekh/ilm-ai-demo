// Zod schemas for the learning plan generator (ai-c4).

import { z } from "zod";

/**
 * The orchestrator's scaffold — decided at runtime from the user's
 * goal, target date, and material library. Drives the fan-out.
 */
export const PlanScaffold = z.object({
  topics: z
    .array(z.string().min(3))
    .min(1)
    .max(8)
    .describe(
      "1–8 topics the plan should cover. Each topic is a short " +
        "label (1–8 words) that maps to a coherent slice of the " +
        "user's material library.",
    ),
  weeks: z
    .number()
    .int()
    .min(1)
    .max(12)
    .describe(
      "Total weeks for the plan (capped at 12 to keep planning " +
        "tractable).",
    ),
  targetDate: z
    .string()
    .describe(
      "The user's target date as an ISO string — drives back-planning.",
    ),
});
export type PlanScaffold = z.infer<typeof PlanScaffold>;

/** A per-topic week-by-week breakdown produced by a worker. */
export const TopicPlan = z.object({
  topic: z
    .string()
    .min(3)
    .describe("The topic this plan covers — copied from the scaffold."),
  weekBreakdown: z
    .array(
      z.object({
        week: z.number().int().min(1).max(12),
        focus: z
          .string()
          .min(5)
          .describe(
            "A 1–2 sentence summary of what the learner should " +
              "focus on this week for this topic.",
          ),
        materialIds: z
          .array(z.string())
          .describe(
            "The ids of the materials the learner should read this " +
              "week for this topic. Drawn from the materials provided " +
              "by the orchestrator.",
          ),
        estimatedHours: z
          .number()
          .min(0.5)
          .max(40)
          .describe(
            "Estimated hours the learner should spend on this topic " +
              "this week. 0.5–40 hours.",
          ),
      }),
    )
    .min(1)
    .describe("One entry per week the worker has content for."),
});
export type TopicPlan = z.infer<typeof TopicPlan>;

/** The final merged learning plan, week-by-week. */
export const LearningPlan = z.object({
  weeks: z
    .array(
      z.object({
        week: z.number().int().min(1).max(12),
        topicBlocks: z
          .array(
            z.object({
              topic: z.string(),
              focus: z.string(),
              materialIds: z.array(z.string()),
              estimatedHours: z.number(),
            }),
          )
          .min(1),
      }),
    )
    .min(1)
    .describe(
      "The final week-by-week plan. Each week aggregates topic " +
        "blocks from all workers' contributions to that week.",
    ),
  generatedAt: z
    .string()
    .describe("ISO timestamp the plan was generated."),
  pendingApproval: z
    .boolean()
    .describe(
      "True if this plan has not yet been approved by the user. " +
        "In ai-c4 a generated plan is ALWAYS pendingApproval=true. " +
        "The user approves via the UI which flips this flag.",
    ),
});
export type LearningPlan = z.infer<typeof LearningPlan>;
