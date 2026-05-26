# materials-library Specification

## Purpose
The materials-library capability gives each user a personal library for their
learning materials. It covers uploading PDF, Word (.docx), and plain-text
files — and pasting text directly — into private S3-compatible object
storage, organizing materials into user-named collections, and full CRUD on
both materials and collections. It also defines the project's upload-security
model: presigned POST uploads with a size + Content-Type policy, magic-byte
validation of the real uploaded bytes, server-minted UUID object keys, a
private bucket, and short-lived presigned downloads. Like every capability it
builds on the user-auth identity and enforces per-user isolation through the
Data Access Layer — cross-user access returns 404.

## Requirements
### Requirement: Material Upload
The system MUST allow an authenticated user to add a learning material to
their library by uploading a PDF, a Word document (.docx), or a plain-text
file, or by pasting text content directly. Pasted text MUST be stored as a
`text/plain` object through the same storage path as an uploaded text file.

#### Scenario: Upload an allowed file type
- WHEN an authenticated user uploads a PDF, .docx, or plain-text file within
  the size limit
- THEN the object is stored in S3-compatible storage and a Material row is
  created recording its filename, byte size, MIME type, owner, and storage key

#### Scenario: Paste text content
- WHEN an authenticated user submits pasted text content
- THEN the text is written to storage as a `text/plain` object and a Material
  row with kind `pasted` is created for the session user

### Requirement: Presigned POST Upload Policy
The system MUST issue uploads as presigned **POST** requests, never presigned
PUT. The POST policy MUST include a `content-length-range` condition capping
the object at 25 MB, and an exact `Content-Type` condition pinning the
declared MIME type, so that S3 enforces both server-side.

#### Scenario: Oversized upload is rejected by the policy
- WHEN a client attempts to upload a file larger than 25 MB using a presigned
  POST issued by the system
- THEN S3 rejects the upload because the object exceeds the
  `content-length-range` condition

#### Scenario: Content-Type is pinned by the policy
- WHEN a client uploads with a Content-Type different from the one the
  presigned POST was issued for
- THEN S3 rejects the upload because the `Content-Type` condition does not match

### Requirement: Magic-Byte Validation
The system MUST validate the actual bytes of every uploaded object using
magic-byte detection (the `file-type` package) before the material is
considered valid. The client-supplied Content-Type header MUST NOT be
trusted. A material whose real content does not match an allowed type
(application/pdf, the .docx type, or text/plain) MUST be rejected and its
stray object removed from storage.

#### Scenario: Spoofed file extension is rejected
- WHEN a file is uploaded that declares an allowed type but whose real bytes
  are a different format (for example an executable renamed to `.pdf`)
- THEN magic-byte validation detects the mismatch, the material is rejected,
  and the uploaded object is deleted from storage

#### Scenario: Genuine file passes validation
- WHEN a file is uploaded whose real bytes match an allowed type
- THEN magic-byte validation passes and the Material row is finalized

### Requirement: UUID Object Keys And Private Storage
Object storage keys MUST be server-generated UUIDs in the form
`users/<userId>/<materialUUID>`; a user-supplied filename MUST NOT appear in
the storage key. The storage bucket MUST be private — it MUST NOT have a
public-read policy. The original filename MAY be kept only as database
metadata.

#### Scenario: Key is a UUID, not the filename
- WHEN a material is uploaded with the filename `my report.pdf`
- THEN the storage key is `users/<userId>/<uuid>` and the filename `my
  report.pdf` is recorded only as Material metadata

#### Scenario: Download requires an ownership check and a short-lived URL
- WHEN an authenticated user requests a download of a material they own
- THEN the system verifies the material's owner equals the session userId and
  returns a presigned GET URL valid for no more than 5 minutes

### Requirement: User-Named Collections
The system MUST allow an authenticated user to organize materials into
collections they name themselves (not preset categories), and MUST support
full create, view, rename, and delete operations on those collections. A
material MAY belong to at most one collection or to none.

#### Scenario: Create a named collection
- WHEN an authenticated user creates a collection with a chosen name
- THEN a Collection row owned by the session user is created with that name

#### Scenario: Move a material into a collection
- WHEN a user assigns one of their materials to one of their collections
- THEN the material's collection reference is updated to that collection

### Requirement: Material And Collection CRUD
The system MUST support full create, view, rename/replace, and delete
operations on materials and collections. Deleting a material MUST remove its
stored object; deleting a collection MUST NOT delete the materials it
contained — those materials become uncollected.

#### Scenario: Delete a material
- WHEN a user deletes one of their materials
- THEN the Material row is removed and its object is deleted from storage

#### Scenario: Delete a collection keeps its materials
- WHEN a user deletes one of their collections
- THEN the Collection row is removed and the materials it contained remain in
  the library as uncollected materials

### Requirement: Per-User Materials Isolation
All data-access functions for materials and collections in `lib/dal/` MUST
require a `userId` parameter sourced from the session, never from request
input. Every query MUST be scoped by that `userId`. Access to a material or
collection owned by another user MUST return 404 (not 403) so existence is
not leaked.

#### Scenario: Owner reads their own material
- WHEN a materials DAL function is called with the userId of the material's
  owner
- THEN the material is returned

#### Scenario: Cross-user access is denied as not-found
- WHEN a materials or collections DAL function is called with a userId that
  does not own the requested row
- THEN the function returns null and the route responds 404, never 403


### Requirement: Text extraction on upload
When a material is created (uploaded file or pasted text), the system MUST
attempt to extract its plain text into `materials.extracted_text`, using the
VALIDATED content type (never the client-claimed header). Extraction is
deterministic parsing only (UTF-8 decode, `unpdf` for PDF, `mammoth` for
.docx) — no LLM, no chunking/embedding, no network. It MUST be best-effort:
an unsupported type, a no-text document, or a parse failure yields a NULL
`extracted_text` and the upload still SUCCEEDS. Stored text is normalized
and capped at `MAX_EXTRACTED_CHARS` to bound both the row and downstream
prompt token cost.

(Added by change `2026-05-25-add-material-text-extraction`. This is the
deferred population step promised when `add-ai-scaffold` introduced the
`extracted_text` column.)

#### Scenario: A text-bearing file is uploaded
- WHEN `finalizeUpload` runs after magic-byte validation on a `.txt`,
  text-layer `.pdf`, or `.docx`
- THEN `extractText(bytes, verdict.contentType)` runs on the validated bytes
  and the normalized, capped result is stored in `materials.extracted_text`

#### Scenario: A file has no extractable text or fails to parse
- GIVEN a scanned/image-only PDF, an encrypted PDF, or a corrupt file
- THEN extraction returns null, `extracted_text` is NULL, and the upload
  still succeeds with no error surfaced
