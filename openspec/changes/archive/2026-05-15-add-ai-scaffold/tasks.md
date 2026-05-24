# Tasks: add-ai-scaffold

## Phase 1 — Dependencies and database

- [x] 1.1 Add `langchain`, `@langchain/core`, `@langchain/anthropic`,
      `@langchain/openai`, `@langchain/langgraph`, and
      `@langchain/langgraph-checkpoint-postgres` to `package.json`
      (pinned versions, no caret/tilde for these critical deps to
      match S1's convention)
- [x] 1.2 Add `materials.extracted_text` column to `lib/db/schema.ts`
      (nullable `text`); include the `// human-approved: 2026-05-15`
      marker
- [x] 1.3 Write migration `lib/db/migrations/0005_materials_extracted_text.sql`

## Phase 2 — `lib/ai/` module

- [x] 2.1 `lib/ai/config.ts` — `AI_ENABLED` predicate + helper
      `requireAIEnabled()` for routes
- [x] 2.2 `lib/ai/models.ts` — `createModel()` factory with three
      tiers; verify the three Anthropic model IDs are exactly
      `claude-opus-4-7` / `claude-sonnet-4-6` / `claude-haiku-4-5`
- [x] 2.3 `lib/ai/checkpointer.ts` — `getCheckpointer()` + idempotent
      `setupCheckpointer()`
- [x] 2.4 `lib/ai/tools/materials.tools.ts` — `listMaterials` and
      `readMaterial` Zod-typed tools, scoped via DAL
- [x] 2.5 `lib/ai/prompts/shared.prompt.ts` — `cacheable()` helper +
      shared safety + style preamble
- [x] 2.6 `lib/ai/schemas/shared.schemas.ts` — `Citation`,
      `MaterialReference`, reusable enums
- [x] 2.7 `lib/ai/index.ts` — public re-exports
- [x] 2.8 `lib/ai/graphs/.gitkeep` (placeholder; populated by ai-c1+)

## Phase 3 — Boot wiring

- [x] 3.1 Update `instrumentation.ts` to `await setupCheckpointer()`
      before `startScheduler()`; preserve the runtime guard, the
      single-registration guard, and the crash-isolation guard from
      Session 1
- [x] 3.2 Update `.env.example` with the new env vars
      (`ANTHROPIC_API_KEY`, `LANGSMITH_*`, optional `OPENAI_API_KEY`)

## Phase 4 — Harness primitives

- [x] 4.1 `.claude/agents/graph-shape-reviewer.md`
- [x] 4.2 `.claude/agents/schema-boundary-reviewer.md`
- [x] 4.3 `.claude/skills/ai-orchestration/SKILL.md`
- [x] 4.4 `.claude/skills/ai-orchestration/references/pattern-catalog.md`
- [x] 4.5 `.claude/skills/ai-orchestration/references/model-picking.md`
- [x] 4.6 Update `CODEOWNERS` to require review on `lib/ai/**`

## Phase 5 — Tests

- [x] 5.1 `tests/unit/ai-config.test.ts` — AI_ENABLED predicate
- [x] 5.2 `tests/unit/ai-models.test.ts` — factory returns correct
      model ids per tier
- [x] 5.3 `tests/unit/ai-checkpointer.test.ts` — bootstrap returns a
      checkpointer, setup is idempotent (mock-driven)
- [x] 5.4 `tests/unit/ai-tools-materials.test.ts` — DAL scoping
      preserved through the tool wrapper

## Phase 6 — Spec + verification

- [x] 6.1 Write `openspec/changes/add-ai-scaffold/specs/ai-orchestration/spec.md`
      delta (ADDED requirements)
- [x] 6.2 Archive: move delta into
      `openspec/specs/ai-orchestration/spec.md` as canonical
- [x] 6.3 Run `pnpm typecheck && pnpm lint && pnpm test:unit` —
      all green
- [x] 6.4 Invoke `@graph-shape-reviewer` and
      `@schema-boundary-reviewer` on the diff
- [x] 6.5 Manual smoke test: `pnpm dev`, confirm no AI-related
      errors at boot, `/api/ai/*/route.ts` does not yet exist (no
      routes added in this change)
