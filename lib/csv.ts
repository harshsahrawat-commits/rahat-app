/**
 * CSV formatting helpers — pure functions, no React or Supabase dependency,
 * so they're testable in isolation. The marks export and any future exports
 * (roster, attendance, analysis) should reuse these.
 *
 * Implements RFC 4180 quoting: fields containing comma, quote, CR, or LF are
 * wrapped in double quotes with internal quotes doubled. Lines use CRLF.
 */

/**
 * Spreadsheet formula-injection guard. A text field starting with one of these
 * triggers can execute as a formula when the file is opened in Excel / Google
 * Sheets / LibreOffice. Prefix a single quote so it renders as plain text.
 * Shared by the CSV and XLSX exporters so both stay protected from the same
 * source. Numbers reach here already stringified and (marks are non-negative)
 * never start with a trigger, so only attacker-shaped names / IDs are touched.
 */
export function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function escapeCSVField(
  value: string | number | null | undefined,
): string {
  if (value === null || value === undefined) return "";
  const s = neutralizeFormula(String(value));
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * The UTF-8 byte-order mark (issue #90). Excel on Windows opens a CSV without it
 * in the system's old code page, which turns Hindi and other non-Latin names
 * into nonsense; with it, Excel reads the file as UTF-8. Google Sheets,
 * LibreOffice and Numbers skip it. It is written as the character U+FEFF: the
 * browser's Blob encodes the string as UTF-8, so the file starts EF BB BF.
 */
export const UTF8_BOM = "\uFEFF";

export type MarksExportRow = {
  roll_no: string | null;
  admission_no: string | null;
  full_name: string;
  obtained_marks: number | null;
  status: "submitted" | "absent" | "not_entered";
};

const STATUS_LABEL: Record<MarksExportRow["status"], string> = {
  submitted: "Submitted",
  absent: "Absent",
  not_entered: "Not entered",
};

/**
 * Build a marks-export CSV. Header is fixed; rows render in the order given
 * (caller is expected to sort by `position` / roll number first).
 *
 * Column order: Roll No, Adm No, Name, Marks, Out Of, Status. Roll and
 * admission are grouped as identifiers; admission is intentionally adjacent
 * to roll so a teacher uploading to a school portal (which usually keys
 * on admission number) can scan it at a glance.
 *
 * Empty rows array produces a header-only CSV with a trailing CRLF — useful
 * as a downloadable template before any marks are entered.
 *
 * The file starts with the UTF-8 marker, so Excel shows Devanagari names.
 */
export function buildMarksCSV(
  rows: MarksExportRow[],
  maxMarks: number,
): string {
  const header = ["Roll No", "Adm No", "Name", "Marks", "Out Of", "Status"]
    .map(escapeCSVField)
    .join(",");

  const body = rows.map((r) =>
    [
      escapeCSVField(r.roll_no),
      escapeCSVField(r.admission_no),
      escapeCSVField(r.full_name),
      r.obtained_marks !== null ? escapeCSVField(r.obtained_marks) : "",
      escapeCSVField(maxMarks),
      escapeCSVField(STATUS_LABEL[r.status]),
    ].join(","),
  );

  // RFC 4180 mandates CRLF line endings. Also keeps Excel on Windows happy.
  return UTF8_BOM + [header, ...body].join("\r\n") + "\r\n";
}

/**
 * Convert a human-readable title into a filesystem-safe filename fragment.
 * - Strips Devanagari and other non-ASCII glyphs (we lose them; the trade-off
 *   is download URLs and file managers behave consistently across OSes).
 * - Replaces whitespace and underscores with single hyphens.
 * - Collapses runs of hyphens.
 * - Trims leading/trailing hyphens.
 *
 * Output is always non-empty as long as input contains at least one ASCII
 * alphanumeric; otherwise an empty string is returned (caller should fall
 * back to a sensible default).
 */
export function sanitizeFilename(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}
