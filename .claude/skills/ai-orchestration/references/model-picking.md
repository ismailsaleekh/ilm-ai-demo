# Per-node model picking — the heuristic

Every node that invokes an LLM picks its model via
`createModel(tier)` from `@/lib/ai/models`. The three tiers map to
exact pinned Anthropic models (May 2026 GA, verified 2026-05-24):

| Tier | Anthropic model | Input $/MTok | Output $/MTok |
|---|---|---|---|
| `"routing"` | `claude-haiku-4-5` | $1 | $5 |
| `"generation"` | `claude-sonnet-4-6` | $3 | $15 |
| `"reasoning"` | `claude-opus-4-7` | $5 | $25 |

## When to pick which tier

### `"routing"` — Haiku 4.5

- Intent classification (router pattern)
- Free-text → enum conversion
- Short summarization (collapse long context to a few sentences)
- Output formatting (JSON normalization, label assignment)
- Yes/no decisions
- Tone / safety classification

Anything where you'd describe the task as "a few tokens of
classification" or "deterministic transformation that the model
just needs to follow a rule on." Haiku is fast (<1s typical) and
cheap (5× cheaper than Sonnet).

### `"generation"` — Sonnet 4.6

- Default for non-trivial generation
- Tool-using single agents (companion chat, quiz generator, quiz
  explainer)
- Translation
- Tutoring, explanation, writing
- Anything that requires *understanding* and *generating* but does
  not require deep multi-step reasoning

Most Ilm AI nodes use this tier. Sonnet is the workhorse.

### `"reasoning"` — Opus 4.7

- Orchestrator nodes that decide *what to do next* in a complex
  multi-step plan (plan-generator orchestrator, gap-detection
  orchestrator)
- Synthesizer nodes that merge contradictory worker outputs into a
  coherent whole
- Hard multi-step problem solving
- Long-horizon reasoning where the model genuinely benefits from
  more thinking capacity

Opus is 5× more expensive than Haiku. Every `'reasoning'` call is
reviewable: the `budget-guard.js` hook (ai-c5) inspects diffs for
new `createModel('reasoning')` call sites and requires a
`// budget-guard: <max-tokens>` comment that justifies the call.

## The cost-vs-quality dial

For every node, ask three questions in order:

1. **Can Haiku do it?** Try first. Most classifiers and formatters
   can.
2. **Does the answer differ measurably between Sonnet and Opus
   when I run a few examples?** If not, use Sonnet.
3. **Is the task genuinely hard reasoning that benefits from the
   model's extra capacity?** If yes, use Opus.

Default to Sonnet when uncertain. Don't reach for Opus without
evidence that the task needs it.

## Prompt caching layered on top

Every tier supports Anthropic prompt caching. System prompts and
tool definitions are cached via `cache_control: { type: "ephemeral" }`
content blocks (or via the `anthropicPromptCachingMiddleware`).

Cache hit reduces input cost by 90% (5m TTL) or 95% (1h TTL when
amortized across hits). On Sonnet 4.6:
- Base input: $3 / MTok
- Cache write (5m): $3.75 / MTok
- Cache read: $0.30 / MTok

With 80% cache hit rate on a fixed system prompt, effective input
cost drops to roughly $0.84 / MTok — a 3.5× reduction. This is the
difference between "AI features are too expensive" and "AI features
are a fixed cost we can budget for."

Use `cacheable()` from `lib/ai/prompts/shared.prompt.ts` on every
system prompt's static prefix.

## Fallback under rate limits

If you observe `429` (rate limit) or `529` (overloaded) errors,
the canonical fallback pattern is:

```typescript
try {
  return await createModel("reasoning").invoke(input);
} catch (e: any) {
  if (e?.status === 429 || e?.status === 529) {
    // graceful degradation: drop to Sonnet for this call
    return await createModel("generation").invoke(input);
  }
  throw e;
}
```

The LangChain `modelFallbackMiddleware` does this automatically;
prefer it when wiring through `createAgent`.

## Streaming for the UI

All three tiers stream identically. Set `streaming: true` on
`createModel(tier, { streaming: true })` when the route handler
forwards tokens to the UI; leave it off when you just need a
structured-output result.
