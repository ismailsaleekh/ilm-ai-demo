---
name: upload-handling
description: Project conventions for handling user file uploads — presigned POST,
  magic-byte validation, UUID keys, MIME allowlist. Use when implementing or
  modifying any file-upload code path.
user-invocable: false
paths: lib/storage/**, app/api/uploads/**
---

## Upload conventions for this project

1. **Always use presigned POST, never presigned PUT.** PUT cannot enforce
   file size; POST policy conditions are validated server-side by S3.

2. **Allowed MIME types:** application/pdf, application/vnd.openxmlformats-officedocument.wordprocessingml.document, text/plain.

3. **Max file size:** 25 MB. Enforce in the POST policy AND server-side.

4. **Magic-byte validation is REQUIRED after upload.** Content-Type header
   is client-supplied and trivially spoofed. Validate the actual file bytes
   using the `file-type` package.

5. **Object keys are UUIDs, NEVER user-supplied filenames.** Format:
   `users/<userId>/<materialUUID>`. Keep original filename in DB metadata only.

6. **Bucket is private.** Serve downloads through a server-action that
   verifies session.userId matches material.ownerUserId, then returns a
   short-lived (5-min) presigned GET. Set Content-Disposition: attachment.

## Why this matters

See `references/presign-policy.md` for the threat model and verification
checklist.
