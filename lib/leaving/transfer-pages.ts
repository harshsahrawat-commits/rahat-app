/**
 * The two pages of a leaving child's school transfer package that Rahat
 * prints itself on the evening of the last day (L8b of docs/leaving-plan.md,
 * Part 7; docs/leaving.md, "The school transfer package"): the progress
 * record and the cover page, as Rahat's own document JSON for printIssue().
 * Kept apart from transfer-package.ts because the cover page names the check
 * page through issue-print.ts, which uses Node's crypto and files, and the
 * office's package card (a client component) must not pull that in.
 *
 * Pure: no Supabase, no React.
 */

import { checkPageInWords } from "@/lib/documents/issue-print";
import { dayInWords } from "@/lib/school/dates";

type J = Record<string, unknown>;
const text = (t: string, bold = false): J => (bold ? { type: "text", text: t, marks: [{ type: "bold" }] } : { type: "text", text: t });
const para = (...parts: (string | J)[]): J => ({ type: "paragraph", content: parts.filter((x) => x !== "").map((x) => (typeof x === "string" ? text(x) : x)) });
const heading = (level: 1 | 2, t: string): J => ({ type: "heading", attrs: { level }, content: [text(t)] });
const cell = (t: string, header = false): J => ({ type: header ? "tableHeader" : "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [para(t)] });
const tableOf = (head: string[], rows: string[][]): J => ({
  type: "table",
  content: [{ type: "tableRow", content: head.map((h) => cell(h, true)) }, ...rows.map((r) => ({ type: "tableRow", content: r.map((c) => cell(c)) }))],
});
const doc = (...content: J[]): J => ({ type: "doc", content });
const day = (iso: string | null) => (iso ? (dayInWords(iso) ?? iso) : "");
const BLANK = "____________";

/** What transfer_progress_data() returns. */
export type ProgressData = {
  name: string;
  admission_no: string | null;
  last_day: string;
  session: string | null;
  from: string | null;
  class_label: string | null;
  attendance: Record<string, number>;
  marks: { subject: string; test: string; component: string | null; on: string | null; max: number; obtained: number | null; status: string }[];
};

/** The attendance statuses in words, in the order the page lists them; any other is shown as it is kept. */
const STATUS_WORDS: Record<string, string> = { present: "Present", absent: "Absent", approved_leave: "On leave", medical_leave: "Medical leave" };

/** A mark in words: "17 of 20", or the reason there is none. */
function markInWords(m: ProgressData["marks"][number]): string {
  if (m.obtained !== null) return `${m.obtained} of ${m.max}`;
  return m.status === "absent" ? "Absent" : m.status === "exempt" ? "Exempt" : "No mark";
}

/** The progress record for this session up to the last day (Part 7, document 3). */
export function progressRecordPage(d: ProgressData): J {
  const known = Object.keys(STATUS_WORDS).filter((s) => d.attendance[s] !== undefined);
  const other = Object.keys(d.attendance).filter((s) => !(s in STATUS_WORDS)).sort();
  const attendanceRows = [...known, ...other].map((s) => [STATUS_WORDS[s] ?? s, String(d.attendance[s])]);
  const total = Object.values(d.attendance).reduce((a, b) => a + b, 0);
  return doc(
    heading(1, "Progress record"),
    para(text("Name: ", true), d.name),
    para(text("Admission number: ", true), d.admission_no ?? BLANK),
    para(text("Class and Section: ", true), d.class_label ?? BLANK),
    para(text("Session: ", true), [d.session, d.from ? `${day(d.from)} to ${day(d.last_day)}` : `to ${day(d.last_day)}`].filter(Boolean).join(", ")),
    heading(2, "Attendance"),
    total > 0 ? tableOf(["", "Days"], [...attendanceRows, ["Days marked", String(total)]]) : para("No attendance was marked for this session."),
    heading(2, "Marks"),
    d.marks.length > 0
      ? tableOf(
          ["Subject", "Test", "Held on", "Marks"],
          d.marks.map((m) => [m.subject, m.component ? `${m.test} (${m.component})` : m.test, day(m.on), markInWords(m)]),
        )
      : para("No test marks were shared with the family this session."),
    para("This record lists the marks of each test the school shared with the family, up to the last day."),
  );
}

/** What transfer_cover_data() returns. */
export type CoverData = {
  name: string;
  date_of_birth: string | null;
  admission_no: string | null;
  last_day: string;
  class_label: string | null;
  apaar_id: string | null;
  pen: string | null;
  school: string;
  board: string | null;
  affiliation_no: string | null;
  udise_code: string | null;
  documents: { title: string; number: string; issued_on: string }[];
};

/** The cover page (Part 7, document 5): who the child is, the school, and how to check each document. */
export function coverPage(d: CoverData): J {
  return doc(
    heading(1, "School transfer package"),
    para(text("Name: ", true), d.name),
    para(text("Date of birth: ", true), d.date_of_birth ? day(d.date_of_birth) : BLANK),
    para(text("Admission number: ", true), d.admission_no ?? BLANK),
    para(text("Class and Section: ", true), d.class_label ?? BLANK),
    para(text("Last day at the school: ", true), day(d.last_day)),
    para(`APAAR ID: ${d.apaar_id ?? BLANK}`),
    para(`PEN: ${d.pen ?? BLANK}`),
    heading(2, "The school"),
    para(text("School: ", true), d.school),
    para(text("Board: ", true), d.board ?? BLANK),
    para(text("Affiliation number: ", true), d.affiliation_no ?? BLANK),
    para(text("UDISE code: ", true), d.udise_code ?? BLANK),
    heading(2, "Documents in this package"),
    d.documents.length > 0
      ? tableOf(["Document", "Number", "Issued on"], d.documents.map((x) => [x.title, x.number, day(x.issued_on)]))
      : para("The documents follow this page."),
    heading(2, "Checking a document"),
    para(
      `Every document in this package carries a strip along the bottom of each page with its number, a QR code and a check code. To confirm a document is genuine, scan the QR code, or open ${checkPageInWords()} and type the check code. No countersignature is needed.`,
    ),
  );
}
