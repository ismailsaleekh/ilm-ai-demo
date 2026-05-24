# Capability: ai-companion — delta for `add-ai-companion`

## ADDED Requirements

### Requirement: Every grounded answer carries a citation

Every answer produced by the companion graph MUST carry a non-null
`citation` UNLESS the graph entered the "no material loaded" gate.

#### Scenario: A user asks a question about a loaded material

- GIVEN a user has selected a material with extracted text
- WHEN they submit a question
- THEN the companion returns a `CompanionAnswer` with `citation`
  containing the same `materialId` and a `locator`

#### Scenario: A user asks a question without picking a material

- GIVEN no `materialId` has been provided
- WHEN the question is submitted
- THEN the companion returns a `CompanionAnswer` with `citation: null`

### Requirement: Per-user material isolation

The companion graph MUST NOT surface the content of any material
that does not belong to the authenticated user.

#### Scenario: A request supplies another user's material id

- GIVEN user u-A submits with a materialId owned by u-B
- THEN the graph treats it as "not found" and returns the gate
  response — no cross-user content appears

### Requirement: Socratic style

The companion's system prompt MUST enforce: ask follow-up questions,
no punishing language, admit when material doesn't answer, never
fabricate citations.

#### Scenario: Companion prompt is modified

- WHEN `lib/ai/prompts/companion.prompt.ts` changes
- THEN `socratic-tone-reviewer` MUST review and APPROVE

### Requirement: Streaming UX

The route handler MUST stream the graph response via SSE with
`streamMode: ["messages", "updates"]`.

### Requirement: Demo-mode graceful degradation

When `AI_ENABLED === false`, the route returns a single
`demoModeResponse("learning companion")` SSE chunk.
