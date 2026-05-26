# Tasks: add-material-text-extraction

- [x] 1.1 Add deps `unpdf` (1.6.2), `mammoth` (1.12.0), pinned
- [x] 2.1 `lib/storage/extract-text.ts` — extractText + normalizeExtracted + cap
- [x] 3.1 `lib/dal/materials.ts` — `extractedText` on NewMaterialInput + insert
- [x] 4.1 `actions.ts finalizeUpload` — extract from validated bytes
- [x] 4.2 `actions.ts savePastedText` — normalize+cap pasted content
- [x] 5.1 Text-bearing PDF fixture `tests/unit/fixtures/sample-text.pdf`
- [x] 5.2 `tests/unit/extract-text.test.ts` — real fixtures, happy + graceful + cap
- [x] 6.1 Sub-agent `.claude/agents/text-extraction-reviewer.md`
- [x] 7.1 Backfill `scripts/backfill-extracted-text.mjs`
- [x] 8.1 Spec delta → archive; update canonical materials-library spec
- [x] 9.1 `pnpm typecheck && pnpm lint && pnpm test:unit` green
- [x] 9.2 Run backfill against the running DB; confirm features produce output
