# Tasks: add-ai-companion

## Phase 1 — Schemas + prompts

- [x] 1.1 `lib/ai/schemas/companion.schemas.ts` — `CompanionAnswer`
      schema (text / citation / askedFollowup) with full `.describe()`
- [x] 1.2 `lib/ai/prompts/companion.prompt.ts` — Socratic tutor
      system prompt, structured for caching

## Phase 2 — The graph

- [x] 2.1 `lib/ai/graphs/companion.graph.ts` — typed StateGraph with
      `fetchMaterial` + `groundAnswer` nodes, compiled with
      `getCheckpointer()`

## Phase 3 — Route handler

- [x] 3.1 `app/api/ai/companion/route.ts` — POST, streams the graph,
      guards `requireAIEnabled()` with demo-mode fallback,
      `runtime = "nodejs"`
- [x] 3.2 Verify route never echoes another user's data — `userId`
      is sourced from the Auth.js session, never request body

## Phase 4 — UI

- [x] 4.1 `app/(app)/chat/page.tsx` — Server Component, lists user's
      materials, hands them to the client
- [x] 4.2 `app/(app)/chat/client.tsx` — Client Component, picks a
      material, sends a question, consumes the SSE stream
- [x] 4.3 `app/(app)/chat/loading.tsx` — route-scoped loading UI
- [x] 4.4 Update `app/(app)/nav.tsx` — add "Chat" link
- [x] 4.5 Update `app/page.tsx` — add a "Learning companion" feature
      card

## Phase 5 — Harness primitives

- [x] 5.1 `.claude/agents/socratic-tone-reviewer.md`

## Phase 6 — Tests

- [x] 6.1 `tests/unit/ai-companion-graph.test.ts` — graph runs
      end-to-end with a mocked LLM
- [x] 6.2 `tests/unit/companion-schema.test.ts` — schema enforces
      nullability and required fields
- [x] 6.3 `tests/e2e/ai-chat.spec.ts` — Playwright: load /chat, pick
      a material, ask a question, see a response (demo mode is fine
      for CI; live tests gate on `process.env.ANTHROPIC_API_KEY`)

## Phase 7 — Spec + verification

- [x] 7.1 `openspec/changes/add-ai-companion/specs/ai-companion/spec.md`
      delta
- [x] 7.2 Archive: move into `openspec/changes/archive/2026-05-17-add-ai-companion/`
- [x] 7.3 Canonical: `openspec/specs/ai-companion/spec.md`
- [x] 7.4 Run `pnpm typecheck && pnpm lint && pnpm test:unit`
- [x] 7.5 Invoke `@socratic-tone-reviewer`, `@graph-shape-reviewer`,
      `@schema-boundary-reviewer`
