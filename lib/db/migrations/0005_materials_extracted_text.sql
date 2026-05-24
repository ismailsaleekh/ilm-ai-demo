-- Migration 0005 — add `extracted_text` to `materials`.
--
-- Origin: openspec/changes/archive/2026-05-15-add-ai-scaffold/.
--
-- The `extracted_text` column carries the plain-text extraction of the
-- material's content. It is populated separately (e.g., at upload time
-- or by a background worker). AI agents read this column via the
-- `read_material` tool to ground answers without a retrieval pipeline.
--
-- The column is NULLABLE so:
--   - Pre-existing materials remain valid with NULL.
--   - Materials uploaded before extraction has been wired up remain
--     valid with NULL.
--   - The `read_material` tool detects NULL and reports
--     "no extracted text yet" rather than fabricating content.

ALTER TABLE "materials"
  ADD COLUMN "extracted_text" text;

-- No backfill — legacy rows remain NULL.
-- No index — read access is keyed by `(user_id, id)`, which is already
-- covered by the materials primary key + the userId FK index.
