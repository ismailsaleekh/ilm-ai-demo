# Capability: ai-plan

A learning plan generator that produces a week-by-week schedule
mapping specific materials to specific days. The plan is drafted
by an orchestrator that decides which topics matter, refined in
parallel by per-topic workers, and merged by a synthesizer.

Implements the orchestrator-worker pattern from the canonical
ai-orchestration spec, with explicit parallel fan-out via the
LangGraph `Send` API and an aggregating reducer on the
`topicPlans` state field.

## Requirements

### Requirement: Orchestrator decides topics at runtime

The orchestrator MUST decide the number and identity of topics
based on the user's actual collections + materials. The number of
worker spawns is NOT a constant — it ranges from 1 to 8.

### Requirement: Workers run in parallel via `Send`

The orchestrator's outgoing edge MUST use `new Send("topicWorker",
...)` for each topic so workers run in parallel in one super-step,
not sequentially. The `topicPlans` state field MUST declare an
aggregating reducer (`(a, b) => [...a, ...b]`).

#### Scenario: A change removes the reducer

- WHEN someone modifies the `topicPlans` Annotation to drop the
  reducer
- THEN the `graph-shape-reviewer` MUST flag the change AND the
  unit tests for parallel writes MUST fail

### Requirement: Synthesizer reconciles without fabricating

The synthesizer MUST NOT add weeks or topics that the workers did
not produce. The `plan-quality-reviewer` enforces this on every
prompt change.

### Requirement: Per-node model picking

- orchestrator → Opus 4.7 (`createModel("reasoning")`)
- topicWorker → Sonnet 4.6 (`createModel("generation")`)
- synthesizer → Opus 4.7 (`createModel("reasoning")`)

### Requirement: Pending approval state

Generated plans MUST be persisted with `pendingApproval = true`.
The user MUST explicitly approve a plan before it is treated as
the "active" plan. (The interrupt-based HITL flow is added in
ai-c5; for c4 the user clicks an Approve button that flips the
flag.)

### Requirement: Demo-mode graceful degradation

When `AI_ENABLED === false`, `/api/ai/plan` MUST return canned
demo responses.

### Requirement: Per-user plan isolation

`learning_plans` MUST be scoped by `user_id`. Cross-user reads
return null (404-equivalent).
