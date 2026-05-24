# Capability: ai-gap-detection

Knowledge-gap-detection feature. The orchestrator reads the user's
quiz history, decides which concepts they're struggling with most,
spawns a worker per concept (parallel) that analyses the specific
mistakes, and a synthesizer writes the final `GapReport`. The
report is reviewed by the user via a LangGraph `interrupt()` pause
before persistence.

This capability also delivers the cross-cutting Session 2 features:
HITL gates, budget-guard hook, Telegram bot integration with the
graph runtime, and the weekly gap-report cron.

## Requirements

### Requirement: HITL approval before persistence

Generated `GapReport`s MUST NOT be persisted to `concept_struggles`
without user approval. The graph MUST pause at the `awaitApproval`
node via `interrupt()`. The user's approve/discard decision
resumes the graph via `Command({ resume })`.

#### Scenario: User approves a draft report

- GIVEN the graph has called `interrupt({ report, question })`
- WHEN the user clicks Approve and the resume call is made with
  `Command({ resume: "approve" })`
- THEN the `commit` node persists the report's struggles to
  `concept_struggles`, AND no persistence happened before approval

#### Scenario: User discards a draft report

- GIVEN the same setup
- WHEN the user clicks Discard (`Command({ resume: "discard" })`)
- THEN the `commit` node returns without writing, AND
  `concept_struggles` is unchanged

### Requirement: Idempotent before-interrupt code

All graph nodes that run BEFORE the `interrupt()` MUST be
idempotent (no external side effects). On resume the node
containing the `interrupt()` re-runs from its start.

### Requirement: Budget guard for Opus calls

Any new call site of `createModel("reasoning")` (Opus 4.7) MUST
be accompanied by a `// budget-guard: <max-tokens>` comment within
3 lines. The `.claude/hooks/budget-guard.js` PreToolUse hook
rejects edits that add an unbudgeted Opus call.

### Requirement: Telegram bot invokes the same graphs

The bot's `/quiz` and `/gaps` commands MUST invoke the same
LangGraph runtime the web app uses. Specifically:
- `/quiz <materialId>` → `quizQuestionGraph` (then a reply with the
  question; a subsequent `/answer <N>` → `quizAnswerGraph`)
- `/gaps` → `gapDetectionGraph` (full HITL not supported via
  Telegram; the bot returns the draft + a web app link to approve)

### Requirement: Weekly gap-report cron

The `node-cron` scheduler MUST register a weekly job (Sunday
20:00 in the scheduler's timezone) that, for each user with a
linked Telegram chat and ≥ 5 quizzes in the past week, generates
a gap report and posts a summary to their Telegram chat. The
auto-approval path is gated by `GAP_REPORT_CRON_AUTO_APPROVE=true`.

### Requirement: Per-user gap isolation

`concept_struggles` MUST be scoped by `user_id`. Cross-user reads
return null.

### Requirement: Demo-mode graceful degradation

When `AI_ENABLED === false`, `/api/ai/gaps` MUST return a canned
demo response.
