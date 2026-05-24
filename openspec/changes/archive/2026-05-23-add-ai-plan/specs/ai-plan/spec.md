# Capability: ai-plan — delta for `add-ai-plan`

## ADDED Requirements

### Requirement: Orchestrator decides topics at runtime

Orchestrator picks 1–8 topics based on the user's library. Worker
count is NOT a constant.

### Requirement: Workers run in parallel via `Send`

The orchestrator's outgoing edge uses `Send` per topic. The
`topicPlans` state field has an aggregating reducer.

### Requirement: Synthesizer reconciles without fabricating

Must not add weeks or topics that the workers did not produce.

### Requirement: Per-node model picking

orchestrator → Opus · topicWorker → Sonnet · synthesizer → Opus.

### Requirement: Pending approval state

`pendingApproval: true` on the generated plan; user explicitly
approves.

### Requirement: Per-user plan isolation

`learning_plans` scoped by `user_id`.

### Requirement: Demo-mode graceful degradation

Canned demo response under placeholder API key.
