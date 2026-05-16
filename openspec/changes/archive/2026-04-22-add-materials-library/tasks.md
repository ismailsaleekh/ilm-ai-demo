## 1. Schema

- [x] 1.1 Add `collections` and `materials` tables to `lib/db/schema.ts`
      (protected path — edit carries a `// human-approved:` marker), with
      per-material metadata: filename, byte size, MIME type, storage key,
      kind (`file`/`pasted`), owning user, optional collection.
- [x] 1.2 Write migration `lib/db/migrations/0002_materials_library.sql`
      creating both tables, their FKs (`ON DELETE cascade`), and indexes.

## 2. Storage layer

- [x] 2.1 Add dependency: `file-type` (magic-byte detection).
- [x] 2.2 Implement `lib/storage/s3.ts` — the AWS SDK v3 S3 client pointed at
      the configured endpoint (MinIO local, R2/S3 prod).
- [x] 2.3 Implement `lib/storage/keys.ts` — UUID object keys
      `users/<userId>/<materialUUID>`; never a user-supplied filename.
- [x] 2.4 Implement `lib/storage/presign.ts` — `buildUploadUrl`: a presigned
      POST with `content-length-range` (1 byte – 25 MB) and an exact
      `Content-Type` condition; plus a short-lived presigned GET helper.
- [x] 2.5 Implement `lib/storage/validate.ts` — magic-byte validation of the
      real uploaded bytes via `file-type`; the MIME allowlist is pdf, docx,
      text/plain; the client Content-Type header is never trusted.

## 3. Data Access Layer

- [x] 3.1 Implement `lib/dal/collections.ts` — full CRUD on collections,
      every function scoped by the session `userId`; cross-user access
      returns null.
- [x] 3.2 Implement `lib/dal/materials.ts` — full CRUD on materials, every
      query scoped by `userId`; a material owned by another user resolves to
      null so the route returns 404.

## 4. Routes & UI

- [x] 4.1 Implement `app/api/uploads/presign/route.ts` — validates the
      requested MIME against the allowlist and returns a presigned POST.
- [x] 4.2 Build `app/(app)/library/page.tsx` — the library index: collections
      and uncollected materials, upload + paste-text + create-collection.
- [x] 4.3 Build `app/(app)/library/[collectionId]/page.tsx` — a single
      collection's materials, with rename/delete.
- [x] 4.4 Add the server actions for upload finalization, pasted-text
      materials, downloads (presigned GET after an ownership check), and
      material/collection CRUD.

## 5. Claude harness

- [x] 5.1 Add the `file-upload-security-reviewer` sub-agent
      (`.claude/agents/file-upload-security-reviewer.md`).
- [x] 5.2 Add the `upload-handling` project skill
      (`.claude/skills/upload-handling/SKILL.md` +
      `references/presign-policy.md`).

## 6. Tests

- [x] 6.1 Write `tests/unit/validate.test.ts` — DB-free golden-files test:
      real PDF / DOCX / TXT bytes plus a spoofed-extension file; assert the
      magic-byte check accepts the genuine files and rejects the spoof.
- [x] 6.2 Write `tests/e2e/materials.spec.ts` — Playwright: a spoofed-type
      upload is rejected; a cross-user download GET returns 404.

## 7. Verification

- [x] 7.1 Run `file-upload-security-reviewer` against the storage and upload
      code; resolve all findings.
- [x] 7.2 Run `dal-isolation-reviewer` against `lib/dal/materials.ts` and
      `lib/dal/collections.ts`.
- [x] 7.3 Confirm `pnpm typecheck`, `pnpm lint`, `pnpm format:check`,
      `pnpm test:unit`, and `pnpm build` all pass; confirm `openspec
      validate` is clean.
