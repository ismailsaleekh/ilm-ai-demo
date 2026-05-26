# Proposal: add-material-text-extraction

## Intent

Populate `materials.extracted_text` at upload time so the AI orchestration
layer (companion, quiz, plan, gap detection) can ground in the learner's
actual material content.

The `extracted_text` column was added in `add-ai-scaffold` (ai-c0) with
population explicitly deferred. The result: every material's
`extracted_text` is NULL, so the quiz generator produces nothing, the
companion always hits its "pick a material" gate, and gap detection has
no content to reason over. This change closes that gap.

**This is NOT RAG.** No chunking, no embeddings, no vector search. It is
deterministic parsing — uploaded file → plain text — run once at upload
time. No LLM, no tokens, no network. (Retrieval remains out of scope for
Session 2.)

## Scope

**In scope:**
- New `lib/storage/extract-text.ts`:
  - `extractText(bytes, contentType): Promise<string | null>` — three
    branches matching the upload allowlist (text/plain → UTF-8 decode;
    application/pdf → `unpdf`; .docx → `mammoth`). NEVER throws; returns
    null on unsupported type, no-text content, or parse failure.
  - `normalizeExtracted(text)` — CRLF→LF, collapse blank lines, trim,
    cap at `MAX_EXTRACTED_CHARS` (100k chars ≈ 25k tokens).
- `lib/dal/materials.ts` — add optional `extractedText` to
  `NewMaterialInput`; write it in `createMaterial`.
- `app/(app)/library/actions.ts`:
  - `finalizeUpload` (file path): extract from the already-validated
    bytes + content type; pass `extractedText` to `createMaterial`.
  - `savePastedText` (pasted path): pasted content IS the text — apply
    the same normalize+cap and store it.
- New deps: `unpdf` (1.6.2), `mammoth` (1.12.0) — both pure-JS, no native
  build, serverless-friendly.
- New sub-agent `.claude/agents/text-extraction-reviewer.md`.
- New test `tests/unit/extract-text.test.ts` against real golden fixtures
  (incl. a new text-bearing `sample-text.pdf`).
- Backfill script `scripts/backfill-extracted-text.mjs` to populate
  `extracted_text` for materials uploaded before this change.

**Out of scope:**
- OCR for image-only / scanned PDFs (would need a vision model — a
  scanned PDF gracefully yields null today).
- Asynchronous / queued extraction for very large files (synchronous at
  upload time is fine for demo-scale materials within the 25 MB cap;
  noted as a future change in design.md).
- Retrieval / embeddings (RAG) — explicitly not Session 2.

## Rollback plan

1. Revert the `createMaterial` call sites in `actions.ts` and the
   `extractedText` field in `lib/dal/materials.ts`.
2. Delete `lib/storage/extract-text.ts`, the sub-agent, the test, and
   `scripts/backfill-extracted-text.mjs`.
3. `pnpm remove unpdf mammoth`.
4. No schema change to roll back — the `extracted_text` column predates
   this change (it stays; rows simply go back to NULL on new uploads).

## Success criteria

- `pnpm typecheck && pnpm lint && pnpm test:unit` all pass.
- Uploading a `.txt`, `.pdf` (with a text layer), or `.docx`, OR pasting
  text, results in a material whose `extracted_text` is populated.
- A no-text PDF (scanned/image-only), an unsupported type, or a corrupt
  file uploads successfully with `extracted_text = NULL` (no error).
- After the backfill, the demo user's existing materials have
  `extracted_text`, so quiz/companion/gap features produce real output.
- `@text-extraction-reviewer`, `@file-upload-security-reviewer`, and
  `@schema-boundary-reviewer` APPROVE.
