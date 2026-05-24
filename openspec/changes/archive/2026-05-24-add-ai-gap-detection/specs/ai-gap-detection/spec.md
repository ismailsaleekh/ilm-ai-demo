# Capability: ai-gap-detection — delta for `add-ai-gap-detection`

## ADDED Requirements

(Mirrors the canonical spec — this change establishes the capability.)

### Requirement: HITL approval before persistence

GapReports persist only after the user approves via `interrupt()`.

### Requirement: Idempotent before-interrupt code

Code before `interrupt()` re-runs on resume — must be side-effect-free.

### Requirement: Budget guard for Opus calls

`createModel("reasoning")` requires a `// budget-guard:` comment.

### Requirement: Telegram bot invokes the same graphs

`/quiz` and `/gaps` invoke `quizQuestionGraph` / `gapDetectionGraph`.

### Requirement: Weekly gap-report cron

Sunday 20:00 cron; auto-approval gated by env var.

### Requirement: Per-user gap isolation

`concept_struggles` scoped by `user_id`.

### Requirement: Demo-mode graceful degradation

Canned demo under placeholder API key.
