/**
 * The three ways a Workspace document is downloaded (the documents' core,
 * pull request 5; docs/documents-plan.md, decision 13): a PDF printed by
 * Rahat, a Word file and plain text. What each is called on screen lives in
 * lib/documents/words.ts; this file says the file's kind, its type and the
 * name the computer saves it under.
 */

export const DOWNLOAD_KINDS = {
  pdf: { extension: "pdf", type: "application/pdf" },
  docx: { extension: "docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  txt: { extension: "txt", type: "text/plain; charset=utf-8" },
} as const;

export type DownloadKind = keyof typeof DOWNLOAD_KINDS;

export function isDownloadKind(value: unknown): value is DownloadKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(DOWNLOAD_KINDS, value);
}

/**
 * The file's name: the document's title with the characters Windows and
 * macOS refuse in a name taken out, at most 100 characters, and its
 * extension; "Document" when nothing is left.
 */
export function downloadName(title: string, kind: DownloadKind): string {
  const base =
    title
      // Characters a file name may not hold on Windows or macOS, and control characters.
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s.]+|[\s.]+$/g, "")
      .slice(0, 100)
      .trim() || "Document";
  return `${base}.${DOWNLOAD_KINDS[kind].extension}`;
}

/**
 * The Content-Disposition header that saves the file under that name: an
 * English-letters copy for old browsers, and the exact name (Hindi included)
 * for every browser that reads filename* (RFC 6266).
 */
export function attachmentHeader(name: string): string {
  const plain = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

/** The file name a Content-Disposition header gives, preferring the exact one (filename*). */
export function nameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const exact = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (exact) {
    try {
      return decodeURIComponent(exact[1]!.trim());
    } catch {
      // Fall back to the plain name below.
    }
  }
  const plain = /filename="([^"]*)"/i.exec(header);
  return plain ? plain[1]! : null;
}
