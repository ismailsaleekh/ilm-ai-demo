# Proposal: add-ai-gap-detection

## Intent

Ship the knowledge-gap-detection feature: an orchestrator-worker
graph that reads the user's quiz history, identifies the concepts
they consistently struggle with, and produces a personalised gap
report. The report is reviewed by the user via a LangGraph
`interrupt()` pause — the user can approve or discard before any
data is persisted to `concept_struggles`.

Plus the production essentials this checkpoint pulls in:
- **HITL gate via `interrupt()`** — the canonical durable-execution
  pattern. State persists across the pause via the PostgresSaver.
- **Budget guard hook** — `.claude/hooks/budget-guard.js` rejects
  any change that adds a new `createModel("reasoning")` call site
  without an accompanying `// budget-guard: <max-tokens>` comment.
- **Telegram integration** — the bot now invokes the AI graphs:
  `/quiz <material id>` → `quizQuestionGraph`, `/gaps` →
  `gapDetectionGraph`. Weekly cron job pushes a gap-report digest.

This is the final checkpoint of Session 2 — every pattern from
Parts 1–4 of the explanation is in code somewhere by the end.

## Scope

**In scope:**
- Canonical spec `openspec/specs/ai-gap-detection/spec.md`.
- `lib/ai/schemas/gap-detection.schemas.ts` — `ConceptStruggle`,
  `GapReport`.
- Prompts: `gap-orchestrator.prompt.ts`, `gap-worker.prompt.ts`,
  `gap-synthesizer.prompt.ts`.
- `lib/ai/graphs/gap-detection.graph.ts` — orchestrator + N
  parallel concept workers + synthesizer + `awaitApproval` node
  (calls `interrupt()`) + `commit` node.
- `lib/ai/tools/analysis.tools.ts` — `readQuizHistory` tool.
- New `concept_struggles` table (migration 0008).
- `lib/dal/gap.ts` for the new table.
- Route `app/api/ai/gaps/route.ts` — generate phase + resume phase
  (HTTP body discriminator on `action`).
- UI `app/(app)/gaps/` with explicit approve/discard buttons.
- Nav: add "Gaps" link.
- `.claude/agents/hitl-gate-reviewer.md`
- `.claude/agents/telegram-graph-reviewer.md`
- `.claude/hooks/budget-guard.js` (PreToolUse) — wired in
  `.claude/settings.json`.
- Telegram bot commands: `/quiz`, `/gaps`.
- Weekly cron job `lib/jobs/gap-report-weekly.ts`.
- Pre-staged backup branch `ai-c-live-quiz-result` for the demo's
  live-segment fallback (created from this branch after merge).

**Out of scope:**
- A "personal learning profile" memory that survives across plans
  (future feature).
- Multi-user shared gap reports.

## Rollback plan

1. Drop the new code files in `lib/ai/`, `lib/telegram/commands/`,
   `lib/jobs/gap-report-weekly.ts`, `app/api/ai/gaps/`,
   `app/(app)/gaps/`.
2. Drop `lib/dal/gap.ts`.
3. Revert `.claude/settings.json` to remove the budget-guard hook.
4. Drop the budget-guard hook file.
5. Drop sub-agents.
6. Drop `openspec/specs/ai-gap-detection/`.
7. Roll back migration 0008 (`DROP TABLE concept_struggles;`).

## Success criteria

- `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm test:e2e --grep "ai-gap"` all pass.
- Demo mode: `/gaps` page renders, "Generate" returns canned demo.
- Live: invoking the gap-detection graph produces a draft report,
  the graph pauses at `awaitApproval`, the UI shows Approve/Discard,
  approving persists to `concept_struggles`, discarding does not.
- `/quiz` and `/gaps` Telegram commands work against the bot.
- The budget-guard hook fires when a non-approved Opus call is
  added to a diff.
- All five reviewers (`hitl-gate-reviewer`, `telegram-graph-reviewer`,
  `orchestrator-worker-reviewer`, `graph-shape-reviewer`,
  `schema-boundary-reviewer`) APPROVE.
