/**
 * Documents Rahat couldn't finish reading (issue #107), and which step to
 * restart. Shared by the Tasks page, which lists them, and the office's "Try
 * again" action, which restarts them. Kept out of the "use server" actions
 * file because such a file may export only async functions.
 *
 * A captured document moves pending → extracted → staged (see
 * lib/ingestion/extract.ts and extract-fields.ts). Nothing retries a failed
 * step by itself, so a document can stop at any of three places:
 *   - pending: the page was never read (the OCR step failed);
 *   - extracted: the page was read, the details were not;
 *   - staged with no type: the details were read, and the reader judged it
 *     not to be an admission or ID-card form. Right for a certificate; wrong,
 *     and silent, for a real form it misjudged.
 */

export type UnreadStage = "page" | "details" | "not-a-form";

export function unreadStage(doc: {
  extraction_status: string;
  doc_type: string | null;
}): UnreadStage | null {
  if (doc.extraction_status === "pending") return "page";
  if (doc.extraction_status === "extracted") return "details";
  if (doc.extraction_status === "staged" && doc.doc_type === null) return "not-a-form";
  return null;
}

/**
 * How long after it was SAVED a document may sit unread before Tasks lists
 * it. Capture reads each file straight after saving it, in well under a
 * minute, so a document saved this long ago is not being read: the step
 * failed. Without the wait, the office would see "couldn't read" for a form a
 * teacher is uploading right now. Counted from the save, never from the last
 * change, so a failed "Try again" does not hide the document.
 */
export const UNREAD_AFTER_MS = 5 * 60_000;

/** The line under a document in Tasks, saying what went wrong. */
export const UNREAD_LINES: Record<UnreadStage, string> = {
  page: "Rahat couldn't read this page.",
  details: "Rahat read the page, but couldn't read the details.",
  "not-a-form": "This doesn't look like an admission or ID-card form, so it wasn't added to the register.",
};

/** "Saved on 30 Jun 2026", the day in India. */
export function savedOnLine(uploadedAt: string): string {
  const date = new Date(uploadedAt);
  if (Number.isNaN(date.getTime())) return "Saved";
  const day = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
  return `Saved on ${day}`;
}
