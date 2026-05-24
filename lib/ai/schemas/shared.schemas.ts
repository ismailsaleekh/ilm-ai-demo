// Shared Zod schemas used across multiple AI features.
//
// Per the canonical ai-orchestration spec, every node boundary
// (every output that another node consumes) is a Zod schema.
// Common shapes — citations, material references, languages — live
// here so we don't duplicate them per feature.

import { z } from "zod";

/** Languages the Ilm AI brief commits to (Uzbek, Russian, English). */
export const Language = z
  .enum(["en", "ru", "uz"])
  .describe("ISO language code: 'en' (English), 'ru' (Russian), 'uz' (Uzbek).");
export type Language = z.infer<typeof Language>;

/**
 * A citation — every grounded response carries one.
 * The shape is intentionally narrow: a material id and a free-text
 * locator (page, section, paragraph). The locator is informational
 * for the user; we do not parse it.
 */
export const Citation = z.object({
  materialId: z
    .string()
    .min(1)
    .describe("The id of the material the answer is grounded in."),
  locator: z
    .string()
    .min(1)
    .describe(
      "A human-readable locator: 'page 4', 'section 2.1', " +
        "'paragraph starting with...' — what the learner can look up.",
    ),
});
export type Citation = z.infer<typeof Citation>;

/**
 * A reference to a material (id + filename), used in agent outputs
 * that suggest materials to read.
 */
export const MaterialReference = z.object({
  materialId: z.string().min(1),
  filename: z.string().min(1),
});
export type MaterialReference = z.infer<typeof MaterialReference>;
