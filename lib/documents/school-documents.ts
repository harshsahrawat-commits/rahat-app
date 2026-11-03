/**
 * "Show Rahat your document" (the documents' core, after pull request 9; the
 * owner, 3 November 2026: "There can be other types of documents that admin
 * uploads and wants to save as templates"): besides its report cards, a
 * school shows Rahat any document it uses (a certificate, a letter, a
 * circular, a form), and Rahat rebuilds it as a layout the admin checks and
 * puts in use, filled in from Rahat's records for one child when it is about
 * a child. The rules here are plain enough for the browser and the server
 * alike: the kinds the admin can say a document is, and its name.
 *
 * Each kind is a kind of document_layouts row (documents_kind_code() in the
 * database gives each one its short code in an issued document's number);
 * a report card is not among them, because a report card belongs to a stage
 * and is shown to Rahat on the stage's own page.
 */

/** What the admin can say an uploaded document is, in the order the screen offers them. */
export const SCHOOL_DOCUMENT_KINDS = ["certificate", "letter", "circular", "form", "other"] as const;

export type SchoolDocumentKind = (typeof SCHOOL_DOCUMENT_KINDS)[number];

export function isSchoolDocumentKind(kind: unknown): kind is SchoolDocumentKind {
  return typeof kind === "string" && (SCHOOL_DOCUMENT_KINDS as readonly string[]).includes(kind);
}

/** Each kind as the screens name it: School set-up, and New document in the Workspace. */
export const SCHOOL_DOCUMENT_KIND_NAMES = {
  certificate: "Certificate",
  letter: "Letter",
  circular: "Circular",
  form: "Form",
  other: "Something else",
} as const satisfies Record<SchoolDocumentKind, string>;

/** A layout's name, as the database keeps it (document_layouts_name_check). */
export const DOCUMENT_NAME_MAX = 100;

/** The name the admin gave, tidied to one line, or null when nothing is left of it. */
export function documentName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const tidy = name
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return tidy.length > 0 && tidy.length <= DOCUMENT_NAME_MAX ? tidy : null;
}
