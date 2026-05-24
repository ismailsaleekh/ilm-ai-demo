# Capability: ai-router — delta for `add-ai-router`

## ADDED Requirements

### Requirement: Five-intent enum

The router MUST classify every input as one of: `companion`, `quiz`,
`plan`, `gap_report`, `unclear`.

### Requirement: Confidence-gated dispatch

When `intent === "unclear"` OR `confidence < 0.65`, route to
clarification, NOT the predicted intent.

### Requirement: Cheap routing

Use `createModel("routing")` (Haiku 4.5). No Sonnet/Opus calls.

### Requirement: Demo-mode graceful degradation

Return canned demo response when `AI_ENABLED === false`.
