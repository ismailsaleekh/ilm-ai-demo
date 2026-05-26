// tests/unit/extract-text.test.ts
//
// Exercises lib/storage/extract-text against REAL golden fixtures in
// tests/unit/fixtures/ — no mocks, no DB, no network. The point of this
// module is that it parses real files and NEVER throws into the upload
// path, so the tests run the real parsers (unpdf, mammoth) over real bytes.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  extractText,
  normalizeExtracted,
  MAX_EXTRACTED_CHARS,
} from "@/lib/storage/extract-text";

function fixture(name: string): Uint8Array {
  const path = fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
  return new Uint8Array(readFileSync(path));
}

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("extractText — happy paths", () => {
  it("extracts plain text from a text/plain file", async () => {
    const out = await extractText(fixture("sample.txt"), "text/plain");
    expect(out).toBe(
      "These are study notes for the Ilm AI demo.\nLine two of plain text.",
    );
  });

  it("extracts text from a PDF that has a text stream", async () => {
    const out = await extractText(fixture("sample-text.pdf"), "application/pdf");
    expect(out).toContain("Distributed systems fundamentals");
    expect(out).toContain("CAP theorem");
  });

  it("extracts text from a .docx (OpenXML)", async () => {
    const out = await extractText(fixture("sample.docx"), DOCX_MIME);
    expect(out).toContain("Ilm AI demo material");
  });
});

describe("extractText — graceful null (never throws)", () => {
  it("returns null for a PDF with no extractable text (e.g. image-only)", async () => {
    // The minimal sample.pdf is structurally valid but carries no text
    // stream — extraction yields empty → null, NOT an error.
    const out = await extractText(fixture("sample.pdf"), "application/pdf");
    expect(out).toBeNull();
  });

  it("returns null for an unsupported content type", async () => {
    const out = await extractText(fixture("sample.txt"), "image/png");
    expect(out).toBeNull();
  });

  it("returns null (not throw) when bytes are garbage for the declared type", async () => {
    const garbage = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);
    const out = await extractText(garbage, "application/pdf");
    expect(out).toBeNull();
  });

  it("returns null for empty bytes", async () => {
    const out = await extractText(new Uint8Array(0), "text/plain");
    expect(out).toBeNull();
  });
});

describe("normalizeExtracted", () => {
  it("normalizes CRLF, collapses blank lines, and trims", () => {
    expect(normalizeExtracted("a\r\n\r\n\r\n\r\nb\r\n")).toBe("a\n\nb");
  });

  it("caps to MAX_EXTRACTED_CHARS", () => {
    const huge = "x".repeat(MAX_EXTRACTED_CHARS + 5000);
    expect(normalizeExtracted(huge).length).toBe(MAX_EXTRACTED_CHARS);
  });

  it("leaves short text unchanged", () => {
    expect(normalizeExtracted("  hello world  ")).toBe("hello world");
  });
});

describe("extractText — cap is enforced end-to-end", () => {
  it("truncates an oversized text/plain material", async () => {
    const huge = new TextEncoder().encode("y".repeat(MAX_EXTRACTED_CHARS + 9000));
    const out = await extractText(huge, "text/plain");
    expect(out).not.toBeNull();
    expect(out!.length).toBe(MAX_EXTRACTED_CHARS);
  });
});
