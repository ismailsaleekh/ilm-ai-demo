# Capability: ai-quiz

Multiple-choice quiz feature. The learner picks a material; a
generator agent produces a question with four choices and a single
correct index; the learner picks an answer; a deterministic grader
records correctness; an explainer agent writes an explanation citing
the material.

This capability is implemented as TWO typed LangGraph StateGraphs
sharing one State schema. Per the canonical ai-orchestration spec,
both are compiled with `getCheckpointer()` and use Zod boundaries
between nodes.

## Requirements

### Requirement: Schema-guaranteed quiz shape

`QuizQuestion` MUST have exactly 4 choices, a single
`correctIndex` integer in `[0, 3]`, a non-empty `concept` label,
and a non-empty `citation` locator pointing into the source material.

#### Scenario: Generator produces a question

- GIVEN a material with extracted text
- WHEN the generator runs
- THEN the resulting `QuizQuestion` parses via Zod with exactly 4
  choices and a valid correctIndex

#### Scenario: Generator output that would fail strict tool use

- WHEN the model attempts to emit a malformed question (e.g., 3 or
  5 choices, or `correctIndex` out of range)
- THEN strict tool use rejects the output at the inference engine,
  AND the model regenerates within the same call (no retry needed
  in steady state)

### Requirement: Deterministic grader

The grader MUST NOT invoke an LLM. It computes correctness as
`studentAnswerIndex === question.correctIndex` and sets
`partialCredit` to 1 for correct, 0 otherwise. This makes grading
free and identically reproducible.

#### Scenario: A learner picks the correct choice

- GIVEN `question.correctIndex === 2`
- WHEN the learner submits `studentAnswerIndex === 2`
- THEN `grade.isCorrect === true`, `grade.partialCredit === 1`,
  AND no model call occurred

### Requirement: Schema-enforced explanation shape

`Explanation` MUST have a `whyCorrect`, a `whyOthersWrong` array of
exactly 3 strings (one per distractor), and a `reviewSuggestion`
pointing to a section of the material.

### Requirement: Per-user quiz history isolation

`quiz_sessions` and `quiz_answers` MUST be scoped by `user_id`. A
user MUST NOT be able to read another user's quiz history.

### Requirement: Two-phase persistence

Generated questions MUST be persisted to `quiz_sessions` before
returning to the UI. Graded answers MUST be persisted to
`quiz_answers` after the answer-phase graph completes.

### Requirement: Demo-mode graceful degradation

When `AI_ENABLED === false`, both phases MUST return canned
demo responses without invoking Anthropic.
