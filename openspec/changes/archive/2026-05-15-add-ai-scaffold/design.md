# Design: add-ai-scaffold

## Framework choice — why LangChain v1 + LangGraph 1.3.x

The capstone brief lists LangChain as the recommended orchestration
framework. We anchor on it. Surveying alternatives (LlamaIndex Agents,
CrewAI, AutoGen, Semantic Kernel, OpenAI Agents SDK, Anthropic Managed
Agents) is explicitly out of scope here — that comparison lives in the
session's `build-s2/framework-evaluation.md`.

Three reasons LangChain v1 + LangGraph 1.3.x is the right anchor for
Ilm AI specifically:

1. **TypeScript native** — Ilm AI is a Next.js + Node.js app. The JS/TS
   line of LangChain has been GA since October 22, 2025 with an LTS
   commitment; LangGraph JS is 1.3.x and has parity with the Python
   version for everything we need (state graphs, conditional edges,
   `Command`, `interrupt`, checkpointers, streaming). Staying in one
   language keeps Ilm AI a single deployable.

2. **Production graph runtime** — LangGraph's `StateGraph` is the
   de-facto production graph abstraction in May 2026 (used by
   Anthropic's own Code Review, multi-agent research system; Stripe
   Minions; Klarna; Uber; Replit; LinkedIn). The patterns transfer to
   any other orchestrator (Anthropic Managed Agents, OpenAI Agents SDK)
   and to hand-rolled code.

3. **Persistence story** — `PostgresSaver` from
   `@langchain/langgraph-checkpoint-postgres` slots directly into the
   existing Postgres instance with no new infrastructure. Idempotent
   `setup()` runs the schema migrations on first boot. The four
   `langgraph_*` tables (`langgraph_checkpoints`,
   `langgraph_checkpoint_blobs`, `langgraph_checkpoint_writes`,
   `langgraph_checkpoint_migrations`) live alongside the Ilm AI
   application tables.

## The `lib/ai/` module shape

Mirror the existing `lib/` conventions from Session 1: a single
top-level module per cross-cutting concern, with sub-modules grouped
by role.

```
lib/ai/
├── index.ts            ← public surface re-exports
├── config.ts           ← AI_ENABLED predicate; demo-mode policy
├── models.ts           ← createModel() factory + per-node picking
├── checkpointer.ts     ← PostgresSaver bootstrap
├── tools/              ← LangChain tools (Zod-typed)
│   └── materials.tools.ts
├── prompts/            ← system prompts (cacheable)
│   └── shared.prompt.ts
├── schemas/            ← Zod schemas for node boundaries
│   └── shared.schemas.ts
└── graphs/             ← compiled StateGraphs per feature
    └── .gitkeep        ← populated in ai-c1 … ai-c5
```

This mirrors `lib/auth/`, `lib/stripe/`, `lib/telegram/` etc. Each new
AI feature in ai-c1 … ai-c5 adds files inside this tree; nothing
outside this directory needs to know which framework powers the AI.

## Per-node model picking — the heuristic

LLM provider integration is wrapped behind a single `createModel()`
factory that takes a *role tier*, not a model id:

| Tier | Anthropic model | $ in / $ out | When |
|---|---|---|---|
| `"routing"` | `claude-haiku-4-5` | $1 / $5 per MTok | classifiers, routers, formatters, summarizers |
| `"generation"` | `claude-sonnet-4-6` | $3 / $15 per MTok | default for non-trivial generation, tool-using agents |
| `"reasoning"` | `claude-opus-4-7` | $5 / $25 per MTok | hard reasoning, orchestrator/synthesizer, complex planning |

Callers say "I need a routing model" or "I need a reasoning model";
they don't pin a vendor model id directly. This lets us:
- swap pricing tiers at one location if the cost curve shifts
- adopt a new model id (e.g., Sonnet 4.7 when it ships) without
  per-node edits
- enforce model picking through code review (e.g., `budget-guard.js`
  hook in ai-c5 inspects diffs for `'reasoning'` tier additions)

## Demo-mode predicate

`AI_ENABLED` is `true` only when `ANTHROPIC_API_KEY` is set AND does
not start with `"placeholder"`. This matches the existing
`lib/config/integrations.ts` pattern from Session 1 (Stripe + Google
OAuth use the same shape).

Why: the demo runs cleanly without a real API key — every AI route
returns a canned demo response and the UI shows an honest banner.
This means:
- The mentor can present the file tree and code without booting
  Anthropic.
- Students who clone the repo can explore without paying.
- The CI environment doesn't need a real API key.

## The `materials.extracted_text` column

Why we add a `text` column on `materials`:

Without retrieval, agents need a way to access the *content* of a
material that the user uploaded. The two options are:

1. Fetch the file from S3 on every agent invocation and parse it.
   (Slow; couples the AI layer to the storage layer; problematic
   for non-text formats.)

2. Pre-extract the text once at upload time, store it on the
   `materials` row, and read it back on demand. (Fast; decouples
   storage; the column is `nullable` so legacy materials work.)

We pick option 2. This change adds the column. A subsequent change
can wire up the actual extraction (e.g., a PDF/DOCX parser run in
the upload flow or a background worker). For the demo, the column
can be seeded with content manually or by a small fixture script.

This is **not RAG**. We are not chunking, not embedding, not
retrieving by similarity. The agent reads the full `extracted_text`
of a material the user *names by id*. It is context engineering's
"read the file directly" pattern. RAG is a separate discipline,
explicitly not in scope for Session 2.

## Why `PostgresSaver` and not `MemorySaver` from day 1

`MemorySaver` is convenient (in-process, no setup) but does not
survive process restart and does not work in serverless cold starts.
Ilm AI in production needs durable state — checkpoints have to
survive deploys, restarts, and the user closing their browser tab.

Adopting `PostgresSaver` from day 1 keeps dev and prod aligned. The
overhead is minimal: one idempotent `setup()` call at boot, four
new tables in the existing Postgres instance.

## `instrumentation.ts` placement

The existing Telegram scheduler is started here (Next.js's
`register()` hook). The checkpointer's `setup()` belongs in the same
place for the same reason — it runs once per server process before
any request is served. We extend the existing function rather than
introducing a new boot path.

Order matters: `await checkpointer.setup()` runs **before**
`startScheduler()` so the scheduler can rely on the checkpointer
being ready (when the Telegram bot dispatches into a graph in
ai-c5, the bot's command handler invokes a graph that needs
checkpoints).

## Sub-agent reviewers — the two new ones

Session 1 has nine read-only sub-agent reviewers, each scoped to a
specific concern. Session 2 adds AI-specific concerns:

- **`graph-shape-reviewer`** — reviews any change to `lib/ai/graphs/`.
  Checks that the graph is typed, that `addNode` calls match `addEdge`
  destinations, that conditional edges have a `pathMap`, that
  `Command(goto=...)` uses are paired with `ends: [...]` on the
  source node, that recursion limits are reasonable. Operates as a
  "static graph analyzer" via Read/Grep/Glob.

- **`schema-boundary-reviewer`** — reviews any change to
  `lib/ai/schemas/`. Checks that every Zod field has a `.describe()`,
  that nullability is conservative (don't add `.nullable()` to fields
  that could be empty strings or empty arrays — use `.optional()`
  sparingly), that arrays with `.length(N)` are paired with their
  agent prompt's instructions, that no PII appears in
  `input_schema` enums.

Both follow the Session 1 sub-agent pattern: `tools: Read, Grep,
Glob` (read-only), `model: opus`, frontmatter `description` written
so Claude Code can auto-invoke them on relevant diffs.

## Cross-cutting decisions captured here

- **Cache breakpoints on system prompts** — every prompt file in
  `lib/ai/prompts/` is structured so the long static portion can be
  tagged with `cache_control: { type: "ephemeral" }`. Per-call
  variation (user-specific data) goes in `HumanMessage`, not in the
  cached prefix. This is implemented in `prompts/shared.prompt.ts`
  as the `cacheable()` helper that wraps a string in the Anthropic
  content-block format.
- **Output `text` vs `tool_use` content blocks** — Anthropic returns
  arrays of content blocks. `withStructuredOutput()` extracts the
  typed object; for free-text we use the `text` block. Agents in
  Ilm AI return structured output whenever feasible — Zod schema +
  strict tool use → grammar-constrained generation → schema-guaranteed.
- **Threading and `thread_id`** — per Session 1's per-user isolation
  rule, all graph invocations use `thread_id` of the form
  `user-${userId}-${featureName}` (or `user-${userId}-${featureName}-${ts}`
  for non-resumable runs). No cross-user thread sharing.
