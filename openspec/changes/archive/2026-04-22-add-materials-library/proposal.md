# Proposal: add-materials-library

## Intent
Give each signed-in user a personal library where they can upload learning
materials (PDF, Word, plain text, or pasted text) and organize them into
their own named collections — the raw-file backbone the rest of Ilm AI's
learning features will build on.

## Scope
**In scope:**
- Upload PDF / Word (.docx) / plain-text files, and pasted text content
- Files stored in S3-compatible object storage (MinIO local, R2/S3 prod)
- Presigned POST uploads with a size + Content-Type policy (never PUT)
- Magic-byte validation of the uploaded bytes via the `file-type` package
- UUID object keys (`users/<userId>/<materialUUID>`), private bucket
- User-named collections; full CRUD on materials and collections
- Per-material metadata: filename, size, MIME type, upload date, owner,
  collection
- DAL isolation: `lib/dal/materials.ts` + `collections.ts`, every query
  scoped by the session userId; cross-user access returns 404

**Out of scope:**
- Content processing, chunking, embedding, or any AI feature (the students'
  capstone work — explicitly excluded)
- Free-tier upload caps (belongs to the `subscriptions` change)
- File preview / in-app rendering of material contents
- Virus scanning beyond magic-byte type validation

## Approach
- AWS SDK v3 S3 client (`@aws-sdk/client-s3`) pointed at the configured
  S3 endpoint; works unchanged against MinIO and prod S3/R2.
- `createPresignedPost` (`@aws-sdk/s3-presigned-post`) with a
  `content-length-range` condition (1 byte – 25 MB) and an exact
  `Content-Type` condition — S3 enforces the policy server-side.
- After the browser uploads, the app fetches the object and runs
  `file-type` magic-byte detection; a material whose real bytes do not
  match an allowed type is rejected and the stray object deleted.
- Object keys are server-minted UUIDs; the user-supplied filename is kept
  only as DB metadata, never in the key or the bucket path.
- Downloads go through a server action that checks `session.userId ===
  material.ownerUserId`, then returns a 5-minute presigned GET.
- Follows the C1 DAL pattern exactly: `userId` first argument, sourced from
  the session, cross-user miss returns `null` → route responds 404.

## Rollback plan
- Drop tables: `materials`, `collections`.
- Remove `lib/storage/`, `lib/dal/materials.ts`, `lib/dal/collections.ts`,
  the `app/(app)/library/` pages, and `app/api/uploads/presign/route.ts`.
- Objects already in the bucket can be left or purged by prefix; no
  production data exists pre-launch, so there is no data-loss risk.

## Why
A learning-materials manager is meaningless without a place to put the
materials. This is feature two of four and the first capability that writes
user content to object storage, so it also establishes the project's
upload-security conventions — presigned POST, magic-byte validation, UUID
keys, private bucket — that any later upload path must follow. Those
conventions are captured as a reusable `upload-handling` skill so every
future session inherits them.

## What Changes
- Add the AWS SDK v3 S3 client wiring in `lib/storage/s3.ts` (already-pinned
  `@aws-sdk/client-s3`, `@aws-sdk/s3-presigned-post`,
  `@aws-sdk/s3-request-presigner`).
- Add `lib/storage/presign.ts` — `buildUploadUrl`, a presigned **POST** with
  `content-length-range` (≤ 25 MB) and an exact `Content-Type` condition.
- Add `lib/storage/validate.ts` — magic-byte validation via the new
  `file-type` dependency; the client Content-Type header is never trusted.
- Add `lib/storage/keys.ts` — UUID object keys `users/<userId>/<uuid>`.
- Add the `collections` and `materials` tables to the Drizzle schema, plus
  migration `0002_materials_library.sql` (both protected paths — the edits
  carry `// human-approved:` markers).
- Add `lib/dal/materials.ts` and `lib/dal/collections.ts` — every function
  takes a `userId` from the session; cross-user access returns 404.
- Add `app/api/uploads/presign/route.ts` — issues the presigned POST.
- Add the `app/(app)/library/` pages (library index + per-collection view).
- Add the `file-upload-security-reviewer` review sub-agent.
- Add the `upload-handling` project skill (`.claude/skills/upload-handling/`)
  encoding the upload conventions.

## Capabilities

### New Capabilities
- `materials-library`: per-user upload of PDF / Word / text / pasted-text
  materials into private S3-compatible storage, user-named collections,
  full CRUD on materials and collections, and the upload-security model
  (presigned POST, magic-byte validation, UUID keys, private bucket).

### Modified Capabilities
<!-- None — materials-library is a new capability built on user-auth's
     identity and DAL-isolation pattern, but does not modify it. -->

## Impact
- **New dependencies:** `file-type` (magic-byte detection). The AWS SDK v3
  S3 packages are already pinned in `package.json`.
- **Database:** new tables `collections`, `materials`; migration
  `lib/db/migrations/0002_materials_library.sql`.
- **Storage:** a private S3-compatible bucket (`S3_BUCKET`); objects keyed
  `users/<userId>/<materialUUID>`.
- **Routing:** new `(app)/library` pages; `app/api/uploads/presign` route.
- **Code:** new `lib/storage/`; `lib/dal/` gains `materials.ts` and
  `collections.ts`; `lib/db/schema.ts` extended (a protected path — the edit
  carries a `// human-approved:` marker).
- **Environment:** `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`,
  `S3_SECRET_ACCESS_KEY`, `S3_BUCKET` (already present in `.env.example`).
