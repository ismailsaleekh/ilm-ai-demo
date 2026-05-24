# Capability: ai-quiz — delta for `add-ai-quiz`

## ADDED Requirements

(Identical content to the canonical spec — this is the new capability
being established, so the delta IS the spec.)

### Requirement: Schema-guaranteed quiz shape

`QuizQuestion` MUST have exactly 4 choices, a single `correctIndex`
integer in `[0, 3]`, a non-empty `concept` label, and a non-empty
`citation` locator.

### Requirement: Deterministic grader

The grader MUST NOT invoke an LLM. It computes correctness via
integer comparison.

### Requirement: Schema-enforced explanation shape

`Explanation` has `whyCorrect`, `whyOthersWrong` (exactly 3),
`reviewSuggestion`.

### Requirement: Per-user quiz history isolation

`quiz_sessions` and `quiz_answers` are scoped by `user_id`.

### Requirement: Two-phase persistence

Question persisted before UI; answer persisted after grading.

### Requirement: Demo-mode graceful degradation

Both phases return canned demos when `AI_ENABLED === false`.
