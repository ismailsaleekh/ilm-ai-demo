## Context

`materials-library` is the second capability shipped to Ilm AI, built on the
`user-auth` identity and the Data Access Layer pattern established in C1. It
is the first capability that writes user content to object storage, so it
introduces the project's upload-security model.

A design document is warranted because this change adds a new external
dependency (`file-type`), a security-sensitive surface (untrusted file
uploads, a presigned-POST policy, public-internet-reachable storage URLs), a
new data model (`collections`, `materials`), and a cross-cutting convention
(the upload-handling rules) that any later upload path must follow.

Constraints from `openspec/config.yaml`: Drizzle ORM; `lib/dal/` scopes every
query by `session.userId`; S3-compatible storage (MinIO local, R2/S3 prod);
unit tests stay DB-free so the Stop hook can run them anywhere.

## Goals / Non-Goals

**Goals:**
- Upload PDF / Word (.docx) / plain-text files and pasted text to a private
  S3-compatible bucket.
- A presigned-POST upload policy that S3 enforces server-side: size ceiling
  and exact Content-Type.
- Magic-byte validation of the real uploaded bytes — never trust the
  client-supplied Content-Type.
- UUID object keys; the user filename is metadata only, never in the key.
- User-named collections and full CRUD on materials and collections.
- Extend the DAL-isolation pattern: cross-user access returns 404.
- Capture the conventions as a reusable `upload-handling` skill.

**Non-Goals:**
- Content processing, chunking, embedding — the students' capstone work.
- Free-tier upload caps — that belongs to the `subscriptions` change (C3).
- In-app file preview / rendering.
- Deep malware scanning beyond type validation.

## Decisions

**Presigned POST, never presigned PUT.**
A presigned PUT URL cannot constrain the request body — a client could upload
a 5 GB file or any Content-Type. `createPresignedPost` attaches a policy
document that S3 validates server-side: a `content-length-range` condition
caps the object at 25 MB (and requires ≥ 1 byte), and an
`["eq", "$Content-Type", mime]` condition pins the declared type. The browser
uploads directly to S3 with the returned fields — the app server never
proxies file bytes.

**Magic-byte validation after upload (`file-type`).**
The `Content-Type` in the POST policy is still client-asserted: a caller can
request a presigned POST for `application/pdf` and then upload a renamed
executable. So after the object lands, the server fetches it and runs
`file-type` magic-byte detection on the real bytes. Plain text has no magic
signature, so `text/plain` is accepted when `file-type` returns `undefined`
**and** the bytes contain no NUL byte (a binary-content heuristic). Anything
whose detected type is not in the allowlist is rejected and the stray object
deleted. This logic lives in `lib/storage/validate.ts` and is unit-tested
with golden files — including a spoofed `.pdf` carrying an executable (`MZ`)
header — with no database or network.

**UUID object keys, private bucket.**
Object keys are server-minted UUIDs: `users/<userId>/<materialUUID>`. A
user-supplied filename never reaches the key — that removes path-traversal,
overwrite, and key-guessing risks, and the `userId` prefix makes per-user
listing and cleanup trivial. The original filename is kept only as
`materials.filename` metadata. The bucket has no public read policy;
downloads are served through a server action that verifies ownership and
returns a short-lived (5-minute) presigned GET with
`Content-Disposition: attachment`.

**Pasted text is a first-class upload.**
Pasted text content is written to storage as a `text/plain` object through
the same path as an uploaded `.txt` file, so there is exactly one storage and
metadata code path. The `materials.kind` column records `file` vs `pasted`.

**Data Access Layer (`lib/dal/materials.ts`, `lib/dal/collections.ts`).**
Following C1: every exported function takes `userId` as its first argument,
sourced from the Auth.js session, never from request input. Every read /
update / delete query filters by `userId` in the `WHERE` clause; a material
query additionally joins on ownership so a guessed `materialId` belonging to
another user resolves to `null`. A `null` return becomes a 404 at the route,
so existence is not leaked. This keeps the surface the
`dal-isolation-reviewer` and `file-upload-security-reviewer` sub-agents audit
small and consistent.

**DB-free unit tests.**
`validate.test.ts` exercises only the pure magic-byte logic against
in-repo golden byte fixtures — real PDF / DOCX / TXT bytes plus a
spoofed-extension file — so `pnpm test:unit` (the Stop-hook gate) needs no
Postgres and no MinIO. The real end-to-end upload + cross-user-download path
is covered by the Playwright e2e test.

## Risks / Trade-offs

- [`text/plain` has no magic signature, so detection is heuristic] →
  Mitigation: accept `text/plain` only when `file-type` returns `undefined`
  AND the bytes contain no NUL byte; a binary masquerading as text is caught
  because real binaries almost always contain NUL bytes early.
- [A client can request a presigned POST for a type it does not intend to
  upload] → Mitigation: the POST policy pins Content-Type, and post-upload
  magic-byte validation rejects a mismatch and deletes the object.
- [Presigned GET URLs are unauthenticated once issued] → Mitigation: 5-minute
  expiry and they are only ever minted after a server-side ownership check.
- [Mocking the `db` client could drift from real Drizzle behavior] →
  Mitigation: the Playwright e2e test covers the real storage + DB path.

## Migration Plan

- Apply migration `lib/db/migrations/0002_materials_library.sql` (creates
  `collections` and `materials`, both with a `user_id` FK to `users` and
  `ON DELETE cascade`).
- Provision the private bucket named by `S3_BUCKET` (MinIO locally; R2/S3 in
  prod). No public-read policy.
- No production data exists pre-launch, so no backfill is required.
- Rollback: drop the two tables and remove the storage/library code. See
  `proposal.md` "Rollback plan".

## Open Questions

- None blocking. Free-tier upload caps are intentionally deferred to the
  `subscriptions` change and tracked in the proposal's "Out of scope" list.
