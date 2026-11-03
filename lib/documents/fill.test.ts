import { describe, expect, it } from "vitest";
import { checkDocumentBody, documentText } from "./editor/schema";
import { FILL_WORDS, fillLayout, type CardRecords } from "./fill";
import { HPC_STAGES, hpcLayoutBody } from "./hpc";

/**
 * A layout filled for one child: each chip becomes the child's record, a
 * subjects row repeats once for each subject, a record Rahat does not keep
 * yet says so, the number and date wait for the issue, and the filled page
 * is still a page the editor takes. Rahat's four cards are the layouts used.
 */

const AARAV: CardRecords = {
  values: {
    "card.report": "Term 1 report",
    "card.session": "2026-27",
    "card.period": "Term 1",
    "card.class_teacher": "Ritu Sharma",
    "card.principal": "Anita Rao",
    "child.name": "Aarav Sharma",
    "child.admission_no": "NG-2019-0142",
    "child.class_section": "6-B",
    "child.roll_no": "4",
    "child.date_of_birth": "12 March 2014",
    "child.guardians": "Meera Sharma, Rohit Sharma",
    "attendance.school_days": "96",
    "attendance.present": "90",
    "attendance.leave": "4",
    "attendance.absent": "2",
    "attendance.percent": "94%",
    "words.class_teacher": "Aarav asks good questions and helps others in group work.",
    "words.child": null,
    "words.parent": null,
    "words.result": null,
  },
  lists: {
    subjects: [
      { "subjects.name": "Mathematics", "subjects.marks": "98 / 120", "subjects.grade": "A2", "subjects.remark": "Strong in fractions." },
      { "subjects.name": "English", "subjects.marks": "88 / 100", "subjects.grade": "A2", "subjects.remark": null },
      { "subjects.name": "Hindi", "subjects.marks": "70 / 100", "subjects.grade": "B2", "subjects.remark": "" },
    ],
    assessments: [{ "assessments.subject": "Mathematics", "assessments.name": "Periodic test 1", "assessments.date": "14 July 2026", "assessments.marks": "17 / 20" }],
    areas: [],
  },
};

const tableRows = (body: unknown): string[][] => {
  const rows: string[][] = [];
  const walk = (n: { type?: string; content?: unknown[] }) => {
    if (n.type === "tableRow") {
      rows.push(
        (n.content ?? []).map((cell) => documentText({ type: "doc", content: (cell as { content: unknown[] }).content }).trim()),
      );
      return;
    }
    for (const c of n.content ?? []) walk(c as { type?: string; content?: unknown[] });
  };
  walk(body as { content?: unknown[] });
  return rows;
};

describe("fillLayout", () => {
  it("fills Rahat's middle-stage card for one child, one subjects row per subject", () => {
    const filled = fillLayout(hpcLayoutBody("middle"), AARAV);
    const text = documentText(filled);
    expect(text).toContain("Aarav Sharma");
    expect(text).toContain("6-B");
    expect(text).toContain("2026-27");
    expect(text).toContain("Aarav asks good questions");
    expect(text).not.toMatch(/\[[A-Z][^\]]*\]/); // no chip left showing its label
    const rows = tableRows(filled);
    // The subjects table's rows (the assessment record's row also opens with a subject, then a test's name).
    const subjectRows = rows.filter((r) => /^[A-E][12]?$/.test(r[2] ?? ""));
    expect(rows).toContainEqual(["Mathematics", "Periodic test 1", "14 July 2026", "17 / 20"]);
    expect(subjectRows).toEqual([
      ["Mathematics", "98 / 120", "A2", "Strong in fractions."],
      ["English", "88 / 100", "A2", FILL_WORDS.none],
      ["Hindi", "70 / 100", "B2", FILL_WORDS.none],
    ]);
  });

  it("says what Rahat has no record for yet, and what waits for the issue", () => {
    const filled = fillLayout(hpcLayoutBody("middle"), AARAV);
    const text = documentText(filled);
    expect(text).toContain(FILL_WORDS.onIssue);
    // The child's own words, the parent's feedback, the result and the (empty) areas list.
    expect(text.split(FILL_WORDS.none).length - 1).toBeGreaterThanOrEqual(4);
    // An empty list still shows its row once, saying so.
    expect(tableRows(fillLayout(hpcLayoutBody("foundational"), AARAV)).some((r) => r.every((c) => c === FILL_WORDS.none))).toBe(true);
  });

  it("keeps each of Rahat's four cards a page the editor takes, and leaves the layout as it was", () => {
    for (const stage of HPC_STAGES) {
      const layout = hpcLayoutBody(stage);
      const before = JSON.stringify(layout);
      expect(checkDocumentBody(fillLayout(layout, AARAV))).toMatchObject({ ok: true });
      expect(JSON.stringify(layout)).toBe(before);
    }
  });

  it("prints a record Rahat doesn't keep in italics, and a list's chip outside its row as no record", () => {
    const body = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "field", attrs: { key: "child.name", label: "Name" } },
            { type: "text", text: " " },
            { type: "field", attrs: { key: "words.parent", label: "Parent's feedback" } },
            { type: "text", text: " " },
            { type: "field", attrs: { key: "subjects.marks", label: "Marks" } },
          ],
        },
      ],
    };
    const [paragraph] = (fillLayout(body, AARAV) as typeof body).content;
    expect(paragraph!.content).toEqual([
      { type: "text", text: "Aarav Sharma" },
      { type: "text", text: " " },
      { type: "text", text: FILL_WORDS.none, marks: [{ type: "italic" }] },
      { type: "text", text: " " },
      { type: "text", text: FILL_WORDS.none, marks: [{ type: "italic" }] },
    ]);
  });

  it("keeps what the admin set on a chip, bold or underlined, on the words that fill it", () => {
    const strong = [{ type: "bold" }, { type: "underline" }];
    const body = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "field", attrs: { key: "child.name", label: "Name" }, marks: strong },
            { type: "text", text: " " },
            { type: "field", attrs: { key: "words.parent", label: "Parent's feedback" }, marks: [{ type: "bold" }] },
            { type: "text", text: " " },
            { type: "field", attrs: { key: "card.number", label: "Card number" }, marks: [{ type: "italic" }] },
          ],
        },
      ],
    };
    const filled = fillLayout(body, AARAV);
    expect(filled.content[0]!.content).toEqual([
      { type: "text", text: "Aarav Sharma", marks: strong },
      { type: "text", text: " " },
      { type: "text", text: FILL_WORDS.none, marks: [{ type: "bold" }, { type: "italic" }] },
      { type: "text", text: " " },
      // Already in italics: not twice.
      { type: "text", text: FILL_WORDS.onIssue, marks: [{ type: "italic" }] },
    ]);
    expect(checkDocumentBody(filled)).toMatchObject({ ok: true });
  });
});
