import { describe, expect, it } from "vitest";
import { checkDocumentBody, documentText } from "./editor/schema";
import { BLANK_LINE, CELL_LINE, emptyPlaces, FILL_WORDS, fillLayout, fillOnIssue, ON_ISSUE_CHIP_LABELS, type CardRecords } from "./fill";
import { HPC_STAGES, hpcLayoutBody, stageForLevel } from "./hpc";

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

  it("prints an empty place as a line to write on for an issued card (blankLines), in the admin's marks and not italic", () => {
    const body = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "field", attrs: { key: "child.name", label: "Name" } },
            { type: "field", attrs: { key: "words.parent", label: "Parent's feedback" }, marks: [{ type: "bold" }] },
            { type: "field", attrs: { key: "card.number", label: "Number" } },
          ],
        },
      ],
    };
    const [paragraph] = (fillLayout(body, AARAV, { keepOnIssue: true, blankLines: true }) as typeof body).content;
    expect(paragraph!.content[0]).toEqual({ type: "text", text: "Aarav Sharma" });
    expect(paragraph!.content[1]).toEqual({ type: "text", text: BLANK_LINE, marks: [{ type: "bold" }] });
    // The number of issue still waits for Issue, a chip.
    expect(paragraph!.content[2]).toMatchObject({ type: "field", attrs: { key: "card.number" } });
    const whole = documentText(fillLayout(hpcLayoutBody("middle"), AARAV, { keepOnIssue: true, blankLines: true }) as never);
    expect(whole).toContain(BLANK_LINE);
    expect(whole).not.toContain(FILL_WORDS.none);
  });

  it("prints a table cell whose places are all empty as the empty cell, and a label's empty place in a cell as a short line", () => {
    const para = (...content: unknown[]) => ({ type: "paragraph", content });
    const chip = (key: string) => ({ type: "field", attrs: { key, label: key } });
    const cell = (...content: unknown[]) => ({ type: "tableCell", content });
    const body = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                cell(para(chip("words.parent"))),
                cell(para(), para(chip("words.result"))),
                cell(para({ type: "text", text: "Feedback: " }, chip("words.parent"))),
                cell(para(chip("child.name"))),
              ],
            },
          ],
        },
      ],
    };
    const filled = fillLayout(body, AARAV, { keepOnIssue: true, blankLines: true });
    expect(checkDocumentBody(filled).ok).toBe(true);
    // Beside a label, a shorter line, so it fits a narrow cell without wrapping.
    expect(tableRows(filled)).toEqual([["", "", `Feedback: ${CELL_LINE}`, "Aarav Sharma"]]);
    // On screen the same cells still say there is no record.
    expect(tableRows(fillLayout(body, AARAV))[0]![0]).toBe(FILL_WORDS.none);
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

describe("the number and date of issue, in a Workspace document", () => {
  const chip = (key: string, marks?: unknown[]) => ({ type: "field", attrs: { key, label: "" }, ...(marks ? { marks } : {}) });
  const page = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "No. " },
          chip("card.number", [{ type: "bold" }]),
          { type: "text", text: " Date: " },
          chip("card.date"),
          { type: "text", text: " " },
          chip("child.name"),
        ],
      },
    ],
  };

  it("stays as chips, named for what they wait for, while everything else is filled (keepOnIssue)", () => {
    const kept = fillLayout(page, AARAV, { keepOnIssue: true });
    const para = (kept.content[0] as { content: unknown[] }).content;
    expect(para[1]).toEqual({ type: "field", attrs: { key: "card.number", label: ON_ISSUE_CHIP_LABELS["card.number"] }, marks: [{ type: "bold" }] });
    expect(para[3]).toEqual({ type: "field", attrs: { key: "card.date", label: ON_ISSUE_CHIP_LABELS["card.date"] } });
    expect(documentText(kept)).toContain("Aarav Sharma");
    expect(documentText(kept)).not.toContain(FILL_WORDS.onIssue);
    expect(checkDocumentBody(kept)).toMatchObject({ ok: true });
    // Without it, the words say they wait for the issue, as a preview does.
    expect(documentText(fillLayout(page, AARAV))).toContain(FILL_WORDS.onIssue);
  });

  it("is filled on issue with the real number and date, keeping what the admin set on the chip, and nothing else changes", () => {
    const kept = fillLayout(page, AARAV, { keepOnIssue: true });
    const issued = fillOnIssue(kept, { number: "GVPS/CT/2026-27/0007", date: "3 November 2026" });
    const para = (issued.content[0] as { content: unknown[] }).content;
    expect(para[1]).toEqual({ type: "text", text: "GVPS/CT/2026-27/0007", marks: [{ type: "bold" }] });
    expect(para[3]).toEqual({ type: "text", text: "3 November 2026" });
    expect(documentText(issued)).not.toContain("given when issued");
    expect(documentText(issued)).toContain("No. GVPS/CT/2026-27/0007 Date: 3 November 2026 Aarav Sharma");
    // The document itself is left as it was.
    expect((kept.content[0] as { content: { type: string }[] }).content[1]!.type).toBe("field");
  });
});

/**
 * A certificate's date of admission for a child from the school's old list
 * (#1873; the coordinator's option A, 26 December 2026): the draft says,
 * beside the day, that it comes from that list and should be checked against
 * the school's admission register before issuing, and says in the Class's
 * empty place why it is empty. A report card issued from its Section's cards
 * prints neither, as the issued certificate does not (issue.test.ts).
 */
describe("words for whoever prepares a certificate, on its draft only (#1873)", () => {
  const chip = (key: string, marks?: unknown[]) => ({ type: "field", attrs: { key, label: key }, ...(marks ? { marks } : {}) });
  const page = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Date of admission: " }, chip("child.joined", [{ type: "bold" }]), { type: "text", text: ", Class " }, chip("child.joined_class")] }],
  };
  const ISHAAN: CardRecords = {
    values: { "child.joined": "4 April 2019", "child.joined_class": null },
    lists: { subjects: [], assessments: [], areas: [] },
    whyEmpty: { "child.joined_class": FILL_WORDS.beforeRahat },
    checkBeside: { "child.joined": FILL_WORDS.fromOldList },
  };

  it("Ishaan's draft says beside 4 April 2019 that it comes from the school's old list, and in the Class's place why it is empty", () => {
    const draft = fillLayout(page, ISHAAN, { keepOnIssue: true });
    const para = (draft.content[0] as { content: unknown[] }).content;
    expect(para).toEqual([
      { type: "text", text: "Date of admission: " },
      { type: "text", text: "4 April 2019", marks: [{ type: "bold" }] },
      // The note keeps the chip's bold and is in italics, as Rahat's own words in a filled page are.
      { type: "text", text: ` ${FILL_WORDS.fromOldList}`, marks: [{ type: "bold" }, { type: "italic" }] },
      { type: "text", text: ", Class " },
      { type: "text", text: FILL_WORDS.beforeRahat, marks: [{ type: "italic" }] },
    ]);
    expect(documentText(draft)).not.toContain(FILL_WORDS.none);
    expect(checkDocumentBody(draft)).toMatchObject({ ok: true });
    // The admin's preview of the layout says the same.
    expect(documentText(fillLayout(page, ISHAAN))).toBe(documentText(draft));
  });

  it("Meera's draft, whose admission Rahat saw, has no note and her Class, and an empty place with no reason still says No record yet", () => {
    const meera: CardRecords = { values: { "child.joined": "12 August 2026", "child.joined_class": "Class 6" }, lists: { subjects: [], assessments: [], areas: [] } };
    expect(documentText(fillLayout(page, meera, { keepOnIssue: true }))).toBe("Date of admission: 12 August 2026, Class Class 6");
    const noClass: CardRecords = { ...meera, values: { ...meera.values, "child.joined_class": null } };
    expect(documentText(fillLayout(page, noClass, { keepOnIssue: true }))).toBe(`Date of admission: 12 August 2026, Class ${FILL_WORDS.none}`);
  });

  it("a report card issued from its Section's cards leaves the note off and prints a line to write on in the Class's place", () => {
    const card = fillLayout(page, ISHAAN, { keepOnIssue: true, blankLines: true });
    expect(documentText(card)).toBe(`Date of admission: 4 April 2019, Class ${BLANK_LINE}`);
  });

  it("a record that is there is never replaced by the reason it might have been empty", () => {
    const filled: CardRecords = { ...ISHAAN, values: { "child.joined": "4 April 2019", "child.joined_class": "Class 1" } };
    expect(documentText(fillLayout(page, filled, { keepOnIssue: true }))).toBe(`Date of admission: 4 April 2019 ${FILL_WORDS.fromOldList}, Class Class 1`);
  });

  it("the Class's place still counts as an empty place, with the reason or without", () => {
    expect(emptyPlaces(page, ISHAAN)).toEqual(["Class joined"]);
  });
});

describe("the places a filled card leaves empty (pull request 11)", () => {
  const page = (...content: unknown[]) => ({ type: "doc", content });
  const chip = (key: string) => ({ type: "field", attrs: { key, label: key } });
  const para = (...content: unknown[]) => ({ type: "paragraph", content });
  const cell = (key: string) => ({ type: "tableCell", content: [para(chip(key))] });
  const row = (...keys: string[]) => ({ type: "tableRow", content: keys.map(cell) });

  it("names each record Rahat has nothing for, once, in the page's order, and never the number or date of issue", () => {
    const body = page(
      para(chip("card.number"), chip("child.name"), chip("words.parent")),
      para(chip("words.child"), chip("words.parent"), chip("card.date")),
    );
    expect(emptyPlaces(body, AARAV)).toEqual(["Parent's feedback", "In the child's words"]);
  });

  it("names a subject's missing record by the subject, and a list the child has nothing in by the list", () => {
    const body = page({
      type: "table",
      content: [row("subjects.name", "subjects.marks", "subjects.remark"), row("areas.name", "areas.level")],
    });
    // English has no remark, Hindi an empty one; there are no learning areas at all.
    expect(emptyPlaces(body, AARAV)).toEqual(["English: Teacher's remark", "Hindi: Teacher's remark", "Learning areas"]);
  });

  it("finds nothing empty on a card whose every place has a record", () => {
    const full: CardRecords = { ...AARAV, values: { ...AARAV.values, "words.child": "I like maths.", "words.parent": "Thank you.", "words.result": "Promoted" } };
    expect(emptyPlaces(page(para(chip("words.child"), chip("words.parent"), chip("child.name"))), full)).toEqual([]);
  });

  it("counts every chip of Rahat's middle-stage card the same way fillLayout prints No record yet", () => {
    const body = hpcLayoutBody("middle");
    const filled = documentText(fillLayout(body, AARAV) as never);
    const empty = emptyPlaces(body, AARAV);
    // An empty place exactly when the filled page says so somewhere.
    expect(filled).toContain(FILL_WORDS.none);
    expect(empty).toContain("Parent's feedback");
    const full: CardRecords = {
      values: Object.fromEntries(Object.keys(AARAV.values).map((k) => [k, "x"])),
      lists: {
        subjects: [{ "subjects.name": "x", "subjects.marks": "x", "subjects.grade": "x", "subjects.remark": "x" }],
        assessments: [{ "assessments.subject": "x", "assessments.name": "x", "assessments.date": "x", "assessments.marks": "x" }],
        areas: [{ "areas.name": "x", "areas.level": "x" }],
      },
    };
    const keys = new Set(JSON.stringify(body).match(/"key":"[a-z_.]+"/g));
    const values = Object.fromEntries([...keys].map((k) => [k.slice(7, -1), "x"]));
    const everything: CardRecords = { ...full, values: { ...full.values, ...values } };
    expect(emptyPlaces(body, everything)).toEqual([]);
    expect(documentText(fillLayout(body, everything) as never)).not.toContain(FILL_WORDS.none);
  });
});

describe("the stage whose card a Class prints", () => {
  it("follows the four NCERT stages, and has none for a Class off the standard list", () => {
    expect([-2, 0, 1, 2].map(stageForLevel)).toEqual(["foundational", "foundational", "foundational", "foundational"]);
    expect([3, 5].map(stageForLevel)).toEqual(["preparatory", "preparatory"]);
    expect([6, 8].map(stageForLevel)).toEqual(["middle", "middle"]);
    expect([9, 12].map(stageForLevel)).toEqual(["secondary", "secondary"]);
    expect([null, 13, 2.5].map(stageForLevel)).toEqual([null, null, null]);
  });
});
