/**
 * A model reads the LAYOUT of a school's student list where Rahat's code
 * could not tell it by itself, and proposes the Rahat team's answers for it
 * (capability 6, A4, part 2; the owner's answer 4a of 24 November 2026).
 * Plain code (lib/adapting/student-list.ts) still copies every name, number
 * and date; the model only says which row holds the headings, what each
 * column holds, which Class words the code could not read are, and which
 * Class and Section a sheet with none in its rows is for. This file is the
 * pure half: what the model is shown, the shape it answers in, and the code
 * that checks every answer against the sheet and keeps only answers that
 * make a better reading. The call itself is lib/adapting/student-layout-reader.ts.
 *
 * WHAT THE MODEL SEES. Only some rows: those above and at the headings, the
 * first few children's rows, and the rows the code could not place, each
 * cell cut short, with a phone number's digits after the first two and an
 * email's name hidden, since the layout needs neither.
 *
 * WHAT IS KEPT. The answers the code accepted join the Rahat team's answers
 * in the reading (StudentListAnswers), so the same file read again with them
 * makes the same records, and the download, which never calls the model,
 * matches the fingerprint. The note of what the model proposed, what it was
 * unsure of and what the code left out (LayoutNote) is kept beside them for
 * the page, which shows each proposal as Rahat's, for the team to check.
 * Nothing the model says is used for a child's admission day.
 *
 * Pure: no model, no Supabase, no React.
 */

import { z } from "zod";
import { tidy } from "./staff-list";
import {
  COLUMN_ROLES,
  classKey,
  columnProblems,
  readColumns,
  type Column,
  type ColumnRole,
  type StudentListReading,
  type UnreadClass,
} from "./student-list";
import { cleanClassChoice, cleanUnder, HEADINGS_ROW_MAX, type ClassAnswer, type StudentListAnswers } from "./list-proposals";

// ─── what the model answers ──────────────────────────────────────────────────

/**
 * The model's answer. Flat, with no lengths or ranges, as structured output
 * takes a schema; every value is checked here before it is used.
 */
export const LayoutSchema = z.object({
  headings_row: z.number().int().nullable(),
  columns: z.array(z.object({ column: z.string(), holds: z.enum(COLUMN_ROLES) })),
  classes: z.array(
    z.object({
      words: z.string(),
      kind: z.enum(["numbered", "named", "with_section", "none"]),
      level: z.number().int().nullable(),
      short_name: z.string().nullable(),
      class_words: z.string().nullable(),
      section: z.string().nullable(),
    }),
  ),
  under: z.string().nullable(),
  unsure: z.array(z.object({ about: z.string(), why: z.string() })),
});

export type ProposedLayout = z.infer<typeof LayoutSchema>;

/** What the model is asked to answer: only what the Rahat team has not answered and the code could not read. */
export type LayoutAsks = { headingsRow: boolean; columns: boolean; classes: boolean; under: boolean };

/** A list read with a set of answers: the headings row (from 0), the columns, the reading; null where no headings could be read. */
export type ListRead = { headings: number; columns: Column[]; reading: StudentListReading } | null;

/** One answer the model proposed and the code kept. */
export type LayoutProposal =
  | { what: "headingsRow"; row: number }
  | { what: "columns"; letters: string[] }
  | { what: "class"; key: string; words: string }
  | { what: "under"; words: string };

/** Why the code left out something the model proposed. */
export type LayoutDropReason =
  /** It names a row, a column or words the sheet does not have where it says. */
  | "notInSheet"
  /** It makes a Class I to XII of words that show no such number. */
  | "noNumber"
  /** It is not an answer a Class can take (a level out of range, a short name too long). */
  | "bad"
  /** Read with it, the list placed no more children and left no fewer rows to fix. */
  | "readNoBetter";

export type LayoutDrop = { what: LayoutProposal["what"]; words: string; why: LayoutDropReason };

/** The model's reading of the layout as the reading keeps it, for the page. */
export type LayoutNote =
  | { read: true; proposed: LayoutProposal[]; unsure: { about: string; why: string }[]; dropped: LayoutDrop[] }
  | { read: false; reason: "no_key" | "refused" | "failed" };

/** The most of the model's own notes kept, and their length. */
export const UNSURE_MAX = 10;
export const UNSURE_CHARS = 300;

// ─── when to ask ─────────────────────────────────────────────────────────────

/** Words the code could not read as a Class that the Rahat team has not answered. */
function unanswered(reading: StudentListReading, answers: StudentListAnswers): UnreadClass[] {
  const answered = new Set(answers.classes.map((a) => a.key));
  return reading.unread.filter((u) => u.key !== "" && !answered.has(u.key));
}

/**
 * What to ask the model, after the code read the list with the Rahat team's
 * answers; null where nothing is left for it. A headings row the team named
 * that holds nothing is theirs to correct, so the model is not asked then.
 */
export function layoutAsks(first: ListRead, answers: StudentListAnswers): LayoutAsks | null {
  if (first === null && answers.headingsRow !== null) return null;
  const columnsWrong = first === null || columnProblems(first.columns).length > 0;
  const noClass = first !== null && first.reading.problems.some((p) => p.kind === "noClass");
  const classColumn = first !== null && first.reading.notes.some((n) => n.kind === "classColumn");
  const words = first !== null && unanswered(first.reading, answers).length > 0;
  const asks: LayoutAsks = {
    headingsRow: answers.headingsRow === null && columnsWrong,
    columns: answers.columns === null && (columnsWrong || noClass || classColumn),
    classes: false,
    under: answers.under === null && noClass,
  };
  asks.classes = words || asks.headingsRow || asks.columns;
  return asks.headingsRow || asks.columns || asks.classes || asks.under ? asks : null;
}

// ─── what the model is shown ─────────────────────────────────────────────────

/** A column's letter as a spreadsheet shows it: A for the first, AA after Z. */
export function letterOf(index: number): string {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    letters = String.fromCharCode(65 + r) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** Rows above the headings shown, at most. */
const ROWS_ABOVE = 15;
/** Rows shown from the top of a list whose headings the code did not find. */
const ROWS_WITHOUT_HEADINGS = 25;
/** Children's rows shown under the headings. */
const FIRST_ROWS = 5;
/** Rows the code could not place shown, at most, and of them rows for the same words. */
const PROBLEM_ROWS = 20;
const ROWS_PER_WORDS = 2;
/** Rows shown in all, columns of each, and characters of each cell. */
const ROWS_MAX = 60;
const COLUMNS_SHOWN = 40;
const CELL_CHARS = 60;

/** A cell as the model sees it: one line, cut short, a phone number's digits after the first two and an email's name hidden. */
export function shownCell(cell: string): string {
  let t = String(cell).replace(/\s+/g, " ").trim();
  t = t.replace(/[^\s@,;]+@([^\s@,;]+)/g, "…@$1");
  t = t.replace(/\+?\d[\d ]{5,}\d/g, (m) => {
    const digits = m.replace(/\D/g, "");
    return digits.length >= 7 ? digits.slice(0, 2) + "X".repeat(digits.length - 2) : m;
  });
  const chars = Array.from(t);
  return chars.length > CELL_CHARS ? `${chars.slice(0, CELL_CHARS - 1).join("")}…` : t;
}

/** The rows (from 0) the model is shown, in order. */
export function sampleRows(rows: readonly (readonly string[])[], first: ListRead): number[] {
  const picked = new Set<number>();
  const filled = (r: number) => r >= 0 && r < rows.length && rows[r]!.some((w) => String(w).trim() !== "");
  if (first === null) {
    for (let r = 0; r < Math.min(rows.length, ROWS_WITHOUT_HEADINGS); r++) if (filled(r)) picked.add(r);
  } else {
    for (let r = Math.max(0, first.headings - ROWS_ABOVE); r <= first.headings; r++) if (filled(r)) picked.add(r);
    let shown = 0;
    for (let r = first.headings + 1; r < rows.length && shown < FIRST_ROWS; r++) {
      if (filled(r)) {
        picked.add(r);
        shown++;
      }
    }
    // Rows are counted from 1 in a reading.
    const problemRows: number[] = [];
    const perWords = new Map<string, number>();
    const add = (row: number, words: string | null) => {
      if (words !== null) {
        const seen = perWords.get(words) ?? 0;
        if (seen >= ROWS_PER_WORDS) return;
        perWords.set(words, seen + 1);
      }
      if (!problemRows.includes(row)) problemRows.push(row);
    };
    for (const u of first.reading.unread) for (const row of u.rows) add(row, `class:${u.key}`);
    for (const p of first.reading.problems) {
      if (p.kind === "noClass") add(p.row, "noClass");
      else if (p.kind === "notAChild" || p.kind === "twoSections") add(p.row, `${p.kind}:${p.words}`);
    }
    for (const n of first.reading.notes) {
      if (n.kind === "group") add(n.row, `group:${n.words}`);
      else if (n.kind === "classColumn") for (const row of n.rows) add(row, `column:${n.heading}`);
    }
    for (const row of problemRows.slice(0, PROBLEM_ROWS)) if (filled(row - 1)) picked.add(row - 1);
  }
  return [...picked].sort((a, b) => a - b).slice(0, ROWS_MAX);
}

/** The rows as lines: "Row 3: A "S.No." | B "Name"", filled cells only, with "…" where rows are skipped. */
export function sampleText(rows: readonly (readonly string[])[], picked: readonly number[]): string {
  const lines: string[] = [];
  let last = -1;
  for (const r of picked) {
    if (last >= 0 && r > last + 1) lines.push("…");
    const cells = rows[r]!.slice(0, COLUMNS_SHOWN)
      .map((cell, i) => ({ letter: letterOf(i), words: shownCell(cell) }))
      .filter((c) => c.words !== "")
      .map((c) => `${c.letter} ${JSON.stringify(c.words)}`);
    lines.push(`Row ${r + 1}: ${cells.join(" | ")}`);
    last = r;
  }
  return lines.join("\n");
}

/** What each column role means, for the model. */
const ROLE_MEANINGS: Record<ColumnRole, string> = {
  skip: "anything else: a serial number, gender, address, religion, category, blood group, house, a remark",
  name: "the child's whole name",
  firstName: "the child's first name, where the name is split",
  middleName: "the child's middle name, where the name is split",
  lastName: "the child's last name or surname, where the name is split",
  admissionNo: "the admission, registration, scholar or student ID number (such as GV/2019/014 or STD001)",
  rollNo: "the roll number in the Section",
  class: "the Class (Class 8, VIII, Nursery), alone or with the Section (VIII-B)",
  section: "the Section alone (B, Rose)",
  dateOfBirth: "the date of birth",
  admittedOn: "the date of admission",
  admittedClass: "the Class the child was admitted into",
  fatherName: "the father's name",
  fatherPhone: "the father's phone",
  fatherEmail: "the father's email",
  motherName: "the mother's name",
  motherPhone: "the mother's phone",
  motherEmail: "the mother's email",
  guardianName: "a guardian's name",
  guardianRelation: "how the guardian is related to the child",
  guardianPhone: "the guardian's phone",
  guardianEmail: "the guardian's email",
  phone: "a phone for the family that does not say whose",
  email: "an email for the family that does not say whose",
};

/** A reading's rows the code could not place, in words for the model. */
function problemLines(first: NonNullable<ListRead>): string[] {
  const lines: string[] = [];
  const noClass = first.reading.problems.filter((p) => p.kind === "noClass").map((p) => p.row);
  if (noClass.length > 0) lines.push(`- Rows with no Class in their own cells or in a heading above them: ${rowList(noClass)}.`);
  const notAChild = first.reading.problems.filter((p) => p.kind === "notAChild");
  for (const p of notAChild.slice(0, 10)) if (p.kind === "notAChild") lines.push(`- Row ${p.row}, ${JSON.stringify(shownCell(p.words))}, is not a child's row and not a heading the code knows.`);
  for (const n of first.reading.notes) {
    if (n.kind === "classColumn") lines.push(`- Column "${n.heading}" holds a Class or a Section in words in rows ${rowList(n.rows)}, but the code was not told to read it.`);
    if (n.kind === "group") lines.push(`- Row ${n.row}, ${JSON.stringify(shownCell(n.words))}, was read as naming the Class and Section of the rows under it.`);
  }
  return lines;
}

/** Rows as a short list: "4, 9, 12 and 30 more". */
function rowList(rows: readonly number[]): string {
  const sorted = [...rows].sort((a, b) => a - b);
  return sorted.length > 8 ? `${sorted.slice(0, 8).join(", ")} and ${sorted.length - 8} more` : sorted.join(", ");
}

/** The message the model is sent: the rows it is shown, what the code read, what the team answered, and what it is asked. */
export function layoutAskText(
  rows: readonly (readonly string[])[],
  first: ListRead,
  answers: StudentListAnswers,
  asks: LayoutAsks,
  fileName: string,
): string {
  const parts: string[] = [];
  parts.push(`The file: ${JSON.stringify(shownCell(fileName))}.`);
  parts.push(`Some rows of the sheet (row number, then each filled cell with its column letter):\n${sampleText(rows, sampleRows(rows, first))}`);
  const read: string[] = [];
  if (first === null) {
    read.push("- It found no row of headings it knows.");
  } else {
    read.push(`- The headings are on row ${first.headings + 1}.`);
    read.push(`- The columns, as it read them: ${first.columns.map((c) => `${letterOf(c.index)} ${JSON.stringify(shownCell(c.heading))} ${c.role}`).join("; ")}.`);
    for (const x of columnProblems(first.columns)) read.push(x.kind === "noName" ? "- No column holds the child's name." : `- Two columns hold ${x.role}.`);
    const words = unanswered(first.reading, answers);
    if (words.length > 0) read.push(`- Words it could not read as a Class: ${words.slice(0, 40).map((u) => `${JSON.stringify(shownCell(u.words))} (rows ${rowList(u.rows)})`).join("; ")}.`);
    read.push(...problemLines(first));
    read.push(`- Children's rows it could place: ${first.reading.records.children.length} of ${new Set([...first.reading.children.map((c) => c.row), ...first.reading.problems.map((p) => p.row)]).size}.`);
  }
  parts.push(`What Rahat's code read:\n${read.join("\n")}`);
  const given: string[] = [];
  if (answers.headingsRow !== null) given.push("the headings row");
  if (answers.columns !== null) given.push("what each column holds");
  if (answers.classes.length > 0) given.push(`which Class ${answers.classes.map((a) => JSON.stringify(shownCell(a.words))).join(", ")} ${answers.classes.length === 1 ? "is" : "are"}`);
  if (answers.under !== null) given.push("the Class and Section the whole sheet is for");
  if (given.length > 0) parts.push(`The Rahat team has already answered ${given.join("; ")}: leave these to them.`);
  const asked: string[] = [];
  if (asks.headingsRow) asked.push("headings_row");
  if (asks.columns) asked.push("columns");
  if (asks.classes) asked.push("classes");
  if (asks.under) asked.push("under");
  parts.push(`Answer: ${asked.join(", ")}. Leave everything else empty or null.`);
  if (asks.columns) parts.push(`What a column can hold:\n${COLUMN_ROLES.map((r) => `- ${r}: ${ROLE_MEANINGS[r]}`).join("\n")}`);
  return parts.join("\n\n");
}

// ─── checking the model's answer ─────────────────────────────────────────────

/** Words compared without case or extra spaces. */
const plain = (words: string) => tidy(words).toLowerCase();

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];
const CARDINALS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const ROMANS = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];

/** Whether words show the number of Class `level`: 8, 8th, VIII, eight or eighth, as a word of their own. */
export function showsNumber(words: string, level: number): boolean {
  const tokens = plain(words).split(/[^a-z0-9]+/).filter(Boolean);
  const n = String(level);
  return tokens.some((t) => t === n || t.replace(/(st|nd|rd|th)$/, "") === n || t === ROMANS[level - 1] || t === CARDINALS[level - 1] || t === ORDINALS[level - 1]);
}

/** The headings row's columns with the model's roles where it gave one; the letters it changed; and letters that name no heading. */
function proposedColumns(rows: readonly (readonly string[])[], headings: number, proposed: ProposedLayout["columns"]): { roles: ColumnRole[]; changed: string[]; strays: string[] } {
  const guessed = readColumns(rows[headings]!);
  const byLetter = new Map(proposed.filter((c) => (COLUMN_ROLES as readonly string[]).includes(c.holds)).map((c) => [c.column.trim().toUpperCase(), c.holds]));
  const letters = new Set(guessed.map((c) => letterOf(c.index)));
  const strays = [...byLetter.keys()].filter((l) => !letters.has(l));
  const roles = guessed.map((c) => byLetter.get(letterOf(c.index)) ?? c.role);
  const changed = guessed.filter((c, i) => roles[i] !== c.role).map((c) => letterOf(c.index));
  return { roles, changed, strays };
}

/** The model's answers for Class words, checked against the words the reading could not read. */
function proposedClasses(proposed: ProposedLayout["classes"], read: NonNullable<ListRead>, answers: StudentListAnswers): { classes: ClassAnswer[]; dropped: LayoutDrop[] } {
  const open = new Map(unanswered(read.reading, answers).map((u) => [u.key, u]));
  const classes = new Map<string, ClassAnswer>();
  const dropped: LayoutDrop[] = [];
  for (const c of proposed) {
    const key = classKey(c.words);
    const unread = open.get(key);
    // Words the code read by itself, or the Rahat team answered, are not the model's to answer: passed over without a note.
    if (!unread) continue;
    let choice: ReturnType<typeof cleanClassChoice> = null;
    let why: LayoutDropReason = "bad";
    switch (c.kind) {
      case "numbered":
        if (c.level !== null && showsNumber(unread.words, c.level)) choice = cleanClassChoice({ kind: "numbered", level: c.level });
        else why = "noNumber";
        break;
      case "named":
        // A Class of the school's own comes before Class I, or nowhere: a Class I to XII is numbered.
        if (c.level === null || (c.level >= -3 && c.level <= 0)) choice = cleanClassChoice({ kind: "named", level: c.level, shortName: c.short_name });
        break;
      case "with_section": {
        const inWords = (part: string | null) => part === null || (tidy(part) !== "" && plain(unread.words).includes(plain(part)));
        if (c.class_words !== null && inWords(c.class_words) && inWords(c.section)) choice = cleanClassChoice({ kind: "withSection", classWords: c.class_words, section: c.section });
        else why = "notInSheet";
        break;
      }
      case "none":
        choice = { kind: "none" };
        break;
    }
    if (choice === null) dropped.push({ what: "class", words: unread.words, why });
    else classes.set(key, { key, words: unread.words, choice });
  }
  return { classes: [...classes.values()], dropped };
}

/** Whether a reading is better than another: more children placed, or as many with fewer rows to fix. */
export function readsBetter(a: ListRead, b: ListRead): boolean {
  if (a === null) return false;
  // Where the code read no headings, a reading is better only if it places a child.
  if (b === null) return a.reading.records.children.length > 0;
  const ca = a.reading.records.children.length;
  const cb = b.reading.records.children.length;
  return ca > cb || (ca === cb && new Set(a.reading.problems.map((p) => p.row)).size < new Set(b.reading.problems.map((p) => p.row)).size);
}

/** Every token of words appears in the text: how "VIII-B" is known to come from the sheet's title or its file's name. */
function tokensIn(words: string, text: string): boolean {
  const tokens = plain(words).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const hay = plain(text);
  return tokens.length > 0 && tokens.every((t) => hay.includes(t));
}

/**
 * Checks the model's answer against the sheet and keeps what makes a better
 * reading. The structure it proposes (the headings row, the columns, the
 * sheet's Class and Section) and its answers for Class words are tried
 * together; if that reads no better than the code alone, its answers for
 * Class words are tried on the code's own structure. What reads no better
 * is left out, and so is anything not asked, not in the sheet or not an
 * answer: the reading and its answers come back with a note of each.
 */
export function adoptLayout(
  proposed: ProposedLayout,
  context: {
    rows: readonly (readonly string[])[];
    answers: StudentListAnswers;
    first: ListRead;
    asks: LayoutAsks;
    fileName: string;
    read: (answers: StudentListAnswers) => ListRead;
  },
): { answers: StudentListAnswers; read: ListRead; note: LayoutNote } {
  const { rows, answers, first, asks } = context;
  const dropped: LayoutDrop[] = [];
  const structure: Partial<Pick<StudentListAnswers, "headingsRow" | "columns" | "under">> = {};
  const structureProposals: LayoutProposal[] = [];

  let headings = first?.headings ?? null;
  if (asks.headingsRow && proposed.headings_row !== null) {
    const n = proposed.headings_row;
    const inSheet = Number.isInteger(n) && n >= 1 && n <= Math.min(rows.length, HEADINGS_ROW_MAX) && rows[n - 1]!.some((w) => String(w).trim() !== "");
    if (!inSheet) dropped.push({ what: "headingsRow", words: String(n), why: "notInSheet" });
    else if (first === null || n !== first.headings + 1) {
      structure.headingsRow = n;
      headings = n - 1;
      structureProposals.push({ what: "headingsRow", row: n });
    }
  }
  if (asks.columns && proposed.columns.length > 0) {
    if (headings === null) {
      dropped.push({ what: "columns", words: "", why: "notInSheet" });
    } else {
      const { roles, changed, strays } = proposedColumns(rows, headings, proposed.columns);
      for (const letter of strays) dropped.push({ what: "columns", words: letter, why: "notInSheet" });
      if (changed.length > 0) {
        structure.columns = roles;
        structureProposals.push({ what: "columns", letters: changed });
      }
    }
  }
  if (asks.under && proposed.under !== null && tidy(proposed.under) !== "") {
    const under = cleanUnder(proposed.under);
    const top = rows.slice(0, Math.max(1, (headings ?? 0) + 1)).map((r) => r.join(" ")).join(" ");
    if (under === "bad" || under === null) dropped.push({ what: "under", words: proposed.under, why: "bad" });
    else if (!tokensIn(under, `${top} ${context.fileName}`)) dropped.push({ what: "under", words: under, why: "notInSheet" });
    else {
      structure.under = under;
      structureProposals.push({ what: "under", words: under });
    }
  }

  const unsure = proposed.unsure
    .filter((u) => tidy(u.about) !== "" || tidy(u.why) !== "")
    .slice(0, UNSURE_MAX)
    .map((u) => ({ about: Array.from(tidy(u.about)).slice(0, UNSURE_CHARS).join(""), why: Array.from(tidy(u.why)).slice(0, UNSURE_CHARS).join("") }));
  const withClasses = (base: StudentListAnswers, read: NonNullable<ListRead>) => {
    const found = proposedClasses(asks.classes ? proposed.classes : [], read, base);
    return { answers: found.classes.length > 0 ? { ...base, classes: [...base.classes, ...found.classes] } : base, classes: found.classes, dropped: found.dropped };
  };
  const classProposals = (classes: readonly ClassAnswer[]): LayoutProposal[] => classes.map((c) => ({ what: "class", key: c.key, words: c.words }));

  // Tried from the most the model proposed to the least: its whole structure,
  // then without its columns, then its sheet's Class and Section alone, then
  // none of its structure; each with its answers for the Class words that
  // reading leaves unread. The first that reads better than the code alone is kept.
  type Piece = "headingsRow" | "columns" | "under";
  const pieces = Object.keys(structure) as Piece[];
  const subsets: Piece[][] = [];
  for (const subset of [pieces, pieces.filter((k) => k !== "columns"), pieces.filter((k) => k === "under"), []]) {
    if (!subsets.some((x) => x.length === subset.length && x.every((k) => subset.includes(k)))) subsets.push(subset);
  }
  let lastDropped: LayoutDrop[] = [];
  for (const subset of subsets) {
    const shaped: StudentListAnswers = { ...answers, ...Object.fromEntries(subset.map((k) => [k, structure[k]])) };
    const shapedRead = subset.length > 0 ? context.read(shaped) : first;
    if (shapedRead === null) continue;
    const found = withClasses(shaped, shapedRead);
    lastDropped = found.dropped;
    const proposals = [...structureProposals.filter((p) => (subset as string[]).includes(p.what)), ...classProposals(found.classes)];
    if (proposals.length === 0) continue;
    const read = found.classes.length > 0 ? context.read(found.answers) : shapedRead;
    if (!readsBetter(read, first)) continue;
    const left = structureProposals.filter((p) => !(subset as string[]).includes(p.what)).map((p): LayoutDrop => ({ what: p.what, words: proposalWords(p), why: "readNoBetter" }));
    return { answers: found.answers, read, note: { read: true, proposed: proposals, unsure, dropped: [...dropped, ...found.dropped, ...left] } };
  }
  // Nothing read better: every answer that passed the checks is left out, and said so.
  const tried = first !== null ? withClasses(answers, first) : { classes: [], dropped: lastDropped };
  const notBetter = [...structureProposals, ...classProposals(tried.classes)].map((p): LayoutDrop => ({ what: p.what, words: proposalWords(p), why: "readNoBetter" }));
  return { answers, read: first, note: { read: true, proposed: [], unsure, dropped: [...dropped, ...tried.dropped, ...notBetter] } };
}

/** A proposal's words, for a note of it left out. */
function proposalWords(p: LayoutProposal): string {
  switch (p.what) {
    case "headingsRow":
      return String(p.row);
    case "columns":
      return p.letters.join(", ");
    case "class":
    case "under":
      return p.words;
  }
}
