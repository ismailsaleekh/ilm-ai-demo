# Presigned-upload policy — threat model & verification checklist

This reference backs the `upload-handling` skill. It explains *why* each
upload convention exists and gives a concrete checklist the
`file-upload-security-reviewer` sub-agent (and any human reviewer) works
through.

## Threat model

User file uploads are an untrusted input channel reaching object storage.
The realistic threats are:

1. **Resource exhaustion** — a client uploads a multi-gigabyte file and fills
   the bucket or the request pipeline.
2. **Type spoofing** — a client uploads an executable, script, or HTML page
   renamed to `report.pdf`, or sends a misleading `Content-Type` header,
   hoping the app trusts the extension or the header.
3. **Path traversal / key collision** — a user-supplied filename like
   `../../other-user/secret` or a duplicate name is used to build the
   storage key, letting an attacker overwrite or address another object.
4. **Cross-user access** — a user guesses or enumerates another user's
   object key or material id and downloads their file.
5. **Public exposure** — the bucket has a public-read policy, so any object
   URL is world-readable.

## How the conventions close each threat

| Threat | Control |
|---|---|
| Resource exhaustion | Presigned **POST** with a `content-length-range` condition (≤ 25 MB). A presigned PUT cannot constrain the body — that is why PUT is banned. The 25 MB ceiling is also re-checked server-side. |
| Type spoofing | The POST policy pins `Content-Type`, AND the real bytes are magic-byte validated with the `file-type` package after the upload lands. The client `Content-Type` header is never trusted on its own. |
| Path traversal / key collision | Object keys are server-minted UUIDs: `users/<userId>/<materialUUID>`. The user-supplied filename is stored only as DB metadata; it never reaches the key. |
| Cross-user access | The bucket is private. Downloads go through a server action that loads the material via the DAL (scoped by `session.userId`); a material owned by someone else resolves to `null` → 404. Only then is a short-lived presigned GET minted. |
| Public exposure | No public-read bucket policy. Every read is a time-limited (5-minute) presigned GET. |

## Why presigned POST, not PUT

A presigned **PUT** URL authorizes a single `PUT` to one key — but it cannot
attach a *policy*. The size and content-type of the body are whatever the
client sends. A presigned **POST** carries a base64-encoded policy document
that S3 validates server-side before accepting the object:

- `["content-length-range", 1, 26214400]` — rejects empty and oversized
  uploads (1 byte – 25 MB).
- `["eq", "$Content-Type", "<mime>"]` — the upload's Content-Type must match
  exactly.

This is enforced by S3 itself, so it holds even though the browser uploads
directly to storage without the app server in the path.

## Magic-byte validation

`Content-Type` in the POST policy is still *client-asserted* — a caller can
request a presigned POST for `application/pdf` and then upload anything. So
after the object lands the server fetches it and runs `file-type`
magic-byte detection on the real bytes:

- PDF and `.docx` have reliable magic signatures and are matched directly.
- Plain text has **no** signature; it is accepted only when `file-type`
  cannot identify the bytes AND the bytes contain no NUL byte (a near-certain
  sign of a binary file masquerading as text).
- Anything else — including a recognized but disallowed type such as an
  executable — is rejected and the stray object is deleted from storage.

## Verification checklist

A change touching upload code is acceptable only when every item holds:

- [ ] Uploads use `createPresignedPost` (POST) — there is no presigned PUT.
- [ ] The POST policy has a `content-length-range` condition ≤ 25 MB.
- [ ] The POST policy has an exact `Content-Type` (`eq`) condition.
- [ ] Uploaded bytes are magic-byte validated with `file-type` before the
      material is persisted.
- [ ] The MIME allowlist is exactly pdf / docx / text-plain.
- [ ] Object keys are UUIDs of the form `users/<userId>/<materialUUID>`.
- [ ] No user-supplied filename is ever used to build a storage key.
- [ ] The bucket has no public-read policy.
- [ ] Downloads check `session.userId` against the material owner and return
      404 (not 403) on a cross-user miss.
- [ ] Download URLs are presigned GETs with a short (≤ 5-minute) expiry and
      `Content-Disposition: attachment`.
