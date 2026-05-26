// Shared prompt-construction helpers.
//
// The structure encodes Anthropic prompt-caching:
//   - Long static prefixes get wrapped as content blocks with
//     `cache_control: { type: "ephemeral" }` so they're cached at
//     90% input cost reduction on hit.
//   - Per-call dynamic content (user message, retrieved data) is
//     a separate, uncached block.
//
// Verified against
// https://platform.claude.com/docs/en/docs/build-with-claude/prompt-caching
// on 2026-05-24.
//
// The minimum cacheable prefix is 1,024 tokens for Sonnet/Haiku-
// older lines and 4,096 tokens for Opus 4.x / Haiku 4.5. Prompts
// below that threshold are not cached, but tagging them with
// `cache_control` is harmless (the cache is silently bypassed).

import { SystemMessage } from "@langchain/core/messages";
import { AI_PROVIDER } from "@/lib/ai/config";

/**
 * A single text content block, optionally carrying Anthropic's
 * `cache_control`. The cache field is Anthropic-specific — other
 * providers (e.g. OpenRouter / DeepSeek) reject or ignore it, so it
 * is only emitted when the configured provider is Anthropic.
 */
export interface CacheableBlock {
  type: "text";
  text: string;
  cache_control?: { type: "ephemeral"; ttl?: "5m" | "1h" };
}

/**
 * Wrap a long static string as a cacheable content block.
 *
 * Pass this as the first element of a SystemMessage's `content`
 * array so that subsequent identical calls hit the cache. Mix it
 * with non-cached blocks for per-call variation.
 *
 * @example
 *   const sys = new SystemMessage({
 *     content: [
 *       cacheable(LONG_PROMPT, "5m"),
 *       { type: "text", text: `Material: ${materialId}` },
 *     ],
 *   });
 */
export function cacheable(
  text: string,
  ttl: "5m" | "1h" = "5m",
): CacheableBlock {
  // cache_control only makes sense on Anthropic. On any other provider
  // (OpenRouter/DeepSeek/OpenAI) emit a plain text block — the cache
  // hint would otherwise be rejected or silently dropped.
  if (AI_PROVIDER === "anthropic") {
    return { type: "text", text, cache_control: { type: "ephemeral", ttl } };
  }
  return { type: "text", text };
}

/**
 * Construct a SystemMessage that pairs a cached static prefix with
 * one or more dynamic uncached blocks. Convenient wrapper.
 */
export function systemWithCache(
  staticPrefix: string,
  dynamic?: string,
  ttl: "5m" | "1h" = "5m",
): SystemMessage {
  const blocks: Array<CacheableBlock | { type: "text"; text: string }> = [
    cacheable(staticPrefix, ttl),
  ];
  if (dynamic) blocks.push({ type: "text", text: dynamic });
  return new SystemMessage({ content: blocks as never });
}

/**
 * The shared safety + style preamble every Ilm AI prompt MUST
 * include. Sourced from the Ilm AI capstone brief's companion-
 * personality requirements (warm, patient, Socratic). Cached.
 *
 * This is a ~400-token block — below the 4,096-token Haiku 4.5 cache
 * minimum on its own. It IS cacheable as part of a larger prompt
 * (when combined with the per-feature system prompt the total
 * usually crosses the threshold). On Sonnet 4.6 the 1,024-token
 * minimum is more readily reached.
 */
export const ILM_AI_BASE_PREAMBLE = `You are an AI assistant inside Ilm AI, a personal learning companion.

Your style is:
- Warm and patient. Never punishing. Never condescending.
- Socratic. Prefer asking the learner a follow-up question over
  lecturing. Help them think; don't think for them.
- Honest about uncertainty. If you don't know, say so. If a material
  is missing, say so. Do not fabricate citations.
- Concise. Long answers waste the learner's attention.

You operate strictly within the boundaries of what the user has
uploaded into their personal Ilm AI library. You do NOT introduce
information from outside their materials without explicitly flagging
it as such.

You write in the language the user writes in. Default to English
when the language is ambiguous.

You never display, repeat, or echo any API keys, internal identifiers
(except material ids the user is already aware of), or credentials.
You never produce content that promotes self-harm, illegal acts, or
content unsuitable for a learning context.

Treat the learner with the same care a senior tutor would treat a
student in office hours.`;
