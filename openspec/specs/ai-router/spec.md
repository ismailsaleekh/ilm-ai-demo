# Capability: ai-router

A front-door classifier that dispatches incoming learner messages
to one of the AI capabilities (companion, quiz, plan, gap report).
Cheap (Haiku 4.5), fast, with an explicit clarification path when
confidence is below threshold.

## Requirements

### Requirement: Five-intent enum

The router MUST classify every input as one of: `companion`,
`quiz`, `plan`, `gap_report`, `unclear`. The Zod `Intent` enum
enforces this; strict tool use guarantees the model cannot emit
any other string.

### Requirement: Confidence-gated dispatch

When `intent === "unclear"` OR `confidence < 0.65`, the router
MUST route to the clarification path, NOT the predicted intent.

#### Scenario: Ambiguous request

- GIVEN the learner types "help me"
- WHEN the classifier returns intent=unclear (or any intent with
  confidence < 0.65)
- THEN the response asks the learner to clarify, AND no
  destination subgraph runs

### Requirement: Cheap routing

The classifier MUST use `createModel("routing")` (Haiku 4.5). The
node MUST NOT make Sonnet or Opus calls.

### Requirement: Demo-mode graceful degradation

When `AI_ENABLED === false`, `/api/ai/assistant` MUST return a
canned demo response.
