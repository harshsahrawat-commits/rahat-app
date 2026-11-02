/**
 * The fidelity fixture (the documents' core brief, pull request 5): made-up
 * school documents of the shapes Rahat must print and export faithfully, as
 * Rahat's own JSON. The tests print each one to PDF, Word and plain text and
 * check that the words, lists and tables survive and that the PDF embeds
 * real fonts (print.integration.test.ts, word.test.ts, text.test.ts).
 *
 * Shapes: a two-page report card (a marks table with merged header cells, a
 * picture, field chips, a page break), a three-page circular (headings,
 * numbered and bulleted lists, nesting, Hindi, the rupee), and a handbook
 * extract (long running text, a wide table that breaks across a page). The
 * landscape timetable waits for the page's orientation in the editor. Making a
 * Rahat document from an uploaded Word file reads these same fixtures back
 * from their Word downloads (lib/documents/reading/word.test.ts).
 */

type J = Record<string, unknown>;

let n = 0;
const id = () => `f${(n++).toString(36)}`;
const text = (t: string, marks?: string[]): J => (marks ? { type: "text", text: t, marks: marks.map((m) => ({ type: m })) } : { type: "text", text: t });
export const p = (...parts: (string | J)[]): J => ({
  type: "paragraph",
  attrs: { id: id() },
  content: parts.map((x) => (typeof x === "string" ? text(x) : x)),
});
const centred = (...parts: (string | J)[]): J => ({ ...p(...parts), attrs: { id: id(), textAlign: "center" } });
const h = (level: 1 | 2 | 3, t: string): J => ({ type: "heading", attrs: { id: id(), level }, content: [text(t)] });
const li = (...blocks: J[]): J => ({ type: "listItem", content: blocks });
const ul = (...items: J[]): J => ({ type: "bulletList", attrs: { id: id() }, content: items });
const ol = (...items: J[]): J => ({ type: "orderedList", attrs: { id: id(), start: 1 }, content: items });
const field = (key: string, label: string): J => ({ type: "field", attrs: { key, label } });
const cell = (t: string | J, o: { header?: boolean; colspan?: number; rowspan?: number; width?: number } = {}): J => ({
  type: o.header ? "tableHeader" : "tableCell",
  attrs: { colspan: o.colspan ?? 1, rowspan: o.rowspan ?? 1, colwidth: o.width ? [o.width] : null },
  content: [typeof t === "string" ? p(t) : t],
});
const row = (...cells: J[]): J => ({ type: "tableRow", content: cells });
const table = (...rows: J[]): J => ({ type: "table", attrs: { id: id() }, content: rows });
const doc = (...content: J[]): J => ({ type: "doc", content });

/** A small square picture (a school crest stand-in), kept inside the document as a PNG. */
export const CREST =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAIAAABvFaqvAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAH0lEQVQ4y2OoktemCmIYNWjUoFGDRg0aNWjUoIE3CAAdErkQSHK5UQAAAABJRU5ErkJggg==";

const SUBJECTS = ["English", "Hindi", "Mathematics", "Science", "Social Science", "Computer Studies"];

export function reportCard(): J {
  const marks = SUBJECTS.map((s, i) => row(cell(s), cell(String(18 + (i % 3))), cell(String(62 + i * 3)), cell(String(80 + i * 3)), cell(i % 2 ? "A1" : "A2")));
  return doc(
    { type: "image", attrs: { id: id(), src: CREST, alt: "School crest", width: 64 } },
    centred(text("Holistic Progress Card, Term 1, 2026-27", ["bold"])),
    p("Name: ", field("child.name", "Child's name"), { type: "hardBreak" }, "Class and Section: ", field("child.section", "Section")),
    p("Admission number: ", field("child.admission_no", "Admission number")),
    h(2, "Scholastic areas"),
    table(
      row(cell("Subject", { header: true, rowspan: 2, width: 180 }), cell("Term 1", { header: true, colspan: 3 }), cell("Grade", { header: true, rowspan: 2 })),
      row(cell("Periodic test (20)", { header: true }), cell("Half-yearly (80)", { header: true }), cell("Total (100)", { header: true })),
      ...marks,
    ),
    p("Attendance this term: ", field("child.attendance", "Attendance this term")),
    { type: "pageBreak", attrs: { id: id() } },
    h(2, "Co-scholastic areas"),
    table(
      row(cell("Area", { header: true }), cell("Grade", { header: true })),
      row(cell("Art education"), cell("A")),
      row(cell("Health and physical education"), cell("A")),
      row(cell("Work education"), cell("B")),
    ),
    h(2, "Class teacher's remarks"),
    p("Aarav reads with care and asks good questions in Science. He should practise his tables at home."),
    { type: "horizontalRule", attrs: { id: id() } },
    p("Class teacher", { type: "hardBreak" }, "Principal"),
  );
}

const PARAGRAPH =
  "The school will remain open on the day of the event, and children are to come in their house T-shirts with the school belt. " +
  "Parents are requested to drop their wards at the main gate by 7:45 am; the side gate will stay closed for the morning.";

export function circular(): J {
  const long = Array.from({ length: 12 }, (_, i) => p(`${i + 1}. ${PARAGRAPH}`));
  return doc(
    h(1, "Annual Sports Day 2026"),
    p(text("Circular number: ", ["bold"]), "NGPS/CIR/2026-27/041", { type: "hardBreak" }, text("Date: ", ["bold"]), "3 November 2026"),
    p("Dear parents,"),
    p("We are happy to share that the ", text("Annual Sports Day", ["italic"]), " will be held on ", text("Saturday, 21 November 2026", ["bold", "underline"]), "."),
    h(2, "What children should bring"),
    ul(li(p("A water bottle with their name on it")), li(p("A cap and sunscreen")), li(p("A light snack: fruit, no packaged food"))),
    h(2, "The day's order"),
    ol(
      li(p("March past and the oath at 8:00 am")),
      li(p("Races by Class"), ol(li(p("Classes 1 to 3: 50 m and the sack race")), li(p("Classes 4 to 8: 100 m and the relay")))),
      li(p("Prize distribution at 11:30 am")),
    ),
    ...long,
    h(2, "Fees for the day"),
    p("A contribution of ₹ 150 a child covers refreshments and the certificates."),
    h(2, "हिन्दी में सूचना"),
    p("प्रिय अभिभावक, वार्षिक खेल दिवस शनिवार, 21 नवंबर को होगा। कृपया अपने बच्चे को समय पर भेजें।"),
    ...long.slice(0, 10),
    p("Regards,", { type: "hardBreak" }, "The Principal"),
  );
}

export function handbookExtract(): J {
  const rules = Array.from({ length: 16 }, (_, i) =>
    row(cell(String(i + 1)), cell(`Rule ${i + 1}: ${PARAGRAPH.slice(0, 80 + (i % 5) * 20)}`), cell(i % 3 ? "All Classes" : "Classes 6 to 8"), cell(i % 4 ? "Class teacher" : "Principal")),
  );
  return doc(
    h(1, "Student handbook, chapter 3: conduct"),
    p(PARAGRAPH, " ", PARAGRAPH),
    h(3, "3.1 The rules"),
    table(row(cell("No.", { header: true, width: 40 }), cell("Rule", { header: true }), cell("Applies to", { header: true }), cell("Who decides", { header: true })), ...rules),
    p(PARAGRAPH),
  );
}

/** Every fixture, by name, with how many A4 pages it must print to. */
export const FIXTURES: { name: string; body: () => J; pages: number }[] = [
  { name: "a two-page report card", body: reportCard, pages: 2 },
  { name: "a three-page circular", body: circular, pages: 3 },
  { name: "a handbook extract", body: handbookExtract, pages: 3 },
];
