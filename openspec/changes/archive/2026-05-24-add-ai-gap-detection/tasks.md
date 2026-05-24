# Tasks: add-ai-gap-detection

- [x] 1.1 Schemas — ConceptStruggle, GapReport
- [x] 1.2 Prompts — orchestrator, worker, synthesizer
- [x] 2.1 Migration 0008 — `concept_struggles`
- [x] 2.2 Schema + DAL `lib/dal/gap.ts`
- [x] 3.1 `lib/ai/tools/analysis.tools.ts` — readQuizHistory tool
- [x] 3.2 `lib/ai/graphs/gap-detection.graph.ts` — orchestrator/workers/synthesizer + interrupt()
- [x] 4.1 Route `/api/ai/gaps` — generate + resume actions
- [x] 5.1 UI `app/(app)/gaps/` — Approve/Discard buttons
- [x] 5.2 Nav: add "Gaps" link
- [x] 6.1 Sub-agents: hitl-gate-reviewer, telegram-graph-reviewer
- [x] 6.2 PreToolUse hook `.claude/hooks/budget-guard.js`
- [x] 6.3 Wire hook into `.claude/settings.json`
- [x] 7.1 Telegram: `/quiz` + `/gaps` commands
- [x] 7.2 Weekly cron `lib/jobs/gap-report-weekly.ts`
- [x] 8.1 Unit + e2e tests
- [x] 9.1 Archive change + canonical spec
- [x] 9.2 Create pre-staged backup branch `ai-c-live-quiz-result`
