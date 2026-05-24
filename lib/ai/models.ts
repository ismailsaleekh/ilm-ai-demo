// Per-node model factory.
//
// Callers pass a *role tier* — never a vendor model id. Three tiers,
// each mapped to an exact pinned Anthropic model id (May 2026 GA):
//
//   "routing"     → claude-haiku-4-5      $1 / $5  per MTok
//   "generation"  → claude-sonnet-4-6     $3 / $15
//   "reasoning"   → claude-opus-4-7       $5 / $25
//
// Why a tier instead of a model id:
//   - We can swap pricing tiers in ONE PLACE if the cost curve shifts.
//   - We can adopt a new model (Sonnet 4.7 when it ships) without
//     editing every node.
//   - We can enforce model picking through code review (the
//     `budget-guard.js` hook in ai-c5 inspects diffs for
//     `'reasoning'` tier additions).
//
// The model IDs were verified against
// https://platform.claude.com/docs/en/docs/about-claude/models on
// 2026-05-24.

import { ChatAnthropic } from "@langchain/anthropic";
import { AI_ENABLED, requireAIEnabled } from "./config";

/** The three role tiers a node can ask for. */
export type ModelTier = "routing" | "generation" | "reasoning";

/** The exact Anthropic API model id per tier (pinned, May 2026 GA). */
export const MODEL_IDS: Record<ModelTier, string> = {
  routing: "claude-haiku-4-5",
  generation: "claude-sonnet-4-6",
  reasoning: "claude-opus-4-7",
};

/** Per-tier pricing for cost-tracking ($/MTok in, $/MTok out). */
export const MODEL_PRICING: Record<
  ModelTier,
  { inputPerMTok: number; outputPerMTok: number }
> = {
  routing: { inputPerMTok: 1, outputPerMTok: 5 },
  generation: { inputPerMTok: 3, outputPerMTok: 15 },
  reasoning: { inputPerMTok: 5, outputPerMTok: 25 },
};

/**
 * Build a `ChatAnthropic` instance for the requested tier.
 *
 * Throws `AIDisabledError` if `ANTHROPIC_API_KEY` is unset or a
 * placeholder. Route handlers that may run in demo mode MUST guard
 * with `requireAIEnabled()` BEFORE calling this and translate the
 * error to a demo-mode response.
 */
export function createModel(
  tier: ModelTier,
  opts: {
    temperature?: number;
    maxTokens?: number;
    streaming?: boolean;
  } = {},
): ChatAnthropic {
  requireAIEnabled();
  return new ChatAnthropic({
    model: MODEL_IDS[tier],
    temperature: opts.temperature ?? 0,
    maxTokens: opts.maxTokens,
    streaming: opts.streaming ?? false,
    // Anthropic API key is read from process.env.ANTHROPIC_API_KEY
    // by the LangChain Anthropic provider.
    maxRetries: 2,
  });
}

/**
 * Lookup helper for the model id of a given tier. Useful for logging
 * / tracing metadata where you want the exact pinned model name
 * without instantiating the model.
 */
export function modelIdFor(tier: ModelTier): string {
  return MODEL_IDS[tier];
}

/** Re-export the AI-enabled flag for convenience. */
export { AI_ENABLED };
