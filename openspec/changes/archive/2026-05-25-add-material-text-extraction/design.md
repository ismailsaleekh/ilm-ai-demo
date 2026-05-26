# Design: add-material-text-extraction

## Where extraction hooks in

Both material-creation paths already hold everything extraction needs, so
no new fetch or round-trip is added:

```
finalizeUpload (kind="file"):
   browser → presigned POST → S3
   action: getObjectBytes(key)  ← already fetched for magic-byte validation
           validateUploadBytes(bytes) → verdict.contentType  ← already have
   ★ extractText(bytes, verdict.contentType)   ← NEW, reuses bytes+type
           createMaterial({ ..., extractedText })

savePastedText (kind="pasted"):
   action: content (the pasted string)  ← already have
   ★ normalizeExtracted(content)               ← NEW, no parse needed
           createMaterial({ ..., extractedText })
```

The file path extracts from the **same validated bytes** the magic-byte
check already read — no second download. The pasted path needs no parser
at all; the content is already plain text, so it just gets the same
normalize + cap.

## Library choices

| Type | Library | Why |
|---|---|---|
| text/plain | (none — `TextDecoder`) | trivial |
| application/pdf | `unpdf` 1.6.2 | serverless-first pdf.js wrapper, no native deps, runs in the Node route runtime; `getDocumentProxy` + `extractText({mergePages:true})` |
| .docx | `mammoth` 1.12.0 | the standard pure-JS .docx text extractor; `extractRawText({buffer})` |

Both are pure JS (no `node-gyp` / native build), so they install cleanly
under Node 24 + pnpm and don't complicate the Docker image.

## The never-throw contract

Extraction is **best-effort**. `extractText` wraps every branch in
try/catch and returns `null` on:
- an unsupported content type,
- a no-text document (scanned/image-only PDF → empty string → null),
- any parse failure (corrupt file, encrypted PDF).

A null result is a first-class, gracefully-handled state: the upload
still succeeds, and the AI layer already treats null `extracted_text` as
"no content to ground in" (the companion gate, the quiz "couldn't
generate" path). So a problematic file never breaks the upload and never
breaks an AI feature — it just won't be groundable until re-uploaded in a
supported, text-bearing form.

## The cap

`MAX_EXTRACTED_CHARS = 100_000` (~25k tokens). It bounds two things:
1. **DB row size** — a 25 MB text upload won't store 25 MB in a column.
2. **Downstream token cost** — every agent that grounds in a material
   reads this text into its context. Capping at ~25k tokens keeps a
   single material well within every model's window and keeps prompt
   cost predictable.

Applied uniformly via `normalizeExtracted` to both the parsed file text
and the pasted content.

## Synchronous at upload time (and when that stops being OK)

Extraction runs inline in the server action. For demo-scale materials
(the spec caps uploads at 25 MB; typical study materials are far smaller)
this adds a sub-second parse to an upload that already does an S3 read +
magic-byte check. Acceptable.

At real production scale — large PDFs, high upload concurrency — this
should move to a background job (extract → update row) so the upload
response isn't blocked on parsing. That's a future change; the column and
the `extractText` function are unchanged by that move (only the call site
shifts from the action to a worker). Noted, not built.

## Backfill

`scripts/backfill-extracted-text.mjs` iterates materials with NULL
`extracted_text`, fetches each object's bytes from S3, runs the same
extraction, and updates the row. It is idempotent (only touches NULL
rows) and standalone (raw `pg` + `@aws-sdk/client-s3` + the parsers), so
it runs with plain `node` against the running Postgres + MinIO without
the app's TS build. This makes materials uploaded before this change
groundable too.

## Security notes (reviewed by file-upload-security-reviewer)

- Extraction runs on the **validated** content type, after magic-byte
  validation — a spoofed file is rejected before extraction.
- Extracted text is treated as **data**, never executed. It is stored and
  later placed in an LLM prompt as material content (the companion/quiz
  prompts already frame it as untrusted learner content between explicit
  delimiters).
- The cap prevents a malicious huge upload from ballooning a row or a
  prompt.
- `extractText` never logs the extracted content (only byte length + the
  content type on failure).
