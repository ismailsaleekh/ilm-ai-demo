// Magic-byte validation for uploaded materials.
//
// The Content-Type header a browser sends is client-supplied and trivially
// spoofed — a caller can request a presigned POST for `application/pdf` and
// then upload a renamed executable. So after an object lands in storage we
// inspect its REAL bytes and decide whether they match an allowed type.
//
// PDF and .docx have reliable magic signatures, detected by the `file-type`
// package. Plain text has NO magic signature, so it is accepted only when
// `file-type` cannot identify the bytes AND the bytes look textual (no NUL
// byte — real binaries almost always contain a NUL byte early on).
//
// This module is intentionally pure and dependency-light at its edges: it
// takes raw bytes in and returns a verdict, so `tests/unit/validate.test.ts`
// can exercise it against golden byte fixtures with no database and no
// network — keeping `pnpm test:unit` DB-free.

import { fileTypeFromBuffer } from "file-type";

/** The MIME types a material is allowed to be. */
export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

const ALLOWED = new Set<string>(ALLOWED_MIME_TYPES);

/** The outcome of validating an uploaded object's bytes. */
export type ValidationResult =
  | { ok: true; contentType: AllowedMimeType }
  | { ok: false; reason: string };

/**
 * A .docx file is a ZIP archive, so `file-type` reports it as
 * `application/zip` (or the generic `application/x-cfb` for legacy Office).
 * `file-type` 22 has a dedicated docx sniffer that returns the long
 * OpenXML MIME directly; we accept either signal.
 */
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Validate the real bytes of an uploaded object against the MIME allowlist.
 *
 * @param bytes        the object's actual content
 * @param declaredMime the Content-Type the client claimed — used ONLY to
 *                     decide whether a no-signature file may be treated as
 *                     plain text; never trusted on its own.
 */
export async function validateUploadBytes(
  bytes: Uint8Array,
  declaredMime: string,
): Promise<ValidationResult> {
  if (bytes.byteLength === 0) {
    return { ok: false, reason: "empty file" };
  }

  const detected = await fileTypeFromBuffer(bytes);

  // ── Binary file with a recognizable signature ──
  if (detected) {
    if (detected.mime === "application/pdf") {
      return { ok: true, contentType: "application/pdf" };
    }
    // .docx is a ZIP container; file-type 22 may report the OpenXML MIME
    // directly, or the generic zip MIME.
    if (detected.mime === DOCX_MIME) {
      return { ok: true, contentType: DOCX_MIME };
    }
    if (detected.mime === "application/zip" && declaredMime === DOCX_MIME) {
      return { ok: true, contentType: DOCX_MIME };
    }
    // A recognized type that is NOT on the allowlist — e.g. an executable
    // (`application/x-msdownload`) renamed to `.pdf`. Reject the spoof.
    return {
      ok: false,
      reason: `file content is ${detected.mime}, which is not an allowed type`,
    };
  }

  // ── No magic signature: the only allowed no-signature type is plain text ──
  if (looksLikeText(bytes)) {
    return { ok: true, contentType: "text/plain" };
  }

  return {
    ok: false,
    reason: "file content could not be identified as PDF, Word, or plain text",
  };
}

/**
 * Heuristic: bytes are plain text if they contain no NUL byte. A NUL byte in
 * the first chunk is a near-certain sign of a binary file masquerading as
 * text. We sample the leading 8 KiB — enough to catch any binary header.
 */
function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 8192);
  for (const byte of sample) {
    if (byte === 0) return false;
  }
  return true;
}

/** Type guard: is `mime` a member of the upload allowlist? */
export function isAllowedMimeType(mime: string): mime is AllowedMimeType {
  return ALLOWED.has(mime);
}
