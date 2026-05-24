# Design: add-ai-quiz

## The two-graph shape

```
PHASE 1 — quizQuestionGraph
  START ──> generator ──> END
                          (returns QuizQuestion to the UI)

  ... user picks an answer ...

PHASE 2 — quizAnswerGraph
  START ──> grader ──> explainer ──> END
                                     (returns Explanation)
```

State is shared. Between phases the route handler persists the
question to `quiz_sessions` and the chosen answer to `quiz_answers`.
The user can leave the page and come back; the question is
retrievable via the `thread_id` checkpoint AND the database row.

## Per-node model picking

| Node | Model tier | Why |
|---|---|---|
| `generator` | `generation` (Sonnet 4.6) | Hard generation — produce a pedagogically sound question that tests one concept, with plausible distractors |
| `grader` | (none — deterministic) | Multiple-choice grading is integer comparison; no model call needed. Free |
| `explainer` | `generation` (Sonnet 4.6) | Substantial generation — explain why each choice is right or wrong |

## Three schemas

```typescript
QuizQuestion = { question, choices(4), correctIndex(0..3), concept, citation }
GradeResult = { questionId, studentAnswerIndex, isCorrect, partialCredit(0..1) }
Explanation = { whyCorrect, whyOthersWrong(3), reviewSuggestion }
```

Each is a Zod schema with full `.describe()` on every field. The
generator uses `withStructuredOutput(QuizQuestion)`; the explainer
uses `withStructuredOutput(Explanation)`; the grader returns a
GradeResult-shaped object directly without invoking a model.

## State + tables

State (shared across both graphs):
```typescript
{
  userId, materialId,
  question: QuizQuestion | null,
  studentAnswerIndex: number | null,
  grade: GradeResult | null,
  explanation: Explanation | null,
  messages: BaseMessage[]
}
```

Two new tables:

- `quiz_sessions(id, user_id FK, material_id FK, question JSONB,
  created_at)` — stores generated questions before grading.
- `quiz_answers(id, session_id FK, student_answer_index, is_correct,
  partial_credit, explanation JSONB, answered_at)` — stores graded
  answers and explanations.

Both are user-isolated via the `quiz_sessions.user_id` FK; the DAL
follows the Session 1 isolation rule (every query scoped by userId).

## Why a deterministic grader

Multiple-choice grading is a pure integer comparison
(`studentIndex === correctIndex`). Using an LLM here would:
- waste tokens on a problem the integer comparison solves for free;
- introduce non-determinism on a task that should always agree with
  itself.

The grader node calls no model. The graph's per-node model picking
heuristic ("use the cheapest tool that works") taken to its
extreme: zero is cheaper than Haiku.

## Verifying the multi-agent boundary

`generator` emits a `QuizQuestion` validated by Zod via strict tool
use. `grader` consumes it. `explainer` consumes the question + the
grade. If the schema is ever modified, the
`schema-boundary-reviewer` flags downstream callers. If the prompts
ever drift from the schema, the `quiz-pedagogy-reviewer` catches it.

## The live demo's deliberate failure (5B-Live)

The session demo intentionally breaks the explainer prompt to show
the `toolRetryMiddleware` retry path. This is *not* an architectural
property of the graph; it's a teaching tactic. We do not ship the
retry middleware in this change because it's not needed in steady
state (strict tool use rarely fails). It is added at ai-c5 to
support the live demo segment.
