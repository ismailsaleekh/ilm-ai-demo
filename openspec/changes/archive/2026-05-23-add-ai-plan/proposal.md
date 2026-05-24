# Proposal: add-ai-plan

## Intent

Ship the Learning Plan Generator: given the user's goal + target
date + uploaded materials, produce a topic-organised, week-by-week
plan that maps specific materials to specific days. The plan is
drafted, surfaced for human approval, and only then persisted.

**Pattern: ORCHESTRATOR-WORKER + PARALLEL FAN-OUT** (Anthropic:
orchestrator-workers + parallelization-sectioning).

  orchestrator (Opus) → N parallel topic workers (Sonnet, via Send) → synthesizer (Opus)

The number of workers is decided AT RUNTIME by the orchestrator
based on the user's materials. This is the canonical
orchestrator-worker pattern from the canonical multi-agent
catalogue.

## Scope

**In scope:**
- Canonical spec `openspec/specs/ai-plan/spec.md`.
- `lib/ai/schemas/plan.schemas.ts` — `PlanScaffold`, `TopicPlan`,
  `LearningPlan`.
- Prompts: `plan-orchestrator.prompt.ts`, `plan-worker.prompt.ts`,
  `plan-synthesizer.prompt.ts`.
- `lib/ai/graphs/plan.graph.ts` — orchestrator + worker (parallel
  via `Send`) + synthesizer; explicit reducer on `topicPlans` array.
- `lib/dal/plan.ts` and the `learning_plans` table (migration 0007).
- Route `app/api/ai/plan/route.ts` — POST, streams the graph.
- UI: `app/(app)/plan/` with parallel-progress display.
- Nav: add "Plan" link.
- Sub-agents:
  - `.claude/agents/orchestrator-worker-reviewer.md`
  - `.claude/agents/plan-quality-reviewer.md`
- Unit + Playwright tests.

**Out of scope:**
- HITL approval gate (the plan is stored as `pending_approval` in
  ai-c4; the approval flow lights up in ai-c5 with `interrupt()`).
- Updating an existing plan as the user makes progress (future
  change).

## Rollback plan

1. Drop new files in `lib/ai/`, `lib/dal/plan.ts`,
   `app/api/ai/plan/`, `app/(app)/plan/`.
2. Revert nav.
3. Drop sub-agents.
4. Drop `openspec/specs/ai-plan/`.
5. Roll back migration 0007 (`DROP TABLE learning_plans;`).

## Success criteria

- `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm test:e2e --grep "ai-plan"` all pass.
- Demo mode: `/plan` page loads with the goal/date form; submit
  returns the canned demo response with banner.
- Live: a request with N collections / topics spawns N parallel
  workers, each producing a TopicPlan; synthesizer merges into a
  LearningPlan and the row is persisted with `pendingApproval: true`.
- `@orchestrator-worker-reviewer`, `@plan-quality-reviewer`,
  `@graph-shape-reviewer`, `@schema-boundary-reviewer` all APPROVE.
