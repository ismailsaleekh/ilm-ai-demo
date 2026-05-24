# Proposal: add-ai-router

## Intent

Ship the front-door router for the assistant — one chat box at
`/assistant` that classifies the learner's message and dispatches
to one of the four AI capabilities (companion, quiz, plan, gap
report). When classifier confidence is below 0.65 the router asks
the learner to clarify instead of guessing.

**Pattern: ROUTER (Anthropic: routing).** A cheap Haiku classifier
node returns a `RouterDecision`; a conditional edge dispatches.

## Scope

**In scope:**
- Canonical spec `openspec/specs/ai-router/spec.md`.
- `lib/ai/graphs/router.graph.ts` — classifier node + conditional
  edges to the four destinations + the clarification path.
- `lib/ai/schemas/router.schemas.ts` — `Intent` enum +
  `RouterDecision`.
- `lib/ai/prompts/router.prompt.ts` — Haiku-targeted classifier
  prompt.
- `app/api/ai/assistant/route.ts` — POST entry. For c3 the router
  classifies and the response surfaces the intent+confidence to the
  UI (no internal dispatch yet — that wiring lights up at c5 when
  all four destinations exist). For companion/quiz, the route
  responds with a redirect hint to the existing feature pages.
- `app/(app)/assistant/page.tsx` + `client.tsx` + `loading.tsx`.
- Nav: add "Assistant" link.
- Sub-agent `.claude/agents/router-classifier-reviewer.md`.
- Unit tests (20 golden inputs cover every intent + the fallback).
- Playwright E2E.

**Out of scope:**
- Internal sub-graph dispatch (delegating into companion / quiz /
  plan / gap-report graphs directly). That lights up in ai-c5 once
  the plan and gap-report features exist.
- Multi-turn conversation memory.

## Rollback plan

1. Drop new files in `lib/ai/`, `app/api/ai/assistant/`,
   `app/(app)/assistant/`.
2. Revert nav.
3. Drop sub-agent.
4. Drop `openspec/specs/ai-router/`.

## Success criteria

- `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm test:e2e --grep "ai-assistant"` all pass.
- 20-input golden test passes — every clear intent classifies
  correctly; ambiguous inputs route to "unclear".
- Demo mode: `/assistant` renders with the demo banner; submit
  returns the canned demo response.
- `@router-classifier-reviewer`, `@graph-shape-reviewer`,
  `@schema-boundary-reviewer` all APPROVE.
