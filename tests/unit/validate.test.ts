import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  validateUploadBytes,
  isAllowedMimeType,
  ALLOWED_MIME_TYPES,
} from "@/lib/storage/validate";

// DB-free and network-free: this suite exercises the magic-byte validation
// logic against golden byte fixtures committed in tests/unit/fixtures/. It
// proves the upload-security model's central claim — the REAL bytes decide
// the type, the client-supplied extension or Content-Type never does — so
// `pnpm test:unit` (the Stop-hook gate) needs no Postgres and no MinIO.
//
// Golden files:
//   sample.pdf   — a minimal valid PDF (real %PDF- magic header)
//   sample.docx  — a minimal valid .docx (a real OpenXML ZIP package)
//   sample.txt   — real plain-text bytes (no magic signature)
//   spoofed.pdf  — a Windows PE executable (MZ header) carrying a .pdf NAME

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function fixture(name: string): Uint8Array {
  const path = fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
  return new Uint8Array(readFileSync(path));
}

describe("isAllowedMimeType", () => {
  it("accepts the three allowed types", () => {
    for (const mime of ALLOWED_MIME_TYPES) {
      expect(isAllowedMimeType(mime)).toBe(true);
    }
  });

  it("rejects anything off the allowlist", () => {
    expect(isAllowedMimeType("application/x-msdownload")).toBe(false);
    expect(isAllowedMimeType("image/png")).toBe(false);
    expect(isAllowedMimeType("application/zip")).toBe(false);
  });
});

describe("validateUploadBytes — genuine files pass", () => {
  it("accepts a real PDF by its magic bytes", async () => {
    const result = await validateUploadBytes(fixture("sample.pdf"), "");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.contentType).toBe("application/pdf");
  });

  it("accepts a real .docx by its OpenXML package signature", async () => {
    const result = await validateUploadBytes(fixture("sample.docx"), "");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.contentType).toBe(DOCX_MIME);
  });

  it("accepts real plain text (no magic signature, no NUL bytes)", async () => {
    const result = await validateUploadBytes(fixture("sample.txt"), "");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.contentType).toBe("text/plain");
  });
});

describe("validateUploadBytes — spoofed and bad input are rejected", () => {
  it("rejects an executable that carries a .pdf filename", async () => {
    // The file is NAMED spoofed.pdf and a client could send
    // Content-Type: application/pdf — but the real bytes are a PE executable.
    const result = await validateUploadBytes(
      fixture("spoofed.pdf"),
      "application/pdf",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      // The verdict cites the REAL detected type, not the .pdf claim.
      expect(result.reason).toContain("not an allowed type");
    }
  });

  it("a spoofed PDF claim cannot smuggle a binary through as text", async () => {
    // Even if the client claims text/plain, the PE header contains NUL bytes,
    // so the plain-text heuristic also rejects it — but file-type identifies
    // it as an executable first.
    const result = await validateUploadBytes(
      fixture("spoofed.pdf"),
      "text/plain",
    );
    expect(result.ok).toBe(false);
  });

  it("rejects an empty file", async () => {
    const result = await validateUploadBytes(new Uint8Array(0), "text/plain");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe("empty file");
  });

  it("rejects unidentifiable binary content (NUL bytes, no signature)", async () => {
    // Random-ish bytes with an early NUL and no known magic signature: not a
    // recognized type, and not plain text either.
    const binary = new Uint8Array([0x01, 0x00, 0x02, 0x03, 0xff, 0xfe]);
    const result = await validateUploadBytes(binary, "text/plain");
    expect(result.ok).toBe(false);
  });
});

describe("validateUploadBytes — the client Content-Type is never trusted", () => {
  it("a genuine PDF is accepted regardless of a wrong declared type", async () => {
    // The declared type is deliberately wrong; the real bytes win.
    const result = await validateUploadBytes(
      fixture("sample.pdf"),
      "text/plain",
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.contentType).toBe("application/pdf");
  });

  it("a spoofed file is rejected regardless of an allowed declared type", async () => {
    const result = await validateUploadBytes(
      fixture("spoofed.pdf"),
      "application/pdf",
    );
    expect(result.ok).toBe(false);
  });
});
