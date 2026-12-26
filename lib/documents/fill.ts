/**
 * A layout filled in for one child (the documents' core, pull request 9,
 * part 2: the admin sees the card as a family will get it, the owner's
 * answer 2a of 3 November 2026; pull request 11 fills every card of a
 * Section the same way, and "Show Rahat your document" a school's other
 * formats).
 *
 * Each field chip becomes the child's record as words. A table row whose
 * chips all name one list (fields.ts, rowRepeats) is printed once for each of
 * the child's items, as the layout's row promises: one row per subject. A
 * record Rahat does not keep yet (the child's own words, the parent's
 * feedback, the result of the year), or does not have for this card
 * (learning area levels, kept only in a Class that keeps a progress card and
 * only once the term's card is shared), prints "No record yet" in italics, and the card's number and date of issue "Given when
 * issued", so the admin sees every place and what will fill it. A document a
 * member of staff starts in their Workspace keeps the number and the date as
 * chips instead (keepOnIssue), named so they say the same, and Issue (pull
 * request 10) fills them with the real number and date (fillOnIssue).
 *
 * Plain JSON in, plain JSON out, like hpc.ts and fields.ts: the records are
 * read elsewhere (the server), and nothing here reads the database.
 */

import { fieldFor, fieldList, rowRepeats, type FieldList } from "./fields";

/** A record as the card prints it; null when Rahat has no record for it yet. */
export type FilledValue = string | null;

export type CardRecords = {
  /** The single records: card.*, child.*, attendance.*, words.*. */
  values: Record<string, FilledValue>;
  /** The child's items for each list, each item its records by key (subjects.name, subjects.marks...). */
  lists: Record<FieldList, Record<string, FilledValue>[]>;
  /**
   * Words for whoever prepares the document, on its draft only (#1873): in an
   * empty place, why Rahat has no record, said in place of "No record yet";
   * beside a record, what to check before issuing. Each is one of FILL_WORDS,
   * so the editor greys it and Issue leaves it off the page it prints
   * (draftWordsOff). A report card issued from its Section's cards
   * (blankLines) prints neither.
   */
  whyEmpty?: Record<string, string>;
  checkBeside?: Record<string, string>;
};

export const FILL_WORDS = {
  none: "No record yet",
  onIssue: "Given when issued",
  // A child admitted before the school came to Rahat, from its old list (#1873; the coordinator's option A,
  // 26 December 2026): the Class they joined is the office's to fill in, and the day theirs to check.
  beforeRahat: "Admitted before Rahat: fill in from the admission register",
  fromOldList: "(from the school's old list: check it against the admission register before issuing)",
} as const;

/**
 * What an empty place prints as on an issued report card: a line to fill in
 * by hand at the meeting (the owner's answer 1a of 3 November 2026), where
 * the screen says "No record yet". A place that is all of its table cell
 * prints as the empty cell instead, the box itself being the space to write
 * in: a line in a narrow cell (Marks, Grade, a signature) would break into a
 * stack of short ones (the Mac check of 3 November 2026).
 */
export const BLANK_LINE = "______________________________";

/**
 * The line for a place that shares its table cell with a label ("Principal:"
 * in the signature row): shorter, so it fits beside the label in a third of
 * the page instead of wrapping onto a second line (the Mac re-check of
 * 3 November 2026).
 */
export const CELL_LINE = "____________";

/** Records that exist only once a card is issued (pull request 10). */
const ON_ISSUE = new Set(["card.number", "card.date"]);

/** The names a kept number or date chip carries in a Workspace document until Issue fills it. */
export const ON_ISSUE_CHIP_LABELS: Record<string, string> = {
  "card.number": "Number, given when issued",
  "card.date": "Date of issue, given when issued",
};

type Mark = { type?: unknown; attrs?: Record<string, unknown> };
type Node = { type?: unknown; attrs?: Record<string, unknown>; content?: unknown; marks?: unknown; text?: unknown };
type Item = Record<string, FilledValue>;

/**
 * The words in the chip's place, keeping what the admin set on the chip
 * (bold, underlined), and in italics too when they stand in for a record.
 */
function words(text: string, quiet: boolean, own: Mark[]): Node {
  const marks = quiet && !own.some((m) => m.type === "italic") ? [...own, { type: "italic" }] : own;
  return marks.length > 0 ? { type: "text", text, marks } : { type: "text", text };
}

type FillOptions = { keepOnIssue: boolean; blankLines: boolean; inCell?: boolean };

/** The words a chip becomes: its record for this child, inside a repeated row its item's. */
function valueFor(chip: Node, key: string, records: CardRecords, item: Item | null, o: FillOptions): Node {
  const own = Array.isArray(chip.marks) ? (chip.marks as Mark[]) : [];
  if (ON_ISSUE.has(key)) {
    return o.keepOnIssue ? { ...chip, attrs: { ...chip.attrs, label: ON_ISSUE_CHIP_LABELS[key] } } : words(FILL_WORDS.onIssue, true, own);
  }
  const list = fieldList(key);
  const value = list ? (item ? item[key] : null) : records.values[key];
  if (value === null || value === undefined || value.trim() === "") {
    if (o.blankLines) return words(o.inCell ? CELL_LINE : BLANK_LINE, false, own);
    return words((list ? undefined : records.whyEmpty?.[key]) ?? FILL_WORDS.none, true, own);
  }
  return words(value, false, own);
}

/** The words a chip becomes, and after a record the draft's note on what to check about it (#1873). */
function fieldNodes(chip: Node, key: string, records: CardRecords, item: Item | null, o: FillOptions): Node[] {
  const value = valueFor(chip, key, records, item, o);
  const check = o.blankLines || ON_ISSUE.has(key) || fieldList(key) ? undefined : records.checkBeside?.[key];
  const present = records.values[key];
  if (!check || present === null || present === undefined || present.trim() === "") return [value];
  const own = Array.isArray(chip.marks) ? (chip.marks as Mark[]) : [];
  return [value, words(` ${check}`, true, own)];
}

/** Whether a filled node holds nothing but blank lines and spaces. */
const onlyBlank = (n: Node): boolean =>
  n.type === "text"
    ? typeof n.text === "string" && n.text.replaceAll(BLANK_LINE, "").replaceAll(CELL_LINE, "").trim() === "" && n.text.includes(CELL_LINE)
    : Array.isArray(n.content) && n.content.length > 0 && (n.content as Node[]).every((c) => onlyBlank(c) || (c.type === "text" && typeof c.text === "string" && c.text.trim() === ""));

function fill(node: Node, records: CardRecords, item: Item | null, o: FillOptions): Node {
  if (node.type === "field" && typeof node.attrs?.key === "string") return valueFor(node, node.attrs.key, records, item, o);
  if (!Array.isArray(node.content)) return node;
  if (o.blankLines && (node.type === "tableCell" || node.type === "tableHeader")) {
    // A cell whose places are all empty prints empty: the cell is the space to write in.
    const filled = (node.content as Node[]).map((child) => fill(child, records, item, { ...o, inCell: true }));
    const bare = (p: Node) => !Array.isArray(p.content) || p.content.length === 0;
    if (filled.some(onlyBlank) && filled.every((p) => onlyBlank(p) || bare(p))) return { ...node, content: filled.map((p) => ({ ...p, content: [] })) };
    return { ...node, content: filled };
  }
  const content: Node[] = [];
  for (const child of node.content as Node[]) {
    if (node.type === "table" && child.type === "tableRow" && item === null) {
      const list = rowRepeats(child);
      if (list) {
        // One row for each of the child's items; a child with none still shows the row, saying so.
        const items = records.lists[list];
        for (const each of items.length > 0 ? items : [{}]) content.push(fill(child, records, each, o));
        continue;
      }
    }
    if (child.type === "field" && typeof child.attrs?.key === "string") content.push(...fieldNodes(child, child.attrs.key, records, item, o));
    else content.push(fill(child, records, item, o));
  }
  return { ...node, content };
}

/**
 * The layout's page with every chip filled from one child's records; the
 * layout itself is left as it was. keepOnIssue keeps the number and date of
 * issue as chips for Issue to fill (a Workspace document); blankLines prints
 * an empty place as a line to write on, as an issued report card does.
 */
export function fillLayout<T>(body: T, records: CardRecords, o: { keepOnIssue?: boolean; blankLines?: boolean } = {}): T {
  return fill(body as Node, records, null, { keepOnIssue: o.keepOnIssue === true, blankLines: o.blankLines === true }) as T;
}

/** What Issue knows only once it has numbered and dated a document. */
export type OnIssue = { number: string; date: string };

function issueWords(node: Node, issue: OnIssue): Node {
  if (node.type === "field" && typeof node.attrs?.key === "string" && ON_ISSUE.has(node.attrs.key)) {
    const own = Array.isArray(node.marks) ? (node.marks as Mark[]) : [];
    return words(node.attrs.key === "card.number" ? issue.number : issue.date, false, own);
  }
  if (!Array.isArray(node.content)) return node;
  return { ...node, content: (node.content as Node[]).map((child) => issueWords(child, issue)) };
}

/**
 * Issue's own filling (pull request 10): each number or date of issue chip
 * left in a Workspace document becomes the number and date Rahat just gave
 * it, keeping what was set on the chip (bold, underlined). Every other chip
 * is left as it is and prints its name in square brackets, as it would in a
 * download.
 */
export function fillOnIssue<T>(body: T, issue: OnIssue): T {
  return issueWords(body as Node, issue) as T;
}

/**
 * The draft's words for whoever prepares it, and what each becomes on the
 * page Issue prints (#1873): the note beside a day from the school's old list
 * goes, with the space before it, and the reason a place is empty becomes a
 * line to write on, as an issued report card prints one: the shorter one in a
 * table's cell, where a long line would break into a stack. Only in italics,
 * as the filled page sets them, so the same words a school typed as its own
 * stay.
 */
const draftOnly = (line: string): ReadonlyArray<readonly [string, string]> => [
  [` ${FILL_WORDS.fromOldList}`, ""],
  [FILL_WORDS.fromOldList, ""],
  [FILL_WORDS.beforeRahat, line],
];

function offTheDraft(node: Node, inCell: boolean): Node | null {
  if (node.type === "text" && typeof node.text === "string") {
    const marks = Array.isArray(node.marks) ? (node.marks as Mark[]) : [];
    if (!marks.some((m) => m.type === "italic")) return node;
    const line = inCell ? CELL_LINE : BLANK_LINE;
    let text = node.text;
    for (const [said, printed] of draftOnly(line)) text = text.replaceAll(said, printed);
    if (text === node.text) return node;
    if (text === "") return null;
    // A line on its own prints as a line, not in the italics its reason was in.
    const kept = text === line ? marks.filter((m) => m.type !== "italic") : marks;
    return kept.length > 0 ? { ...node, text, marks: kept } : { type: "text", text };
  }
  if (!Array.isArray(node.content)) return node;
  const cell = inCell || node.type === "tableCell" || node.type === "tableHeader";
  return { ...node, content: (node.content as Node[]).map((n) => offTheDraft(n, cell)).filter((n): n is Node => n !== null) };
}

/** A Workspace document's page without the draft's own words, for the page Issue prints. The draft is left as it was. */
export function draftWordsOff<T>(body: T): T {
  return (offTheDraft(body as Node, false) ?? body) as T;
}

/** A list's name, when a child has none of its items (no learning areas recorded). */
const LIST_NAMES: Record<FieldList, string> = { subjects: "Subjects", assessments: "Assessments", areas: "Learning areas" };

/** The key that names an item of each list, for "EVS: Teacher's remark". */
const ITEM_NAMES: Record<FieldList, string> = { subjects: "subjects.name", assessments: "assessments.name", areas: "areas.name" };

const blank = (v: FilledValue | undefined) => v === null || v === undefined || v.trim() === "";

function emptyIn(node: Node, records: CardRecords, item: { list: FieldList; values: Item } | null, out: string[]): void {
  if (node.type === "field" && typeof node.attrs?.key === "string") {
    const key = node.attrs.key;
    if (ON_ISSUE.has(key)) return;
    const list = fieldList(key);
    const value = list ? (item?.list === list ? item.values[key] : null) : records.values[key];
    if (!blank(value)) return;
    const label = fieldFor(key)?.label ?? key;
    const name = item && list === item.list ? item.values[ITEM_NAMES[list]] : null;
    out.push(blank(name) ? label : `${name}: ${label}`);
    return;
  }
  if (!Array.isArray(node.content)) return;
  for (const child of node.content as Node[]) {
    if (node.type === "table" && child.type === "tableRow" && item === null) {
      const list = rowRepeats(child);
      if (list) {
        const items = records.lists[list];
        if (items.length === 0) out.push(LIST_NAMES[list]);
        else for (const each of items) emptyIn(child, records, { list, values: each }, out);
        continue;
      }
    }
    emptyIn(child, records, item, out);
  }
}

/**
 * The places a filled card leaves empty, each once and in the page's order
 * (pull request 11: "2 places print blank"), as fillLayout would print them
 * "No record yet": a record Rahat does not keep ("Parent's feedback"), one a
 * subject lacks ("EVS: Teacher's remark"), or a list the child has nothing
 * in ("Learning areas"). The number and date of issue are never empty: Issue
 * gives them.
 */
export function emptyPlaces(body: unknown, records: CardRecords): string[] {
  const out: string[] = [];
  emptyIn(body as Node, records, null, out);
  return [...new Set(out)];
}
