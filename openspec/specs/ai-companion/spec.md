# Capability: ai-companion

The learning companion is a Socratic-style chat interface grounded
strictly in the user's uploaded materials. Each user picks one of
their materials, asks a question, and the companion answers with a
citation back to a section of that material.

This capability is implemented as a typed LangGraph `StateGraph` per
the canonical `ai-orchestration` spec — see
`openspec/specs/ai-orchestration/spec.md` for the cross-cutting
requirements (typed state, Zod boundaries, per-node model picking,
checkpointing, demo mode).

## Requirements

### Requirement: Every grounded answer carries a citation

Every answer produced by the companion graph MUST carry a non-null
`citation` (a `materialId` plus a human-readable locator) UNLESS the
graph entered the "no material loaded" gate. The `CompanionAnswer`
Zod schema enforces this contract.

#### Scenario: A user asks a question about a loaded material

- GIVEN a user has selected a material with extracted text
- WHEN they submit a question
- THEN the companion returns a `CompanionAnswer` with `citation`
  containing the same `materialId` and a `locator` pointing at
  the section of the material the answer is grounded in

#### Scenario: A user asks a question without picking a material

- GIVEN no `materialId` has been provided (or the material has no
  extracted text)
- WHEN the question is submitted
- THEN the companion returns a `CompanionAnswer` with `citation:
  null`, AND `text` politely asks the learner to pick a material

### Requirement: Per-user material isolation

The companion graph MUST NOT surface the content of any material
that does not belong to the authenticated user. Material content is
read only by the `fetchMaterial` node, which queries by
`(userId, materialId)`.

#### Scenario: A request supplies another user's material id

- GIVEN user `u-A` submits a chat request with `materialId` owned by
  user `u-B`
- WHEN the graph runs
- THEN the `fetchMaterial` node returns `materialText: null` (the
  cross-user query returns no rows), AND the answer is the
  "please pick a material" gate response, AND no part of user `u-B`'s
  material content appears in the response

### Requirement: Socratic style

The companion's system prompt MUST instruct the model to:
- ask the learner a follow-up question rather than lecture,
- never use punishing or condescending language,
- admit when the material does not answer the question,
- never fabricate citations.

#### Scenario: A change to the companion prompt

- WHEN `lib/ai/prompts/companion.prompt.ts` is modified
- THEN the `socratic-tone-reviewer` sub-agent MUST be invoked on
  the diff and MUST return APPROVE before the change can be merged

### Requirement: Streaming UX

The companion route handler MUST stream the graph's response via
Server-Sent Events with `streamMode: ["messages", "updates"]` so the
UI renders the answer token-by-token while indicating which graph
node is currently running.

#### Scenario: A user sends a question

- WHEN the client POSTs to `/api/ai/companion`
- THEN the response is `Content-Type: text/event-stream`, with
  `Cache-Control: no-cache, no-transform`, AND the body is a sequence
  of `data: {mode, chunk}\n\n` SSE events

### Requirement: Demo-mode graceful degradation

When `AI_ENABLED === false`, `/api/ai/companion` MUST respond with
HTTP 200 carrying a single SSE chunk of `demoModeResponse("learning
companion")`. No outbound Anthropic call MUST be attempted.

#### Scenario: App runs with a placeholder API key

- GIVEN `ANTHROPIC_API_KEY` is unset or starts with "placeholder"
- WHEN a user submits a chat question
- THEN the response is a single SSE chunk with
  `{ "demoMode": true, "message": "learning companion is in demo mode (placeholder API key).", ... }`
- AND the UI renders a "AI demo mode" banner instead of streaming
  text
