// The grader is intentionally deterministic — there is no model
// call for the grader node. This file exists so the structure of
// `lib/ai/prompts/` is consistent across features (every node has a
// corresponding prompt file even when the prompt is just
// documentation of the grading rule).

export const QUIZ_GRADER_NOTE = `Quiz grading is DETERMINISTIC.

The grader node performs integer comparison:

  isCorrect = studentAnswerIndex === question.correctIndex
  partialCredit = isCorrect ? 1 : 0

No LLM is invoked. Free. Reproducible.

This file exists for documentation parity with the other prompt
files (every node has a corresponding prompt file even when the
prompt is the algorithm itself, not natural-language).`;
