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
import { ChatOpenAI } from "@langchain/openai";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AI_ENABLED, AI_PROVIDER, requireAIEnabled } from "./config";

/** The three role tiers a node can ask for. */
export type ModelTier = "routing" | "generation" | "reasoning";

/** The exact Anthropic API model id per tier (pinned, May 2026 GA). */
export const MODEL_IDS: Record<ModelTier, string> = {
  routing: "claude-haiku-4-5",
  generation: "claude-sonnet-4-6",
  reasoning: "claude-opus-4-7",
};

// When backed by OpenRouter, every tier maps to ONE model (a session
// accommodation — the user runs the demo on DeepSeek V4 Pro for all
// tasks rather than the canonical per-tier Haiku/Sonnet/Opus). The
// tier NAMES still flow through the graphs unchanged; only the
// underlying model differs. Pricing (OpenRouter, verified 2026-05-25):
// $0.435 in / $0.87 out per MTok.
const OPENROUTER_MODEL = "deepseek/deepseek-v4-pro";
const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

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
): BaseChatModel {
  requireAIEnabled();

  // OpenRouter (OpenAI-compatible gateway). All tiers → one model.
  if (AI_PROVIDER === "openrouter") {
    return new ChatOpenAI({
      model: OPENROUTER_MODEL,
      apiKey: process.env.OPENROUTER_API_KEY,
      temperature: opts.temperature ?? 0,
      maxTokens: opts.maxTokens,
      streaming: opts.streaming ?? false,
      // DeepSeek V4 Pro occasionally emits tool calls as text; extra
      // retries smooth over the documented intermittent bug.
      maxRetries: 3,
      configuration: {
        baseURL: OPENROUTER_BASE_URL,
        defaultHeaders: {
          // OpenRouter attribution headers (optional, for their
          // dashboard rankings). Harmless if omitted.
          "HTTP-Referer": process.env.APP_URL ?? "http://localhost:3000",
          "X-Title": "Ilm AI — Session Demo",
        },
      },
    });
  }

  // Canonical: direct Anthropic, per-tier Haiku/Sonnet/Opus.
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
 * Lookup helper for the model id of a given tier. Returns the actual
 * model in use for the configured provider — useful for logging /
 * tracing metadata.
 */
export function modelIdFor(tier: ModelTier): string {
  return AI_PROVIDER === "openrouter" ? OPENROUTER_MODEL : MODEL_IDS[tier];
}

/** Re-export the AI-enabled flag for convenience. */
export { AI_ENABLED };
