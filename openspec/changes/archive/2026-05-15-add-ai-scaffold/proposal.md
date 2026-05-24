# Proposal: add-ai-scaffold

## Intent

Wire the AI orchestration layer (LangChain v1 + LangGraph 1.3.x) into
Ilm AI so that subsequent changes can implement individual AI features
(companion chat, quiz, learning plan, gap detection) as typed
StateGraphs over a Postgres-backed checkpointer.

This change ships the **plumbing only** — no end-user AI feature lights
up at this checkpoint. It establishes:
  - the package dependencies and pinned versions
  - a single `lib/ai/` module that every later AI feature imports from
  - a `materials.extracted_text` column so agents can ground in user
    material content without an embedding/retrieval pipeline
  - a `PostgresSaver` boot via `instrumentation.ts`
  - a demo-mode predicate (`AI_ENABLED`) so the app runs cleanly with
    a placeholder API key
  - two new sub-agent reviewers and a project skill that scope the
    architectural discipline for everything that follows

## Scope

**In scope:**
- Add 6 packages to `package.json`:
  - `langchain` (^1.4.2) — integration layer + `createAgent` + middleware
  - `@langchain/core` (^1.1.48) — primitives (Runnable, messages, prompts)
  - `@langchain/anthropic` (^1.4.0) — `ChatAnthropic`
  - `@langchain/openai` (^1.4.7) — `ChatOpenAI` (reserved for optional
    OpenAI use; not used in the demo by default)
  - `@langchain/langgraph` (^1.3.2) — `StateGraph`, `MessagesAnnotation`,
    `Command`, `interrupt`, `ToolNode`, streaming runtime
  - `@langchain/langgraph-checkpoint-postgres` (^1.0.1) — `PostgresSaver`
- New `lib/ai/` module with files:
  - `index.ts` (public surface)
  - `config.ts` (`AI_ENABLED` predicate + demo-mode policy)
  - `models.ts` (`createModel('routing'|'generation'|'reasoning')`
    factory; per-node model picking — Haiku/Sonnet/Opus)
  - `checkpointer.ts` (`PostgresSaver` bootstrap + idempotent setup)
  - `tools/materials.tools.ts` (`listMaterials`, `readMaterial`)
  - `prompts/shared.prompt.ts` (cacheable safety + style prefix block)
  - `schemas/shared.schemas.ts` (citation + reusable enums)
  - `graphs/` (empty until c1)
- New `materials.extracted_text` column (nullable `text`) for raw
  textual content of the material — populated separately (out of scope
  for this change; future changes can add an extraction pipeline).
- Migration `0005_materials_extracted_text.sql`.
- Edit `instrumentation.ts` to `await checkpointer.setup()` once on
  Node runtime boot (idempotent).
- New `.claude/agents/graph-shape-reviewer.md` (reviews any change
  touching `lib/ai/graphs/` — typed state, declared `ends`, declared
  edges, pathMaps on conditional edges).
- New `.claude/agents/schema-boundary-reviewer.md` (reviews any change
  touching `lib/ai/schemas/` — Zod descriptions, conservative
  nullability, schema-as-contract).
- New `.claude/skills/ai-orchestration/SKILL.md` + 2 reference docs
  (pattern catalog, model picking heuristic).
- New canonical capability spec at
  `openspec/specs/ai-orchestration/spec.md`.
- New `CODEOWNERS` entry: `lib/ai/** @senior-eng`.
- Unit tests for `config.ts`, `models.ts`, `checkpointer.ts`,
  `tools/materials.tools.ts`.

**Out of scope:**
- Any actual AI feature (deferred to ai-c1 … ai-c5).
- Material text extraction pipeline (the column is added; population
  is a future change — for the demo the column can be seeded manually
  or by an out-of-band script).
- LangSmith account setup (env vars documented; tracing wires up
  automatically when set).
- OpenAI integration (the package is installed for parity with
  the capstone brief but the demo uses Anthropic exclusively).

## Rollback plan

1. `pnpm remove langchain @langchain/core @langchain/anthropic
   @langchain/openai @langchain/langgraph
   @langchain/langgraph-checkpoint-postgres`
2. Delete `lib/ai/`.
3. Revert `instrumentation.ts` to its previous state (drop the
   `checkpointer.setup()` call).
4. Roll back migration `0005`:
   `ALTER TABLE materials DROP COLUMN extracted_text;`
5. Remove `.claude/agents/graph-shape-reviewer.md`,
   `.claude/agents/schema-boundary-reviewer.md`,
   `.claude/skills/ai-orchestration/`.
6. Remove `openspec/specs/ai-orchestration/`.
7. Revert `CODEOWNERS` entry.
8. Optional: drop the four `langgraph_*` checkpoint tables. The
   checkpointer's `setup()` does not back-fill any state, so an empty
   set of tables is safe to drop.

## Success criteria

- `pnpm install && pnpm build && pnpm typecheck && pnpm lint &&
  pnpm test:unit` all pass.
- App boots cleanly under a placeholder `ANTHROPIC_API_KEY` (demo
  mode); `AI_ENABLED` is `false`.
- App boots cleanly under a real `ANTHROPIC_API_KEY`; `AI_ENABLED` is
  `true`; `instrumentation.ts` logs the checkpointer setup result.
- `lib/ai/checkpointer.ts` calls `PostgresSaver.fromConnString` and
  `setup()`; running the app once creates the four `langgraph_*`
  tables in the database.
- `materials.extracted_text` column exists in `materials` table.
- The two new sub-agent reviewer files load (Markdown frontmatter
  is valid).
- `openspec/specs/ai-orchestration/spec.md` is the canonical spec
  cited by all subsequent AI feature changes (ai-c1 … ai-c5).
