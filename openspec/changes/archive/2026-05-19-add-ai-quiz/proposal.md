# Proposal: add-ai-quiz

## Intent

Ship a quiz feature: the learner picks a material, gets a fresh
multiple-choice question generated from it, picks an answer, sees a
schema-validated explanation that cites the material section.

**Pattern: SEQUENTIAL MULTI-AGENT PIPELINE.** Two compiled graphs
sharing one `State`:
  - `quizQuestionGraph`: `generator → END` (returns a `QuizQuestion`)
  - `quizAnswerGraph`: `grader → explainer → END` (returns `Explanation`)

The split exists because the user's pick is *between* the two
graphs — and we hold the question's state in Postgres while we wait
for the user. This is exactly the "two-phase graph" pattern from
the demo outline.

## Scope

**In scope:**
- Canonical spec `openspec/specs/ai-quiz/spec.md`.
- `lib/ai/graphs/quiz.graph.ts` — two compiled StateGraphs sharing State.
- `lib/ai/schemas/quiz.schemas.ts` — `QuizQuestion`, `GradeResult`, `Explanation`.
- `lib/ai/prompts/quiz-generator.prompt.ts`,
  `quiz-grader.prompt.ts` (placeholder — grading is deterministic),
  `quiz-explainer.prompt.ts`.
- `app/api/ai/quiz/route.ts` — POST handles both phases via an
  `action` discriminator: `"generate"` or `"answer"`.
- UI: `app/(app)/quiz/page.tsx`, `client.tsx`, `loading.tsx`.
- Nav link "Quiz".
- New tables `quiz_sessions` and `quiz_answers` with migration 0006,
  plus `// human-approved: 2026-05-19` marker.
- DAL: `lib/dal/quiz.ts` for the new tables.
- Sub-agent `.claude/agents/quiz-pedagogy-reviewer.md`.
- Tests: unit (graph + schemas) and Playwright (full round-trip).

**Out of scope:**
- Adaptive difficulty (a sketch is in design.md but it's a future
  change).
- Quiz on multiple materials at once.
- Quiz import / sharing.

## Rollback plan

1. Drop new files in `lib/ai/`, `app/api/ai/quiz/`, `app/(app)/quiz/`.
2. Drop `lib/dal/quiz.ts`.
3. Revert nav and landing.
4. Drop sub-agent.
5. Drop `openspec/specs/ai-quiz/`.
6. Roll back migration 0006:
   `DROP TABLE quiz_answers; DROP TABLE quiz_sessions;`

## Success criteria

- `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm test:e2e --grep "ai-quiz"` all pass.
- Demo mode: `/quiz` page loads, "generate" returns canned demo
  response, UI shows demo banner.
- Live: the generator returns a `QuizQuestion` with exactly 4
  choices, a single correctIndex, and a citation. The grader
  is deterministic (integer comparison, no LLM). The explainer
  returns a 3-element `whyOthersWrong` array.
- `@quiz-pedagogy-reviewer`, `@graph-shape-reviewer`,
  `@schema-boundary-reviewer` all APPROVE.
