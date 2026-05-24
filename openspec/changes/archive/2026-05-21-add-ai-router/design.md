# Design: add-ai-router

## The graph shape

```
       START
         │
         ▼
    ┌─────────┐
    │classify │  (Haiku 4.5 — cheap classification)
    └────┬────┘
         │ pathMap: { companion, quiz, plan, gap_report, ask_clarification }
   ┌─────┼─────┬─────┬─────┐
   ▼     ▼     ▼     ▼     ▼
 comp  quiz  plan  gap   ask
   │     │     │     │     │
   └─────┴─────┴─────┴─────┘
                ▼
               END
```

For c3 the four "destination" nodes are thin shims that emit a
`destination` field and end. The route handler reads `destination`
and either:
- emits an SSE chunk redirecting the user to `/chat` or `/quiz`
  (the features that already exist), OR
- emits a placeholder "this feature is coming next session" chunk
  for `plan` and `gap_report` (those light up in c4 and c5).

In ai-c5 we'll replace those shim nodes with subgraph invocations
of `companionGraph` / `quizQuestionGraph` / `planGraph` /
`gapDetectionGraph` so the assistant is a true unified front door.

## Schemas

```typescript
export const Intent = z.enum([
  "companion", "quiz", "plan", "gap_report", "unclear",
]);

export const RouterDecision = z.object({
  intent: Intent,
  confidence: z.number().min(0).max(1),
  clarification: z.string().nullable(),
});
```

`Intent` is a strict enum (strict tool use grammar-constrains the
output). `confidence` is the model's stated self-confidence; the
router gate uses 0.65 as the cutoff. `clarification` is non-null
only when intent === "unclear" or confidence < cutoff.

## Model choice

`createModel("routing")` → `claude-haiku-4-5`. Routing is
classification — five-tokens of work. Haiku is 5× cheaper than
Sonnet and plenty smart enough. The session's "per-node model
picking" beat lands here in code.

## The confidence-gate rule

The router MUST NOT silently misroute. The spec requires:

```
intent === "unclear" || confidence < 0.65
  → route to "ask_clarification" (NOT the predicted destination)
```

This is enforced in the routing function, not the model. A model
that returns high confidence on a misclassification gets caught by
the 20-input golden test eventually; below 0.65 we always ask.
