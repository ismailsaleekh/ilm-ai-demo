# Capability: ai-orchestration

The AI orchestration layer compiles every Ilm AI AI feature as a
typed LangGraph `StateGraph` over a Postgres-backed checkpointer,
with Zod-typed boundaries at every node, per-node model picking
through a `createModel(tier)` factory, and graceful demo mode when
no live Anthropic API key is configured.

The capability spec was bootstrapped by the
`2026-05-15-add-ai-scaffold` change and is extended (not replaced)
by every subsequent ai-c* feature.

## Requirements

### Requirement: Typed StateGraph as the orchestration primitive

Every AI feature in this codebase MUST be implemented as a typed
LangGraph `StateGraph` compiled with a `PostgresSaver` checkpointer.
Free-form chat loops or "agent group chat" patterns (e.g., AutoGen's
`GroupChatManager`-style architectures) MUST NOT be used.

#### Scenario: A new AI feature is added

- GIVEN a developer is implementing a new AI feature (e.g., a quiz
  generator, a learning plan agent)
- WHEN they ship the feature
- THEN it MUST be a file under `lib/ai/graphs/` exporting a compiled
  `StateGraph` instance, AND the graph MUST be compiled with
  `getCheckpointer()` from `lib/ai/checkpointer.ts`

#### Scenario: A developer attempts a free-form multi-agent loop

- WHEN a change introduces a pattern where multiple agents converse
  freely without explicit named edges (e.g., a loop that re-invokes
  the model with `messages.push(agentA.response); messages.push(agentB.response)`)
- THEN the change MUST be rejected by code review (the
  `graph-shape-reviewer` sub-agent flags this pattern)

### Requirement: Structured outputs at every node boundary

Every node in every AI graph that produces output consumed by another
node MUST use a Zod schema for that output. The Anthropic provider
SHOULD be invoked with `withStructuredOutput()` (which uses strict
tool use under the hood) so that schema conformance is
grammar-constrained at inference time.

#### Scenario: An agent emits an output downstream nodes depend on

- GIVEN node A produces a value that node B consumes
- WHEN A is implemented
- THEN A's output MUST be validated by a Zod schema defined in
  `lib/ai/schemas/<capability>.schemas.ts`

#### Scenario: A change adds a field to an agent output schema

- WHEN a Zod schema is modified (a field added, removed, or renamed)
- THEN downstream node implementations MUST be updated in the same
  change, AND the `schema-boundary-reviewer` sub-agent MUST be
  invoked on the diff

### Requirement: Per-node model picking via `createModel()` tiers

Every node that invokes an LLM MUST use `createModel(tier)` from
`lib/ai/models.ts` with one of the three tiers: `"routing"`,
`"generation"`, or `"reasoning"`. Direct construction of
`new ChatAnthropic({ model: "..." })` outside `lib/ai/models.ts` is
NOT allowed.

#### Scenario: A node selects a model

- GIVEN a node that performs a classification (router, intent
  detection, formatter, summarizer)
- THEN it MUST use `createModel("routing")` (Haiku 4.5)

- GIVEN a node that performs a tool-using or non-trivial generative
  task
- THEN it MUST use `createModel("generation")` (Sonnet 4.6)

- GIVEN a node that performs hard structured reasoning (orchestration
  decisions, plan synthesis)
- THEN it MUST use `createModel("reasoning")` (Opus 4.7)

### Requirement: Per-user thread isolation

Every graph invocation MUST pass a `thread_id` in the
`configurable` config of the form
`user-${userId}-${featureName}[-${runId}]` so checkpoint state is
scoped per-user. Cross-user thread sharing MUST NOT occur.

#### Scenario: A user invokes a feature

- GIVEN user `u-42` opens the quiz feature
- WHEN the graph is invoked
- THEN `config.configurable.thread_id` MUST begin with `user-u-42-`,
  AND the same thread id MUST be used for all subsequent calls
  within that conversation

### Requirement: Graceful demo mode under placeholder API key

When `ANTHROPIC_API_KEY` is unset or begins with the string
`"placeholder"`, every AI route handler MUST return a canned
demo-mode response (HTTP 200 with a clear "AI demo mode" banner)
rather than attempt a live API call.

#### Scenario: App boots without a real Anthropic key

- GIVEN `ANTHROPIC_API_KEY=placeholder-...` in the environment
- WHEN the app boots
- THEN `lib/ai/config.ts` exports `AI_ENABLED === false`, AND any
  call to `requireAIEnabled()` throws a typed error that route
  handlers catch and translate to a canned demo response

### Requirement: PostgresSaver bootstrap at startup

The application MUST call `setupCheckpointer()` once on Node.js
runtime boot (via `instrumentation.ts`). `setupCheckpointer()` MUST
be idempotent — repeated calls MUST NOT throw and MUST NOT create
duplicate tables.

#### Scenario: First boot of the app

- WHEN the Next.js Node.js runtime calls `register()` in
  `instrumentation.ts`
- THEN `setupCheckpointer()` is awaited before `startScheduler()`
- AND the four `langgraph_*` tables exist in the database after the
  call completes

#### Scenario: Subsequent app boot

- GIVEN the four `langgraph_*` tables already exist
- WHEN `setupCheckpointer()` is called again
- THEN it returns without error and without modifying the tables

### Requirement: Tool factories bind userId at closure time

LangChain tools that access user data MUST be exposed via factory
functions taking `userId` as a closure argument. The model MUST NOT
emit `userId` in tool-call arguments; the userId MUST come from the
authenticated session (sourced in the API route handler) and be
plumbed into the graph's typed state.

#### Scenario: A graph reads the user's materials

- GIVEN a graph invocation for user `u-42`
- WHEN the route handler builds the materials toolkit via
  `buildMaterialsToolkit(userId)` and passes the tools to the graph
- THEN any tool call from any node within the run MUST query the
  DAL with `userId = "u-42"`, AND a cross-user material id MUST
  return a "not found" response (not the cross-user material)
