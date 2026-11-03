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
 * record Rahat does not keep yet (learning area levels, the child's own
 * words, the parent's feedback, the result of the year) prints "No record
 * yet" in italics, and the card's number and date of issue "Given when
 * issued", so the admin sees every place and what will fill it.
 *
 * Plain JSON in, plain JSON out, like hpc.ts and fields.ts: the records are
 * read elsewhere (the server), and nothing here reads the database.
 */

import { fieldList, rowRepeats, type FieldList } from "./fields";

/** A record as the card prints it; null when Rahat has no record for it yet. */
export type FilledValue = string | null;

export type CardRecords = {
  /** The single records: card.*, child.*, attendance.*, words.*. */
  values: Record<string, FilledValue>;
  /** The child's items for each list, each item its records by key (subjects.name, subjects.marks...). */
  lists: Record<FieldList, Record<string, FilledValue>[]>;
};

export const FILL_WORDS = { none: "No record yet", onIssue: "Given when issued" } as const;

/** Records that exist only once a card is issued (pull request 10). */
const ON_ISSUE = new Set(["card.number", "card.date"]);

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

/** The words a chip becomes: its record for this child, inside a repeated row its item's. */
function valueFor(chip: Node, key: string, records: CardRecords, item: Item | null): Node {
  const own = Array.isArray(chip.marks) ? (chip.marks as Mark[]) : [];
  if (ON_ISSUE.has(key)) return words(FILL_WORDS.onIssue, true, own);
  const value = fieldList(key) ? (item ? item[key] : null) : records.values[key];
  return value === null || value === undefined || value.trim() === "" ? words(FILL_WORDS.none, true, own) : words(value, false, own);
}

function fill(node: Node, records: CardRecords, item: Item | null): Node {
  if (node.type === "field" && typeof node.attrs?.key === "string") return valueFor(node, node.attrs.key, records, item);
  if (!Array.isArray(node.content)) return node;
  const content: Node[] = [];
  for (const child of node.content as Node[]) {
    if (node.type === "table" && child.type === "tableRow" && item === null) {
      const list = rowRepeats(child);
      if (list) {
        // One row for each of the child's items; a child with none still shows the row, saying so.
        const items = records.lists[list];
        for (const each of items.length > 0 ? items : [{}]) content.push(fill(child, records, each));
        continue;
      }
    }
    content.push(fill(child, records, item));
  }
  return { ...node, content };
}

/** The layout's page with every chip filled from one child's records; the layout itself is left as it was. */
export function fillLayout<T>(body: T, records: CardRecords): T {
  return fill(body as Node, records, null) as T;
}
