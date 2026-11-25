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
  readsAsClass,
  readsAsClassCell,
  readsAsNamedClass,
  type ClassChoice,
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
  /** It makes a Class of the school's own of words that show a Class I to XII. */
  | "showsNumber"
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
  // Everything before every "@", back to a space and across one space typed before the "@" ("ramesh @gmail.com"),
  // is hidden: two emails run together ("father@gmail.com/mother@gmail.com") cannot be told apart, so the first
  // one's domain goes too ("…@…@gmail.com").
  t = t.replace(/[^\s@]+ ?@/g, "…@");
  t = t.replace(/\+?\(?\d[\d ().-]{5,}\d/g, (m) => {
    // A date written with hyphens or dots (2013-11-30, 30.11.2013) is a date, not a phone.
    if (/^\d{1,4}[-.]\d{1,2}[-.]\d{1,4}$/.test(m)) return m;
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

/** Words that name a Class before Class I: "Prep-II" or "KG 2" is not Class II. */
const PRE_PRIMARY_WORDS = new Set(["prep", "pre", "preprimary", "kg", "lkg", "ukg", "nursery", "nur", "play", "playgroup", "playschool", "balvatika", "bal", "vatika", "pp", "kindergarten", "montessori", "toddlers"]);

/** Whether words show the number of Class `level`: 8, 8th, VIII, eight or eighth, as a word of their own, and name no Class before Class I. */
export function showsNumber(words: string, level: number): boolean {
  const tokens = plain(words).split(/[^a-z0-9]+/).filter(Boolean);
  if (tokens.some((t) => PRE_PRIMARY_WORDS.has(t))) return false;
  const n = String(level);
  return tokens.some((t) => t === n || t.replace(/(st|nd|rd|th)$/, "") === n || t === ROMANS[level - 1] || t === CARDINALS[level - 1] || t === ORDINALS[level - 1]);
}

/** Whether words show a Class I to XII; never where they also hold a word for a Class before Class I ("KG Lotus 2"). */
function showsClassNumber(words: string): boolean {
  for (let level = 1; level <= 12; level++) if (showsNumber(words, level)) return true;
  return false;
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

/** A Class of the school's own comes before Class I, or nowhere: a Class I to XII is numbered. */
const beforeClassOne = (level: number | null) => level === null || (level >= -3 && level <= 0);

/**
 * The model's answers for Class words, checked against the words the reading
 * could not read. An answer that names a Class with its Section is taken in
 * the two shapes the model gives it besides the one the reader takes (the
 * paid try of 24 November 2026): with the Section left at the end of the
 * Class words ("Class IX-A" with Section "A"), which are then read without it;
 * and with Class words the code cannot read alone ("KG" of "KG Lotus", which
 * may be LKG or UKG), which then also get an answer of their own, as a Class
 * of the school's own at the level the model gave, or none, for the Rahat
 * team to check. `madeFor` names, for each such Class, the answers with a
 * Section it was made for.
 */
function proposedClasses(
  proposed: ProposedLayout["classes"],
  read: NonNullable<ListRead>,
  answers: StudentListAnswers,
): { classes: ClassAnswer[]; dropped: LayoutDrop[]; madeFor: Map<string, Set<string>> } {
  // The model is shown words cut short past 60 characters, and copies them as shown: its answer is matched on either.
  const open = new Map<string, UnreadClass>();
  for (const u of unanswered(read.reading, answers)) {
    open.set(u.key, u);
    const shown = classKey(shownCell(u.words));
    if (shown !== "" && !open.has(shown)) open.set(shown, u);
  }
  const classes = new Map<string, ClassAnswer>();
  const dropped: LayoutDrop[] = [];
  // Answers with a Section are checked last, against every Class answer the team and the model gave.
  const withSection: { unread: UnreadClass; c: ProposedLayout["classes"][number]; at: number }[] = [];
  // Where the model answered the same words twice, its last answer that passes wins, with a Section or not.
  const setAt = new Map<string, number>();
  for (const [at, c] of proposed.entries()) {
    const unread = open.get(classKey(c.words));
    // Words the code read by itself, or the Rahat team answered, are not the model's to answer: passed over without a note.
    if (!unread) continue;
    if (c.kind === "with_section") {
      withSection.push({ unread, c, at });
      continue;
    }
    let choice: ReturnType<typeof cleanClassChoice> = null;
    let why: LayoutDropReason = "bad";
    switch (c.kind) {
      case "numbered":
        if (c.level !== null && showsNumber(unread.words, c.level)) choice = cleanClassChoice({ kind: "numbered", level: c.level });
        else why = "noNumber";
        break;
      case "named":
        // Words that show a Class I to XII ("Rose House 8") are that Class, never one of the school's own, as ownClassFor holds.
        if (showsClassNumber(unread.words)) why = "showsNumber";
        else if (beforeClassOne(c.level)) choice = cleanClassChoice({ kind: "named", level: c.level, shortName: c.short_name });
        break;
      case "none":
        choice = { kind: "none" };
        break;
    }
    if (choice === null) {
      dropped.push({ what: "class", words: unread.words, why });
    } else {
      classes.set(unread.key, { key: unread.key, words: unread.words, choice });
      setAt.set(unread.key, at);
    }
  }
  const choices = new Map<string, ClassChoice>([...answers.classes, ...classes.values()].map((a) => [a.key, a.choice]));
  const pairs = new Map<string, { answer: ClassAnswer; from: Set<string> }>();
  for (const { unread, c, at } of withSection) {
    if ((setAt.get(unread.key) ?? -1) > at) continue;
    const inWords = (part: string | null) => part === null || wordsRunIn(part, unread.words);
    const classWords = c.class_words;
    const fits = classWords !== null && inWords(classWords) && inWords(c.section);
    const own = fits ? classWordsOf(classWords, c.section, choices) : null;
    const choice = own !== null ? cleanClassChoice({ kind: "withSection", classWords: own, section: c.section }) : null;
    if (choice === null || choice.kind !== "withSection") {
      dropped.push({ what: "class", words: unread.words, why: fits ? "bad" : "notInSheet" });
      continue;
    }
    classes.set(unread.key, { key: unread.key, words: unread.words, choice });
    setAt.set(unread.key, at);
    const pair = ownClassFor(choice.classWords, c, choices, open);
    if (pair) {
      const held = pairs.get(pair.key);
      if (held) held.from.add(unread.key);
      else pairs.set(pair.key, { answer: pair, from: new Set([unread.key]) });
    }
  }
  const madeFor = new Map<string, Set<string>>();
  for (const [key, { answer, from }] of pairs) {
    if (classes.has(key)) continue;
    classes.set(key, answer);
    madeFor.set(key, from);
  }
  return { classes: [...classes.values()], dropped, madeFor };
}

/**
 * Class words without the Section the model also left at their end, where the
 * code cannot read them whole: "Class IX-A" with Section "A" is "Class IX".
 * The words as they are where they read as a Class, do not end with the
 * Section, or are nothing but it. Null where the Section is a numeral after a
 * Class known by its name ("Prep-II" with Section "II"): the numeral is as
 * likely the rest of the Class's name, as the reader holds
 * (readClassAndSection), so the answer cannot be told apart.
 */
function classWordsOf(classWords: string, section: string | null, choices: ReadonlyMap<string, ClassChoice>): string | null {
  if (section === null || readsAsClass(classWords, choices)) return classWords;
  const need = tokensOf(section);
  const found = [...tidy(classWords).matchAll(/[\p{L}\p{N}]+/gu)];
  if (need.length === 0 || found.length <= need.length) return classWords;
  const tail = found.slice(-need.length);
  if (!tail.every((m, i) => m[0].toLowerCase() === need[i])) return classWords;
  const before = tidy(classWords)
    .slice(0, tail[0]!.index)
    .replace(/[^\p{L}\p{N}]+$/u, "");
  const numeral = need.length === 1 && /^(\d+|[ivx]+)$/.test(need[0]!);
  if (numeral && (readsAsNamedClass(before, choices) || tokensOf(before).some((t) => PRE_PRIMARY_WORDS.has(t)))) return null;
  return before;
}

/**
 * An answer of its own for the Class words of an answer with a Section, where
 * the code cannot read them alone and no answer says which Class they are
 * ("KG"): a Class of the school's own, at the level the model gave if it is
 * before Class I, else at none. None where the code reads the words as a
 * Class, with its Section or not ("8B", "XA"), where they show a Class I to
 * XII (that is a numbered Class, never one of the school's own), or where
 * they hold nothing an answer can name. The model's short name was given for
 * the Class and Section together, so the new Class takes none.
 */
function ownClassFor(classWords: string, c: ProposedLayout["classes"][number], choices: ReadonlyMap<string, ClassChoice>, open: ReadonlyMap<string, UnreadClass>): ClassAnswer | null {
  if (readsAsClassCell(classWords, choices)) return null;
  const key = classKey(classWords);
  if (key === "" || choices.has(key)) return null;
  if (showsClassNumber(classWords)) return null;
  const level = c.level !== null && Number.isInteger(c.level) && beforeClassOne(c.level) ? c.level : null;
  const choice = cleanClassChoice({ kind: "named", level });
  if (choice === null) return null;
  // Where the Class words are also unread on their own, the answer shows them as the list writes them.
  const unread = open.get(key);
  return { key, words: unread?.key === key ? unread.words : tidy(classWords), choice };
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

/** Words as their own tokens: letters and digits, without case. */
function tokensOf(words: string): string[] {
  return plain(words).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** Every word of `words` is a word of the text, or all of them run together are ("8-B" in "8B.xlsx"): how "VIII-B" is known to come from the sheet's title or its file's name. */
function wordsIn(words: string, text: string): boolean {
  const tokens = tokensOf(words);
  const hay = new Set(tokensOf(text));
  return tokens.length > 0 && (tokens.every((t) => hay.has(t)) || hay.has(tokens.join("")));
}

/** The words of `part` stand together, in order, among the words of `words`: "VIII" and "B" in "Class VIII-B Student List", never "A" in "Class Rose". */
function wordsRunIn(part: string, words: string): boolean {
  const need = tokensOf(part);
  const have = tokensOf(words);
  if (need.length === 0) return false;
  for (let i = 0; i + need.length <= have.length; i++) if (need.every((t, j) => have[i + j] === t)) return true;
  return false;
}

/** The Rahat team's answers with some of the model's: the structure pieces and Class answers chosen. */
type Chosen = { headings: boolean; columns: Map<string, ColumnRole>; under: boolean; classes: ClassAnswer[] };

/**
 * Checks the model's answer against the sheet and keeps only what makes a
 * better reading. Anything not in the sheet or not an answer is left out
 * first. Then the structure it proposes is tried from the most to the least
 * (the headings row, the columns and the sheet's Class and Section; then
 * without the columns; then the sheet's Class and Section alone; then none),
 * each with its answers for the Class words that reading leaves unread, and
 * the first that reads better than the code alone is taken. Each of its
 * pieces must then earn its place, taken away in turn: what the code could
 * not read (a column it left out, the sheet's Class, a Class word) stays
 * unless the reading is better without it, and what overrides the code's own
 * reading (a column it had named, a headings row it had found) stays only
 * where the reading is worse without it, so a column the model relabelled
 * for nothing (a father's phone made the mother's) is never kept beside an
 * answer that helped. The reading and its answers come back with a note of
 * what was kept and what was left out.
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

  // The headings row (counted from 1), where the model moved it.
  let modelRow: number | null = null;
  if (asks.headingsRow && proposed.headings_row !== null) {
    const n = proposed.headings_row;
    const inSheet = Number.isInteger(n) && n >= 1 && n <= Math.min(rows.length, HEADINGS_ROW_MAX) && rows[n - 1]!.some((w) => String(w).trim() !== "");
    if (!inSheet) dropped.push({ what: "headingsRow", words: String(n), why: "notInSheet" });
    else if (first === null || n !== first.headings + 1) modelRow = n;
  }
  // The columns it relabelled, on the headings row in use.
  const columns = new Map<string, ColumnRole>();
  const rowAt = modelRow !== null ? modelRow - 1 : (first?.headings ?? null);
  if (asks.columns && proposed.columns.length > 0) {
    if (rowAt === null) {
      dropped.push({ what: "columns", words: "", why: "notInSheet" });
    } else {
      const { roles, changed, strays } = proposedColumns(rows, rowAt, proposed.columns);
      for (const letter of strays) dropped.push({ what: "columns", words: letter, why: "notInSheet" });
      const guessed = readColumns(rows[rowAt]!);
      guessed.forEach((c, i) => {
        if (changed.includes(letterOf(c.index))) columns.set(letterOf(c.index), roles[i]!);
      });
    }
  }
  // The Class and Section of the whole sheet, in words its title rows or its file's name hold.
  let under: string | null = null;
  if (asks.under && proposed.under !== null && tidy(proposed.under) !== "") {
    const cleaned = cleanUnder(proposed.under);
    const top = rows.slice(0, Math.max(1, (rowAt ?? 0) + 1)).map((r) => r.join(" ")).join(" ");
    if (cleaned === "bad" || cleaned === null) dropped.push({ what: "under", words: proposed.under, why: "bad" });
    else if (!wordsIn(cleaned, `${top} ${context.fileName}`)) dropped.push({ what: "under", words: cleaned, why: "notInSheet" });
    else under = cleaned;
  }

  const unsure = proposed.unsure
    .filter((u) => tidy(u.about) !== "" || tidy(u.why) !== "")
    .slice(0, UNSURE_MAX)
    .map((u) => ({ about: Array.from(tidy(u.about)).slice(0, UNSURE_CHARS).join(""), why: Array.from(tidy(u.why)).slice(0, UNSURE_CHARS).join("") }));

  const answersOf = (c: Chosen): StudentListAnswers => {
    const out: StudentListAnswers = { ...answers };
    if (c.headings) out.headingsRow = modelRow;
    // Columns are relabelled on the row the model named, so they go only with it.
    if (c.columns.size > 0 && rowAt !== null) out.columns = readColumns(rows[rowAt]!).map((col) => c.columns.get(letterOf(col.index)) ?? col.role);
    if (c.under) out.under = under;
    if (c.classes.length > 0) out.classes = [...answers.classes, ...c.classes];
    return out;
  };
  const atoms = (c: Chosen) => Number(c.headings) + c.columns.size + Number(c.under) + c.classes.length;
  const proposalsOf = (c: Chosen): LayoutProposal[] => [
    ...(c.headings && modelRow !== null ? [{ what: "headingsRow" as const, row: modelRow }] : []),
    ...(c.columns.size > 0 ? [{ what: "columns" as const, letters: [...c.columns.keys()] }] : []),
    ...(c.under && under !== null ? [{ what: "under" as const, words: under }] : []),
    ...c.classes.map((x) => ({ what: "class" as const, key: x.key, words: x.words })),
  ];
  const leftOut = (all: Chosen, kept: Chosen): LayoutDrop[] => {
    const kept_ = new Set(proposalsOf(kept).map((p) => (p.what === "class" ? `class:${p.key}` : p.what)));
    const gone = [...all.columns.keys()].filter((l) => !kept.columns.has(l));
    return [
      ...(all.headings && !kept.headings ? [{ what: "headingsRow" as const, words: String(modelRow), why: "readNoBetter" as const }] : []),
      ...(gone.length > 0 ? [{ what: "columns" as const, words: gone.join(", "), why: "readNoBetter" as const }] : []),
      ...(all.under && !kept.under ? [{ what: "under" as const, words: under ?? "", why: "readNoBetter" as const }] : []),
      ...all.classes.filter((x) => !kept_.has(`class:${x.key}`)).map((x) => ({ what: "class" as const, words: x.words, why: "readNoBetter" as const })),
    ];
  };
  const whole: Chosen = { headings: modelRow !== null, columns, under: under !== null, classes: [] };
  const tried = new Map<string, ClassAnswer>();
  let classDrops: LayoutDrop[] = [];

  const candidates: Chosen[] = [];
  for (const c of [whole, { ...whole, columns: new Map<string, ColumnRole>() }, { headings: false, columns: new Map<string, ColumnRole>(), under: whole.under, classes: [] }, { headings: false, columns: new Map<string, ColumnRole>(), under: false, classes: [] }]) {
    if (!candidates.some((x) => x.headings === c.headings && x.columns.size === c.columns.size && x.under === c.under)) candidates.push(c);
  }
  for (const candidate of candidates) {
    const shapedRead = atoms(candidate) > 0 ? context.read(answersOf(candidate)) : first;
    if (shapedRead === null) continue;
    const found = proposedClasses(asks.classes ? proposed.classes : [], shapedRead, answersOf(candidate));
    classDrops = found.dropped;
    for (const x of found.classes) tried.set(x.key, x);
    let chosen: Chosen = { ...candidate, classes: found.classes };
    if (atoms(chosen) === 0) continue;
    let read = found.classes.length > 0 ? context.read(answersOf(chosen)) : shapedRead;
    if (!readsBetter(read, first)) continue;
    // Each piece earns its place, taken away in turn. What the code could not
    // read (a column it left out, the sheet's Class, a Class word, headings it
    // never found) stays unless the reading is better without it; what
    // overrides the code's own reading (a column it had named, its headings
    // row) stays only where the reading is worse without it.
    const guessed = new Map(rowAt === null ? [] : readColumns(rows[rowAt]!).map((col) => [letterOf(col.index), col.role]));
    const without = (next: Chosen, overrides: boolean) => {
      const again = context.read(answersOf(next));
      if (overrides ? !readsBetter(read, again) : readsBetter(again, read)) {
        chosen = next;
        read = again;
      }
    };
    for (const letter of [...chosen.columns.keys()]) {
      const fewer = new Map(chosen.columns);
      fewer.delete(letter);
      without({ ...chosen, columns: fewer }, (guessed.get(letter) ?? "skip") !== "skip");
    }
    if (chosen.under) without({ ...chosen, under: false }, false);
    if (chosen.headings && chosen.columns.size === 0) without({ ...chosen, headings: false }, first !== null);
    for (const x of [...chosen.classes]) without({ ...chosen, classes: chosen.classes.filter((y) => y !== x) }, false);
    // A Class of the school's own made for answers with a Section that were all taken away stays only where the reading is worse without it.
    for (const [key, from] of found.madeFor) {
      const x = chosen.classes.find((y) => y.key === key);
      if (x && !chosen.classes.some((y) => from.has(y.key))) without({ ...chosen, classes: chosen.classes.filter((y) => y !== x) }, true);
    }
    const all: Chosen = { ...whole, classes: found.classes };
    return { answers: answersOf(chosen), read, note: { read: true, proposed: proposalsOf(chosen), unsure, dropped: [...dropped, ...classDrops, ...leftOut(all, chosen)] } };
  }
  // Nothing read better: every answer that passed the checks is left out, and said so.
  const nothing: Chosen = { headings: false, columns: new Map(), under: false, classes: [] };
  return { answers, read: first, note: { read: true, proposed: [], unsure, dropped: [...dropped, ...classDrops, ...leftOut({ ...whole, classes: [...tried.values()] }, nothing)] } };
}
