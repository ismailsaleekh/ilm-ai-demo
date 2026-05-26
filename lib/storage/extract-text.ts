// Plain-text extraction from uploaded material bytes.
//
// This is the step that fills `materials.extracted_text` — the column the
// AI orchestration layer (lib/ai/) reads to ground companion answers,
// quizzes, plans, and gap reports in the learner's actual content.
//
// It is NOT retrieval / RAG: there is no chunking, embedding, or vector
// search here. It is deterministic parsing — uploaded file → plain text —
// run once at upload time. No LLM, no tokens, no network.
//
// Supported types mirror the upload allowlist (lib/storage/validate.ts):
//   text/plain  → decode UTF-8
//   application/pdf → unpdf (serverless pdf.js; no native deps)
//   .docx (OpenXML) → mammoth raw-text extraction
//
// CONTRACT: this function NEVER throws. Extraction is best-effort — a
// parse failure, an encrypted PDF, or a scanned (image-only) PDF returns
// `null`, and the upload still succeeds with `extracted_text = NULL`. The
// AI layer already treats null as "no content to ground in" (the
// companion gate, the quiz "couldn't generate" path), so a material
// without extractable text degrades gracefully rather than breaking the
// upload.

import { extractText as extractPdfText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";

const PDF_MIME = "application/pdf";
const TEXT_MIME = "text/plain";
const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Upper bound on stored extracted text. Bounds the DB row size AND the
 * downstream token cost (every agent that grounds in a material reads
 * this text into its context). 100k chars ≈ 25k tokens — comfortably
 * within every model's window while capping a pathological 25 MB upload
 * from dumping megabytes of text into a prompt.
 */
export const MAX_EXTRACTED_CHARS = 100_000;

/**
 * Normalize and cap extracted text:
 *   - CRLF → LF
 *   - collapse 3+ blank lines to 2 (parsers love spurious blank lines)
 *   - trim
 *   - truncate to MAX_EXTRACTED_CHARS
 *
 * Exported so the pasted-text path can apply the identical cap to content
 * it already has in hand (no parsing needed there).
 */
export function normalizeExtracted(text: string): string {
  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return normalized.length > MAX_EXTRACTED_CHARS
    ? normalized.slice(0, MAX_EXTRACTED_CHARS)
    : normalized;
}

/**
 * Extract plain text from a material's bytes by content type.
 *
 * @param bytes        the material's actual content (already magic-byte
 *                     validated by the caller)
 * @param contentType  the VALIDATED content type (one of the upload
 *                     allowlist), not the client-claimed header
 * @returns the normalized, capped text — or `null` when the type is
 *          unsupported, the content has no extractable text, or parsing
 *          fails. NEVER throws.
 */
export async function extractText(
  bytes: Uint8Array,
  contentType: string,
): Promise<string | null> {
  try {
    let raw: string;
    switch (contentType) {
      case TEXT_MIME:
        raw = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
        break;
      case PDF_MIME: {
        const pdf = await getDocumentProxy(bytes);
        const { text } = await extractPdfText(pdf, { mergePages: true });
        raw = text;
        break;
      }
      case DOCX_MIME: {
        // mammoth needs a Node Buffer; Buffer.from wraps the Uint8Array
        // without copying the underlying bytes.
        const { value } = await mammoth.extractRawText({
          buffer: Buffer.from(bytes),
        });
        raw = value;
        break;
      }
      default:
        return null;
    }

    const out = normalizeExtracted(raw);
    return out.length > 0 ? out : null;
  } catch (err) {
    // Best-effort: a failed extraction must not fail the upload.
    console.error("[extract-text] extraction failed", {
      contentType,
      bytes: bytes.byteLength,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
