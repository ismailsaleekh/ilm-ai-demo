# Capability: materials-library — delta for `add-material-text-extraction`

## ADDED Requirements

### Requirement: Text extraction on upload

When a material is created (uploaded file or pasted text), the system
MUST attempt to extract its plain text into `materials.extracted_text`,
using the VALIDATED content type (never the client-claimed header).
Extraction MUST be best-effort and MUST NOT fail the upload.

#### Scenario: A text-bearing file is uploaded

- GIVEN a user uploads a `.txt`, a text-layer `.pdf`, or a `.docx`
- WHEN `finalizeUpload` runs after magic-byte validation
- THEN `extractText(bytes, verdict.contentType)` is called on the
  validated bytes, AND the resulting text is stored in
  `materials.extracted_text` (normalized and capped at
  `MAX_EXTRACTED_CHARS`)

#### Scenario: Text is pasted

- WHEN `savePastedText` runs
- THEN the pasted content itself is normalized, capped, and stored in
  `materials.extracted_text` (no parsing step)

#### Scenario: A file has no extractable text or fails to parse

- GIVEN an image-only/scanned PDF, an encrypted PDF, or a corrupt file
- WHEN extraction runs
- THEN `extractText` returns null, `materials.extracted_text` is NULL,
  AND the upload still SUCCEEDS (no error surfaced to the user)

#### Scenario: Extraction is bounded

- WHEN a material's extractable text exceeds `MAX_EXTRACTED_CHARS`
- THEN the stored `extracted_text` is truncated to `MAX_EXTRACTED_CHARS`
  (bounding both the DB row and downstream prompt token cost)

### Requirement: Extraction is deterministic, not retrieval

Text extraction MUST be deterministic parsing only (UTF-8 decode, `unpdf`
for PDF, `mammoth` for .docx). It MUST NOT invoke an LLM, perform
chunking/embedding, or make a network call. (Retrieval/RAG is out of
scope.)
