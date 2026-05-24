# Proposal: add-ai-companion

## Intent

Ship the first end-user AI feature in Ilm AI: a learning companion
chat. The user names a material, asks a question, and the companion
answers — grounded strictly in the material's `extracted_text`, with
a citation in every answer, written in a warm Socratic style that
prefers asking a follow-up question over lecturing.

This is the SEQUENTIAL PIPELINE pattern from the canonical
ai-orchestration spec: a single agent in a fixed-order graph with a
gate when no material can be loaded.

## Scope

**In scope:**
- New canonical capability spec `openspec/specs/ai-companion/spec.md`.
- Graph file `lib/ai/graphs/companion.graph.ts` — a typed
  `StateGraph` with two LLM-aware nodes (`fetchMaterial`,
  `groundAnswer`) plus a noop-when-no-material gate. Compiled with
  `getCheckpointer()`.
- Schemas `lib/ai/schemas/companion.schemas.ts` —
  `CompanionAnswer` (text, citation, askedFollowup).
- System prompt `lib/ai/prompts/companion.prompt.ts` — long
  cacheable static prefix that combines `ILM_AI_BASE_PREAMBLE`
  with the Socratic style + grounding rules.
- Streaming Route Handler `app/api/ai/companion/route.ts`.
- UI: `app/(app)/chat/page.tsx`, `client.tsx` (SSE consumer),
  `loading.tsx`. New "Chat" link in `app/(app)/nav.tsx`.
- One new feature card on the landing page `app/page.tsx` advertising
  the companion.
- One new read-only sub-agent reviewer:
  `.claude/agents/socratic-tone-reviewer.md` — reviews the companion
  prompt for tone (Socratic, warm, encouraging, citing) and the
  answer schema for grounding discipline.
- Unit tests for the graph nodes (mocked LLM) + the schema.
- Playwright E2E `tests/e2e/ai-chat.spec.ts` — a full chat round
  trip against the demo-mode response (no real API call, so safe in
  CI) and a separate test that runs against a live key when present.

**Out of scope:**
- Multi-turn conversation memory (every chat run is a single turn
  for now; the checkpointer persists state but the UI doesn't
  surface history beyond the current page).
- Reading multiple materials per question (we load exactly one).
- Material text extraction pipeline (still seeded manually).
- Quiz / plan / gap-detection features — those are separate
  changes (ai-c2, ai-c4, ai-c5).
- A router in front of the companion — that's ai-c3.

## Rollback plan

1. Drop the four new files in `lib/ai/` (graph, schema, prompt).
2. Drop the API route `app/api/ai/companion/`.
3. Drop the UI `app/(app)/chat/`.
4. Revert `app/(app)/nav.tsx` and `app/page.tsx` to their pre-change
   state.
5. Drop the new sub-agent `socratic-tone-reviewer.md`.
6. Drop `openspec/specs/ai-companion/`.
7. No schema changes; nothing in the database to roll back.

## Success criteria

- `pnpm typecheck && pnpm lint && pnpm test:unit && pnpm test:e2e --grep "ai-chat"` all pass.
- In demo mode (placeholder `ANTHROPIC_API_KEY`): `/chat` renders the
  page, lists materials, accepts a question, returns the canned
  demo response, UI shows the "AI demo mode" banner.
- With a real `ANTHROPIC_API_KEY`: `/chat` streams a real Sonnet 4.6
  response grounded in the selected material with a citation.
- Cross-user material access: a request with a `materialId` belonging
  to another user returns a "material not found" answer (the DAL's
  isolation rule), never any cross-user content.
- `@socratic-tone-reviewer` invoked on the diff returns APPROVE.
- `@graph-shape-reviewer` invoked on the diff returns APPROVE.
- `@schema-boundary-reviewer` invoked on the diff returns APPROVE.
