/**
 * Rahat's four report card layouts (the documents' core, pull request 7, part
 * 2): one Holistic Progress Card per stage, shaped after NCERT's cards
 * (PARAKH, parakh.ncert.gov.in/hpc: Foundational, Balvatika to Class 2;
 * Preparatory, Classes 3 to 5; Middle, 6 to 8; Secondary, 9 to 12). The owner
 * asked for presets that follow NCERT's shape without having to be exact
 * (2 November 2026): a school's own card, uploaded in pull request 8, is the
 * source of truth.
 *
 * Each card keeps NCERT's three parts: Part A about the child and their
 * attendance, Part B their learning (learning areas with levels at the
 * Foundational stage; subjects, the assessment record and other areas of
 * learning after it), and Part C the summary in the voices NCERT asks for
 * (the teacher, the child and the parent) with the signatures. Every record
 * is a field chip (fields.ts) that the report cards fill; a table row of one
 * list's chips repeats for each subject, assessment or area.
 *
 * Plain JSON in Rahat's schema, without Tiptap, so the server builds it;
 * hpc.test.ts checks each card against the editor's schema.
 */

import { fieldChip } from "./fields";

export const HPC_STAGES = ["foundational", "preparatory", "middle", "secondary"] as const;
export type HpcStage = (typeof HPC_STAGES)[number];

/** Each stage's layout name (the name its versions share) and the Classes it covers. */
export const HPC_STAGE_INFO: Record<HpcStage, { name: string; classes: string }> = {
  foundational: { name: "Foundational stage", classes: "Balvatika to Class 2" },
  preparatory: { name: "Preparatory stage", classes: "Classes 3 to 5" },
  middle: { name: "Middle stage", classes: "Classes 6 to 8" },
  secondary: { name: "Secondary stage", classes: "Classes 9 to 12" },
};

export function isHpcStage(v: unknown): v is HpcStage {
  return typeof v === "string" && (HPC_STAGES as readonly string[]).includes(v);
}

/** The stage whose layout carries this name, or null. */
export function stageNamed(name: string): HpcStage | null {
  return HPC_STAGES.find((s) => HPC_STAGE_INFO[s].name === name) ?? null;
}

/**
 * The stage whose card a Class prints, from its place in the standard list
 * (class_levels.standard_level: Class I is 1, pre-primary zero and below):
 * Balvatika to Class 2, Classes 3 to 5, 6 to 8, 9 to 12. Null for a Class
 * the admin said matches none of the list, or past Class 12.
 */
export function stageForLevel(level: number | null): HpcStage | null {
  if (level === null || !Number.isInteger(level) || level > 12) return null;
  if (level <= 2) return "foundational";
  if (level <= 5) return "preparatory";
  if (level <= 8) return "middle";
  return "secondary";
}

type Inline = { type: "text"; text: string; marks?: { type: "bold" }[] } | ReturnType<typeof fieldChip>;
type Block = Record<string, unknown>;

const text = (t: string): Inline => ({ type: "text", text: t });
const bold = (t: string): Inline => ({ type: "text", text: t, marks: [{ type: "bold" }] });
const chip = fieldChip;

function paragraph(parts: (Inline | string)[], align?: "center" | "right"): Block {
  const content = parts.map((p) => (typeof p === "string" ? text(p) : p));
  return { type: "paragraph", ...(align ? { attrs: { textAlign: align } } : {}), ...(content.length ? { content } : {}) };
}

function heading(level: 1 | 2 | 3, words: string, align?: "center"): Block {
  return { type: "heading", attrs: { level, ...(align ? { textAlign: align } : {}) }, content: [text(words)] };
}

type Cell = (Inline | string)[];

function row(cells: Cell[], o: { header?: boolean; widths?: number[] } = {}): Block {
  return {
    type: "tableRow",
    content: cells.map((parts, i) => ({
      type: o.header ? "tableHeader" : "tableCell",
      attrs: { colspan: 1, rowspan: 1, colwidth: o.widths ? [o.widths[i]!] : null },
      content: [paragraph(parts)],
    })),
  };
}

/**
 * Every table's columns add up to 636 pixels: the A4 page's text is 170 mm
 * (about 640 pixels) inside its border, and the cells' own borders need the
 * rest, or the table's right edge is cut off (the Mac check of 2 November
 * 2026).
 */
export const HPC_TABLE_WIDTH = 636;

/** A table with a header row of words and one row beneath it (chips that repeat, or one record each). */
function table(headers: string[], cells: Cell[], widths: number[]): Block {
  return { type: "table", content: [row(headers.map((h) => [h]), { header: true, widths }), row(cells, { widths })] };
}

/** Part A's facts about the child: label, record; label, record, in four columns. */
function details(): Block {
  const widths = [128, 190, 128, 190];
  const pairs: [string, string, string, string][] = [
    ["Name", "child.name", "Admission no.", "child.admission_no"],
    ["Class and Section", "child.class_section", "Roll no.", "child.roll_no"],
    ["Date of birth", "child.date_of_birth", "Session", "card.session"],
    ["Parents or guardians", "child.guardians", "Class teacher", "card.class_teacher"],
  ];
  return {
    type: "table",
    content: pairs.map(([a, ka, b, kb]) => row([[bold(a)], [chip(ka)], [bold(b)], [chip(kb)]], { widths })),
  };
}

function attendance(): Block[] {
  return [
    heading(3, "Attendance"),
    table(
      ["School days", "Present", "On leave", "Absent", "Attendance"],
      [[chip("attendance.school_days")], [chip("attendance.present")], [chip("attendance.leave")], [chip("attendance.absent")], [chip("attendance.percent")]],
      [127, 127, 127, 127, 128],
    ),
  ];
}

function areas(title: string, legend: string): Block[] {
  return [
    heading(3, title),
    paragraph([legend]),
    table(["Area", "Level"], [[chip("areas.name")], [chip("areas.level")]], [416, 220]),
  ];
}

function subjects(): Block[] {
  return [
    heading(3, "Subjects"),
    table(
      ["Subject", "Marks", "Grade", "Teacher's remark"],
      [[chip("subjects.name")], [chip("subjects.marks")], [chip("subjects.grade")], [chip("subjects.remark")]],
      [160, 100, 80, 296],
    ),
    heading(3, "Assessment record"),
    table(
      ["Subject", "Assessment", "Date", "Marks"],
      [[chip("assessments.subject")], [chip("assessments.name")], [chip("assessments.date")], [chip("assessments.marks")]],
      [158, 248, 110, 120],
    ),
  ];
}

function summary(childHeading: string): Block[] {
  return [
    heading(2, "Part C: Summary"),
    heading(3, "Class teacher's remarks"),
    paragraph([chip("words.class_teacher")]),
    heading(3, childHeading),
    paragraph([chip("words.child")]),
    heading(3, "Parent's feedback"),
    paragraph([chip("words.parent")]),
    heading(3, "Result of the year"),
    paragraph([chip("words.result")]),
    paragraph([]),
    {
      type: "table",
      content: [
        row(
          [
            [bold("Class teacher"), ": ", chip("card.class_teacher")],
            [bold("Principal"), ": ", chip("card.principal")],
            [bold("Parent or guardian")],
          ],
          { widths: [212, 212, 212] },
        ),
      ],
    },
  ];
}

const LEVELS = "Each area is recorded as Beginner, Proficient or Advanced.";

/** A stage's card as Rahat's JSON, ready to save as a draft layout or to look at. */
export function hpcLayoutBody(stage: HpcStage): Block {
  const info = HPC_STAGE_INFO[stage];
  const head: Block[] = [
    { type: "letterhead" },
    heading(1, "Holistic Progress Card", "center"),
    paragraph([`${info.name}: `, chip("card.report"), ", session ", chip("card.session")], "center"),
    paragraph([bold("Number"), " ", chip("card.number"), "    ", bold("Date"), " ", chip("card.date")]),
    paragraph([bold("Reporting period"), " ", chip("card.period")]),
    heading(2, "Part A: About the child"),
    details(),
    ...attendance(),
    heading(2, "Part B: Learning"),
  ];
  const learning: Block[] =
    stage === "foundational"
      ? areas("Learning areas", "Each area is recorded on the three levels of NCERT's Foundational card: Stream, Mountain and Sky.")
      : [...subjects(), ...areas("Other areas of learning", LEVELS)];
  return {
    type: "doc",
    content: [...head, ...learning, ...summary(stage === "foundational" || stage === "preparatory" ? "In the child's words" : "In the student's own words")],
  };
}
