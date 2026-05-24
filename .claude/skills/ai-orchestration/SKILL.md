---
name: ai-orchestration
description: Project conventions for LangChain v1 + LangGraph 1.3.x
  multi-agent orchestration in Ilm AI — the StateGraph + Zod
  boundaries + PostgresSaver + per-node model picking + HITL pattern
  we ship every AI feature through. Auto-load when implementing or
  modifying any file under lib/ai/, app/api/ai/, or any code that
  imports from @/lib/ai.
user-invocable: false
paths: lib/ai/**, app/api/ai/**, app/(app)/{chat,quiz,plan,gaps,assistant}/**
---

## AI orchestration conventions for Ilm AI

These are the rules every AI feature in this codebase follows. They
implement the canonical spec at `openspec/specs/ai-orchestration/spec.md`.

### The shape of every AI feature

1. **A single typed `StateGraph` per capability** in
   `lib/ai/graphs/<capability>.graph.ts`. Use `Annotation.Root({ ... })`
   for state. Compile with `getCheckpointer()` from
   `@/lib/ai/checkpointer`.

2. **Zod schemas for every node boundary** in
   `lib/ai/schemas/<capability>.schemas.ts`. Every field has
   `.describe()`. Schemas are the contract between nodes — the
   downstream node assumes the upstream node emitted a value that
   passed the schema.

3. **Cacheable system prompts** in
   `lib/ai/prompts/<capability>-<role>.prompt.ts`. Long static
   prefix wrapped via `cacheable()` from
   `@/lib/ai/prompts/shared.prompt`. Combine with
   `ILM_AI_BASE_PREAMBLE` for the shared safety + style block.

4. **Per-node model picking via `createModel(tier)`** from
   `@/lib/ai/models`. Never construct `new ChatAnthropic({ model:
   "..." })` directly outside `lib/ai/models.ts`. Tiers:
   - `"routing"` (Haiku 4.5) — classifiers, formatters, summarizers
   - `"generation"` (Sonnet 4.6) — default for non-trivial generation
   - `"reasoning"` (Opus 4.7) — hard reasoning, orchestrator/synthesizer

5. **Tool factories take `userId` as a closure argument**. Never let
   the model emit `userId` in tool-call args. Tools that read user
   data MUST go through the DAL with the userId bound at the graph-
   invocation boundary, not at the tool boundary.

6. **`thread_id` discipline.** Every graph invocation passes
   `configurable.thread_id` of the form
   `user-${userId}-${featureName}[-${runId}]`. Cross-user thread
   sharing is forbidden.

7. **Streaming Route Handlers.** API routes that stream a graph use
   `runtime = "nodejs"` and return a `ReadableStream` formatted as
   Server-Sent Events. Stream modes used: `messages` for token-level
   streaming to the UI, `updates` for state-diff progress, and
   `custom` for app-level events.

8. **HITL via `interrupt()`.** Consequential actions (plan generation,
   gap-report persistence) MUST use `interrupt()` inside a dedicated
   `awaitApproval` node, with state persisted by the checkpointer
   between user steps. Resume via `Command({ resume: decision })`.

9. **Demo mode is first-class.** Every API route handler MUST guard
   with `requireAIEnabled()` and translate the `AIDisabledError` to
   a 200 response containing `demoModeResponse(...)` rather than a
   5xx error. The UI MUST detect the `demoMode: true` flag and
   render an honest "AI demo mode" banner.

### The four canonical patterns

See `references/pattern-catalog.md` for the four production patterns
(sequential pipeline, router, parallel fan-out, orchestrator-worker)
with example graph code for each.

### Per-node model picking heuristic

See `references/model-picking.md` for the decision rules and cost
ladder when picking a tier per node.

### Anti-pattern (REJECTED at code review)

> "Spawn N agents and let them converse." Free-form multi-agent
> chat — AutoGen `GroupChatManager`-style, unconstrained CrewAI
> configs, anything where orchestration is implicit in prompts not
> explicit in code.

Cognition's two principles (June 2025):
1. Share context, and share full agent traces, not just individual
   messages.
2. Actions carry implicit decisions, and conflicting decisions carry
   bad results.

If you find yourself wanting to write "let the agents figure it out,"
stop. Use a supervisor pattern (one orchestrator decides) or a
sequential pipeline (one fixed order). The graph IS the architecture.

### Verification

Every AI feature MUST be verified through all four layers
(mirror of Session 1's verification ladder):

| Layer | What it earns |
|---|---|
| **Schema enforcement** (Zod + strict tool use) | grammar-constrained valid output |
| **Tracing** (LangSmith) | every run replayable, multi-agent runs as a tree |
| **Evals** (50-sample rubric) | regression tests for agent quality |
| **HITL gates** (`interrupt()`) | consequential actions require explicit approval |

And every AI change goes through the same Session-1 verification
layers: mechanical (unit tests), agentic (sub-agent reviewers —
`graph-shape-reviewer`, `schema-boundary-reviewer`, plus per-feature
reviewers), behavioral (Playwright E2E), human-gate (CODEOWNERS on
`lib/ai/**`).
