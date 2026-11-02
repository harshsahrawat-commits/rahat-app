import { describe, expect, it } from "vitest";
import { checkDocumentBody } from "./editor/schema";
import { columnPixels, EXAMPLE_LIMITS, layoutFromReading, readUnplaced, type CardReading } from "./example-layout";
import { rowRepeats, unknownFields } from "./fields";
import { HPC_TABLE_WIDTH } from "./hpc";

/**
 * A card the model read, made Rahat's layout ("Show Rahat your card", pull
 * request 8): the blocks in order, tables with their merged cells and
 * widths, records as field chips, what could not be placed tied to its
 * block, and a page the editor's schema takes as it is.
 */

type Block = CardReading["blocks"][number];
const run = (text: string, bold = false) => ({ text, record: "none", bold });
const rec = (record: string) => ({ text: "", record, bold: false });
const cell = (runs: ReturnType<typeof run>[], colspan = 1, rowspan = 1) => ({ runs, colspan, rowspan });
const block = (b: Partial<Block> & Pick<Block, "kind">): Block => ({ align: "left", runs: [], rows: [], column_widths: [], ...b });

/** A two-page card in the shape of a CBSE school's own: letterhead, the child, a subject grid, a test column Rahat has no record for. */
const CARD: CardReading = {
  is_card: true,
  blocks: [
    block({ kind: "letterhead" }),
    block({ kind: "heading1", align: "center", runs: [run("Report Card"), run(" "), rec("card.session")] }),
    block({
      kind: "table",
      column_widths: [25, 25, 25, 25],
      rows: [
        { header: false, cells: [cell([run("Name of the student", true)]), cell([rec("child.name")]), cell([run("Class/Sec", true)]), cell([rec("child.class_section")])] },
        { header: false, cells: [cell([run("Photograph")], 1, 2), cell([run("Roll no.", true)]), cell([rec("child.roll_no")], 2)] },
        { header: false, cells: [cell([run("Admission no.", true)]), cell([rec("child.admission_no")], 2)] },
      ],
    }),
    block({ kind: "page_break" }),
    block({ kind: "heading2", runs: [run("Scholastic areas")] }),
    block({
      kind: "table",
      column_widths: [40, 20, 20, 20],
      rows: [
        { header: true, cells: [cell([run("Subject")]), cell([run("Periodic Test (10)")]), cell([run("Total (100)")]), cell([run("Grade")])] },
        { header: false, cells: [cell([rec("subjects.name")]), cell([]), cell([rec("subjects.marks")]), cell([rec("subjects.grade")])] },
      ],
    }),
    block({ kind: "paragraph", runs: [run("Remarks: ", true), rec("words.class_teacher"), run("\nSigned by the Class teacher")] }),
    block({ kind: "page_break" }),
  ],
  unplaced: [
    { label: "Periodic Test (10)", block: 5, reason: "no_record", maybe: "none", note: "A column of one test's marks in the subject grid." },
    { label: "Photograph", block: 2, reason: "no_record", maybe: "none", note: "The child's photo, at the top." },
    { label: "Total attendance", block: 99, reason: "unsure", maybe: "attendance.present", note: "Under the subjects." },
  ],
};

describe("a card the model read, as Rahat's layout", () => {
  const made = layoutFromReading(CARD);
  const content = made.body.content;

  it("is a page the editor's schema takes as it is, naming only Rahat's records", () => {
    const checked = checkDocumentBody(made.body);
    expect(checked.ok).toBe(true);
    expect(unknownFields(made.body)).toEqual([]);
  });

  it("keeps the blocks in order, the letterhead first, with no page break at the end", () => {
    expect(content.map((b) => b.type)).toEqual(["letterhead", "heading", "table", "pageBreak", "heading", "table", "paragraph", "paragraph"]);
  });

  it("gives each block it made its own id, so a place left empty points at its block", () => {
    expect(content.map((b) => (b.attrs as { id?: string } | undefined)?.id)).toEqual(["card-1", "card-2", "card-3", "card-4", "card-5", "card-6", "card-7", undefined]);
    expect(made.unplaced).toEqual([
      { id: "u1", label: "Periodic Test (10)", reason: "no_record", maybe: null, note: "A column of one test's marks in the subject grid.", blockId: "card-6" },
      { id: "u2", label: "Photograph", reason: "no_record", maybe: null, note: "The child's photo, at the top.", blockId: "card-3" },
      { id: "u3", label: "Total attendance", reason: "unsure", maybe: "attendance.present", note: "Under the subjects.", blockId: null },
    ]);
  });

  it("makes records field chips, counts them, and keeps bold words bold", () => {
    expect(made.placed).toBe(9);
    const heading = content[1] as { attrs: Record<string, unknown>; content: unknown[] };
    expect(heading.attrs).toMatchObject({ level: 1, textAlign: "center" });
    expect(heading.content).toEqual([
      { type: "text", text: "Report Card" },
      { type: "text", text: " " },
      { type: "field", attrs: { key: "card.session", label: "Session" } },
    ]);
    const firstCell = (content[2] as { content: { content: { content: { content: unknown[] }[] }[] }[] }).content[0]!.content[0]!.content[0]!.content;
    expect(firstCell).toEqual([{ type: "text", text: "Name of the student", marks: [{ type: "bold" }] }]);
  });

  it("splits printed words on a line break into paragraphs", () => {
    expect(content[6]).toMatchObject({ type: "paragraph", content: [{ text: "Remarks: " }, { type: "field" }] });
    expect(content[7]).toEqual({ type: "paragraph", content: [{ type: "text", text: "Signed by the Class teacher" }] });
  });

  it("keeps merged cells, each taking the widths of the columns it covers, below the cells still taken from above", () => {
    const rows = (content[2] as { content: { content: { attrs: { colspan: number; rowspan: number; colwidth: number[] | null } }[] }[] }).content;
    expect(rows[0]!.content.map((c) => c.attrs.colwidth)).toEqual([[159], [159], [159], [159]]);
    expect(rows[1]!.content.map((c) => [c.attrs.colspan, c.attrs.rowspan, c.attrs.colwidth])).toEqual([
      [1, 2, [159]],
      [1, 1, [159]],
      [2, 1, [159, 159]],
    ]);
    // The photograph still takes the first column, so the admission number starts in the second.
    expect(rows[2]!.content.map((c) => c.attrs.colwidth)).toEqual([[159], [159, 159]]);
  });

  it("makes a header row of header cells, and keeps the subject row one row that repeats for each subject", () => {
    const grid = content[5] as { content: { content: { type: string }[] }[] };
    expect(grid.content[0]!.content.every((c) => c.type === "tableHeader")).toBe(true);
    expect(rowRepeats(grid.content[1])).toBe("subjects");
  });
});

describe("what a reading cannot do to a page", () => {
  it("keeps one letterhead, never starts with a page break, and never puts two together", () => {
    const made = layoutFromReading({
      is_card: true,
      unplaced: [],
      blocks: [
        block({ kind: "page_break" }),
        block({ kind: "letterhead" }),
        block({ kind: "paragraph", runs: [run("One")] }),
        block({ kind: "page_break" }),
        block({ kind: "page_break" }),
        block({ kind: "letterhead" }),
        block({ kind: "divider" }),
      ],
    });
    expect(made.body.content.map((b) => b.type)).toEqual(["letterhead", "paragraph", "pageBreak", "horizontalRule"]);
  });

  it("leaves out a record Rahat does not know and a table with no cells, and keeps an empty page a page", () => {
    const made = layoutFromReading({
      is_card: true,
      unplaced: [],
      blocks: [block({ kind: "paragraph", runs: [{ text: "", record: "child.blood_group", bold: false }] }), block({ kind: "table", rows: [{ header: false, cells: [] }] })],
    });
    expect(made.body).toEqual({ type: "doc", content: [{ type: "paragraph", attrs: { id: "card-1" } }] });
    expect(checkDocumentBody(made.body).ok).toBe(true);
    expect(layoutFromReading({ is_card: true, blocks: [], unplaced: [] }).body).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
  });

  it("takes no control characters, and cuts long words, labels and lists to their limits", () => {
    const made = layoutFromReading({
      is_card: true,
      blocks: [block({ kind: "paragraph", runs: [run(`a\u0007b${"x".repeat(5000)}`)] })],
      unplaced: Array.from({ length: 80 }, (_, i) => ({ label: `  Place\n${i} ${"y".repeat(300)}`, block: 0, reason: "no_record" as const, maybe: "none", note: "n" })),
    });
    const text = ((made.body.content[0] as { content: { text: string }[] }).content[0]!).text;
    expect(text.startsWith("a b")).toBe(true);
    expect(text.length).toBe(EXAMPLE_LIMITS.text);
    expect(made.unplaced).toHaveLength(EXAMPLE_LIMITS.unplaced);
    expect(made.unplaced[0]!.label).toMatch(/^Place 0 y+$/);
    expect(made.unplaced[0]!.label.length).toBe(EXAMPLE_LIMITS.label);
  });

  it("clamps merged cells to the table and the schema's limits", () => {
    const made = layoutFromReading({
      is_card: true,
      unplaced: [],
      blocks: [block({ kind: "table", rows: [{ header: false, cells: [cell([run("A")], 0, 9)] }] })],
    });
    const only = (made.body.content[0] as { content: { content: { attrs: unknown }[] }[] }).content[0]!.content[0]!;
    expect(only.attrs).toEqual({ colspan: 1, rowspan: 1, colwidth: null });
  });
});

describe("column widths", () => {
  it("add up to the width of every table on a card, keeping their shares", () => {
    const px = columnPixels([40, 20, 20, 20], 4)!;
    expect(px.reduce((a, b) => a + b, 0)).toBe(HPC_TABLE_WIDTH);
    expect(px[0]! > px[1]!).toBe(true);
    const odd = columnPixels([1, 1, 1], 3)!;
    expect(odd.reduce((a, b) => a + b, 0)).toBe(HPC_TABLE_WIDTH);
  });

  it("are left to the editor when the shares don't fit the grid", () => {
    expect(columnPixels([], 3)).toBeNull();
    expect(columnPixels([50, 50], 3)).toBeNull();
    expect(columnPixels([50, 0, 50], 3)).toBeNull();
    expect(columnPixels(Array(30).fill(1), 30)).toBeNull();
  });
});

describe("the places a draft keeps", () => {
  it("are read leniently, leaving out anything not of their shape", () => {
    expect(
      readUnplaced([
        { id: "u1", label: "House", reason: "no_record", maybe: null, note: "Top right.", blockId: "card-3" },
        { id: "u2", label: "Days", reason: "unsure", maybe: "attendance.present", note: "", blockId: null },
        { id: "u3", label: "Odd", reason: "other", maybe: "child.blood_group", note: 7, blockId: 4 },
        { label: "No id" },
        "words",
      ]),
    ).toEqual([
      { id: "u1", label: "House", reason: "no_record", maybe: null, note: "Top right.", blockId: "card-3" },
      { id: "u2", label: "Days", reason: "unsure", maybe: "attendance.present", note: "", blockId: null },
      { id: "u3", label: "Odd", reason: "no_record", maybe: null, note: "", blockId: null },
    ]);
    expect(readUnplaced(null)).toEqual([]);
  });
});
