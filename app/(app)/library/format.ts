// Small presentation helpers shared by the library pages.

/** Human-readable byte size, e.g. 1536 → "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/** A short, locale-stable label for an upload date. */
export function formatDate(date: Date): string {
  return new Date(date).toISOString().slice(0, 10);
}

/** A friendly label for a stored MIME type. */
export function formatType(contentType: string): string {
  switch (contentType) {
    case "application/pdf":
      return "PDF";
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return "Word";
    case "text/plain":
      return "Text";
    default:
      return contentType;
  }
}
