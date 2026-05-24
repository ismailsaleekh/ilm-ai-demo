# Design: add-ai-companion

## The graph shape — sequential pipeline

```
   START ──> fetchMaterial ──> groundAnswer ──> END
```

Two nodes, both deterministic in shape. The first reads the user's
material (or skips if `materialId` is null); the second invokes
Sonnet 4.6 with the user's question grounded in the material text.

### State

```typescript
const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  userId: Annotation<string>(),
  materialId: Annotation<string | null>(),
  materialText: Annotation<string | null>(),
  answer: Annotation<CompanionAnswer | null>(),
});
```

Five fields. Messages is the conversation history (with the built-
in append-by-id reducer). `userId` and `materialId` are populated by
the route handler from the authenticated session and the request
body. `materialText` is populated by `fetchMaterial`. `answer` is
the final Zod-validated structured output from `groundAnswer`.

### `fetchMaterial` node

```typescript
const fetchMaterial = async (state: State) => {
  if (!state.materialId) return { materialText: null };
  const [row] = await db
    .select({ extractedText: materials.extractedText })
    .from(materials)
    .where(
      and(eq(materials.id, state.materialId), eq(materials.userId, state.userId))
    );
  return { materialText: row?.extractedText ?? null };
};
```

No LLM call. Pure DAL-scoped read. If `materialId` is null OR the
material isn't owned by `userId`, returns `null` — the next node
handles both cases gracefully.

### `groundAnswer` node

```typescript
const groundAnswer = async (state: State) => {
  // Gate: no material loaded → return a clean "please pick a material" reply.
  if (!state.materialText) {
    return {
      answer: {
        text: "I don't have that material loaded. Pick one from your library and ask again.",
        citation: null,
        askedFollowup: false,
      } satisfies CompanionAnswer,
    };
  }
  // Sonnet 4.6 with structured output guaranteed by strict tool use.
  const model = createModel("generation").withStructuredOutput(CompanionAnswer);
  const answer = await model.invoke([
    systemWithCache(COMPANION_PROMPT, undefined, "5m"),
    new HumanMessage(
      `Material content:\n${state.materialText}\n\n` +
        `Learner's question: ${state.messages.at(-1)?.content ?? ""}`,
    ),
  ]);
  return { answer };
};
```

One LLM call. Sonnet 4.6. Output is grammar-constrained to the
`CompanionAnswer` schema — the model literally cannot emit text that
doesn't parse. The cached system prompt cuts input cost by 90% on
subsequent calls within 5 minutes.

## The schema — `CompanionAnswer`

```typescript
export const CompanionAnswer = z.object({
  text: z
    .string()
    .min(1)
    .describe(
      "The companion's reply, written in warm Socratic style — no longer than 6 sentences",
    ),
  citation: Citation
    .nullable()
    .describe(
      "The material section the answer is grounded in; null only when no material was loaded",
    ),
  askedFollowup: z
    .boolean()
    .describe(
      "True if the reply ends with a follow-up question for the learner",
    ),
});
```

Three fields. Two non-nullable (`text`, `askedFollowup`), one
nullable for the "no material loaded" edge case. Every field has
`.describe()` so the model knows what to fill in. The schema
re-uses the shared `Citation` from `lib/ai/schemas/shared.schemas`.

## Why the citation is nullable

The gate above means `groundAnswer` runs even when no material was
loaded. The answer for that case is a polite "pick a material"
reply — which has no citation. We chose `nullable` over `optional`
because the field is *semantically present-but-empty* (the answer
exists; the citation does not apply), not *absent from the contract*.
The `schema-boundary-reviewer` sub-agent enforces this distinction.

## Streaming UX

The Route Handler streams the graph with `streamMode: ["messages",
"updates"]` and forwards each chunk as SSE. The client (`client.tsx`)
parses the events, renders the `text` field token-by-token as it
arrives, and shows a "Reading the material..." progress hint while
`fetchMaterial` runs.

## Per-feature reviewer — `socratic-tone-reviewer`

Reviews any change to `lib/ai/prompts/companion.prompt.ts` AND any
change to the answer's tone-shaping in `lib/ai/graphs/companion.graph.ts`.
Read-only. Checks:

1. Prompt asks the learner follow-up questions (Socratic).
2. Prompt never uses punishing or condescending language.
3. Prompt enforces grounding (no answer without a citation).
4. Prompt prohibits fabricating citations.
5. Prompt instructs the model to admit when the material doesn't
   answer the question.

This complements the cross-cutting reviewers (`graph-shape-reviewer`
and `schema-boundary-reviewer`) which review the structural aspects.

## Telemetry hooks (implicit; no new code)

When `LANGSMITH_TRACING=true`, every companion run renders as a
trace tree: graph run → fetchMaterial span → groundAnswer span
(LLM call) → tool span (the inner withStructuredOutput call). No
extra instrumentation needed.

## Demo-mode behavior

When `AI_ENABLED === false`, the route handler:
1. Catches `AIDisabledError` from `requireAIEnabled()`.
2. Returns a 200 SSE response with a single `data: {...}` chunk
   containing `demoModeResponse("learning companion")`.
3. The client renders the banner instead of the streaming text.

No real Anthropic call is attempted. The route still streams (so
the UI behaves identically) but the content is the canned demo.
