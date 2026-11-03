/**
 * The school's own card as Rahat read it, made into a layout (the documents'
 * core, pull request 8, "Show Rahat your card"), and in the same way any
 * other document the school shows Rahat ("Show Rahat your document":
 * DocumentReadingSchema, the same page under a different yes or no).
 *
 * The model answers in a plain shape of its own (CardReadingSchema): a list
 * of blocks (the letterhead's place, headings, paragraphs, tables, dividers
 * and page breaks), each paragraph and table cell a list of runs of printed
 * words or records, and a list of the places it could not give a record.
 * The shape is flat because structured answers cannot nest a shape inside
 * itself, and plain so the model spends its effort on the card, not on
 * Rahat's editor. layoutFromReading() turns it into Rahat's own JSON, the
 * same blocks hpc.ts builds; the server then checks the result against the
 * editor's schema and Rahat's list of records before it is saved as a
 * draft, like any page the admin saves.
 *
 * What could not be placed is kept with the draft (document_layouts.unplaced)
 * for the admin to settle: each item says what the card calls it, why it was
 * left (Rahat has no record for it, or the model was not sure which record
 * it is), the record it might be, and the block of the page it sits in, by
 * the id given here, so the admin's review (pull request 9) can point at it.
 * A draft cannot be put in use while anything is unsettled (activate_layout).
 *
 * No Tiptap here, like hpc.ts and fields.ts: plain JSON the server builds.
 */

import { z } from "zod";
import { FIELDS, fieldChip, fieldFor } from "./fields";
import { HPC_TABLE_WIDTH } from "./hpc";

const RECORD_KEYS = FIELDS.map((f) => f.key) as [string, ...string[]];

const RunSchema = z.object({
  text: z.string(),
  record: z.enum(["none", ...RECORD_KEYS]),
  bold: z.boolean(),
});

const CellSchema = z.object({
  runs: z.array(RunSchema),
  colspan: z.number().int(),
  rowspan: z.number().int(),
});

const BlockSchema = z.object({
  kind: z.enum(["letterhead", "heading1", "heading2", "heading3", "paragraph", "table", "divider", "page_break"]),
  align: z.enum(["left", "center", "right"]),
  runs: z.array(RunSchema),
  rows: z.array(z.object({ header: z.boolean(), cells: z.array(CellSchema) })),
  column_widths: z.array(z.number()),
});

const UnplacedSchema = z.object({
  label: z.string(),
  block: z.number().int(),
  reason: z.enum(["no_record", "unsure"]),
  maybe: z.enum(["none", ...RECORD_KEYS]),
  note: z.string(),
});

/** What the model answers about an uploaded card. */
export const CardReadingSchema = z.object({
  is_card: z.boolean(),
  blocks: z.array(BlockSchema),
  unplaced: z.array(UnplacedSchema),
});

/**
 * What the model answers about one of the school's other documents ("Show
 * Rahat your document"): the same page, and whether the file is a school's
 * document at all.
 */
export const DocumentReadingSchema = z.object({
  is_document: z.boolean(),
  blocks: z.array(BlockSchema),
  unplaced: z.array(UnplacedSchema),
});

export type CardReading = z.infer<typeof CardReadingSchema>;
export type DocumentReading = z.infer<typeof DocumentReadingSchema>;
/** The page either reading gives, which layoutFromReading() makes Rahat's JSON. */
export type PageReading = Pick<CardReading, "blocks" | "unplaced">;
type Run = z.infer<typeof RunSchema>;
type ReadBlock = z.infer<typeof BlockSchema>;

/** One place on the card that Rahat could not give a record, kept with the draft. */
export type Unplaced = {
  /** Stable within the draft, so the admin settles one item at a time. */
  id: string;
  /** What the card calls it, as printed. */
  label: string;
  reason: "no_record" | "unsure";
  /** The record it might be, when the model was unsure; null otherwise. */
  maybe: string | null;
  /** A short note to the admin. */
  note: string;
  /** The id of the page's block it sits in, or null when it is nowhere in particular. */
  blockId: string | null;
};

/** How much of a card the layout keeps, so one reading cannot make a page too large to save. */
export const EXAMPLE_LIMITS = { blocks: 400, rows: 200, cells: 30, runs: 60, text: 2000, unplaced: 60, label: 100, note: 200 } as const;

type Inline = { type: "text"; text: string; marks?: { type: "bold" }[] } | ReturnType<typeof fieldChip>;
type Block = Record<string, unknown>;

/** Text as a page keeps it: no control characters except the line breaks that split paragraphs. */
function clean(text: string): string {
  return text
    .slice(0, EXAMPLE_LIMITS.text)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ");
}

/** One line of text, as a label or note keeps it. */
function oneLine(text: string, max: number): string {
  return text
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * Runs as the lines of a paragraph or cell: a line break in printed words
 * starts a new paragraph. A record becomes its field chip; a record Rahat
 * does not know is left out (the schema allows only known ones, and the
 * server checks again).
 */
function linesOf(runs: Run[]): Inline[][] {
  const lines: Inline[][] = [[]];
  for (const run of runs.slice(0, EXAMPLE_LIMITS.runs)) {
    if (run.record !== "none") {
      if (fieldFor(run.record)) lines[lines.length - 1]!.push(fieldChip(run.record));
      continue;
    }
    const parts = clean(run.text).split("\n");
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part.length === 0) return;
      lines[lines.length - 1]!.push(run.bold ? { type: "text", text: part, marks: [{ type: "bold" }] } : { type: "text", text: part });
    });
  }
  return lines;
}

function paragraph(content: Inline[], align?: "center" | "right"): Block {
  return { type: "paragraph", ...(align ? { attrs: { textAlign: align } } : {}), ...(content.length ? { content } : {}) };
}

const alignOf = (a: ReadBlock["align"]) => (a === "left" ? undefined : a);

/**
 * Each column's width in pixels, adding up to the width every table on a
 * card has (HPC_TABLE_WIDTH), from the shares the model read; null when it
 * gave none or no usable ones, and the editor shares the width out.
 */
export function columnPixels(shares: number[], columns: number): number[] | null {
  if (columns < 1 || shares.length !== columns || shares.some((s) => !Number.isFinite(s) || s <= 0)) return null;
  const total = shares.reduce((a, b) => a + b, 0);
  const min = 24;
  const room = HPC_TABLE_WIDTH - min * columns;
  if (room < 0) return null;
  const exact = shares.map((s) => (s / total) * room);
  const whole = exact.map(Math.floor);
  let left = room - whole.reduce((a, b) => a + b, 0);
  // The largest remainders take the pixels rounding left over, so the columns add up exactly.
  const order = exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    whole[i]! += 1;
    left -= 1;
  }
  return whole.map((w) => w + min);
}

const span = (n: number, max: number) => (Number.isInteger(n) && n >= 1 ? Math.min(n, max) : 1);

/**
 * A table as Rahat's JSON. Each cell takes the widths of the grid columns it
 * covers, counting the columns cells above it still take with their rowspan,
 * so merged cells line up as on the card.
 */
function table(block: ReadBlock): Block | null {
  const rows = block.rows.slice(0, EXAMPLE_LIMITS.rows).filter((r) => r.cells.length > 0);
  if (rows.length === 0) return null;
  // Where every cell starts in the grid, and how many columns the grid has.
  let carry: number[] = [];
  const placed = rows.map((row, r) => {
    const next = carry.map((c) => Math.max(0, c - 1));
    let col = 0;
    const cells = row.cells.slice(0, EXAMPLE_LIMITS.cells).map((cell) => {
      while ((carry[col] ?? 0) > 0) col += 1;
      const colspan = span(cell.colspan, 50);
      const rowspan = Math.min(span(cell.rowspan, 200), rows.length - r);
      const at = col;
      for (let c = col; c < col + colspan; c += 1) next[c] = rowspan - 1;
      col += colspan;
      return { cell, at, colspan, rowspan };
    });
    carry = next;
    return { header: row.header, cells, width: Math.max(col, next.length) };
  });
  const columns = Math.max(...placed.map((p) => p.width));
  const pixels = columnPixels(block.column_widths, columns);
  return {
    type: "table",
    content: placed.map((row) => ({
      type: "tableRow",
      content: row.cells.map(({ cell, at, colspan, rowspan }) => {
        const lines = linesOf(cell.runs);
        const widths = pixels ? pixels.slice(at, at + colspan) : null;
        return {
          type: row.header ? "tableHeader" : "tableCell",
          attrs: { colspan, rowspan, colwidth: widths && widths.length === colspan ? widths : null },
          content: lines.map((line) => paragraph(line)),
        };
      }),
    })),
  };
}

/** The blocks one block of the reading becomes (a paragraph with line breaks is several). */
function blocksOf(block: ReadBlock): Block[] {
  switch (block.kind) {
    case "letterhead":
      return [{ type: "letterhead" }];
    case "divider":
      return [{ type: "horizontalRule" }];
    case "page_break":
      return [{ type: "pageBreak" }];
    case "table": {
      const t = table(block);
      return t ? [t] : [];
    }
    case "heading1":
    case "heading2":
    case "heading3": {
      const content = linesOf(block.runs).flatMap((line, i) => (i > 0 && line.length ? [{ type: "text", text: " " } as Inline, ...line] : line));
      if (content.length === 0) return [];
      const level = Number(block.kind.slice(-1));
      return [{ type: "heading", attrs: { level, ...(alignOf(block.align) ? { textAlign: block.align } : {}) }, content }];
    }
    case "paragraph":
      return linesOf(block.runs).map((line) => paragraph(line, alignOf(block.align)));
  }
}

/**
 * Rahat's layout from a card the model read: the page as Rahat's JSON, what
 * it could not place, and how many records it placed. Only the first
 * letterhead is kept, page breaks never start or end the page, and two never
 * follow each other.
 */
export function layoutFromReading(reading: PageReading): { body: { type: "doc"; content: Block[] }; unplaced: Unplaced[]; placed: number } {
  const content: Block[] = [];
  const firstOf = new Map<number, string>();
  let letterhead = false;
  reading.blocks.slice(0, EXAMPLE_LIMITS.blocks).forEach((read, i) => {
    if (read.kind === "letterhead") {
      if (letterhead) return;
      letterhead = true;
    }
    if (read.kind === "page_break" && (content.length === 0 || content[content.length - 1]!.type === "pageBreak")) return;
    const made = blocksOf(read);
    if (made.length === 0) return;
    const id = `card-${i + 1}`;
    made[0] = { ...made[0], attrs: { ...((made[0]!.attrs as Record<string, unknown>) ?? {}), id } };
    firstOf.set(i, id);
    content.push(...made);
  });
  while (content.length > 0 && content[content.length - 1]!.type === "pageBreak") {
    const gone = (content.pop()!.attrs as { id?: string } | undefined)?.id;
    for (const [i, id] of firstOf) if (id === gone) firstOf.delete(i);
  }
  if (content.length === 0) content.push({ type: "paragraph" });

  const unplaced: Unplaced[] = reading.unplaced.slice(0, EXAMPLE_LIMITS.unplaced).flatMap((u, i) => {
    const label = oneLine(u.label, EXAMPLE_LIMITS.label);
    if (!label) return [];
    return [
      {
        id: `u${i + 1}`,
        label,
        reason: u.reason,
        maybe: u.maybe !== "none" && fieldFor(u.maybe) ? u.maybe : null,
        note: oneLine(u.note, EXAMPLE_LIMITS.note),
        blockId: firstOf.get(u.block) ?? null,
      },
    ];
  });

  let placed = 0;
  const count = (node: unknown) => {
    const n = node as { type?: unknown; content?: unknown };
    if (n.type === "field") placed += 1;
    if (Array.isArray(n.content)) n.content.forEach(count);
  };
  content.forEach(count);
  return { body: { type: "doc", content }, unplaced, placed };
}

/** The unplaced items a draft keeps, read leniently from document_layouts.unplaced: anything not of the shape is left out. */
export function readUnplaced(json: unknown): Unplaced[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((item): Unplaced[] => {
    if (typeof item !== "object" || item === null) return [];
    const u = item as Record<string, unknown>;
    if (typeof u.id !== "string" || typeof u.label !== "string") return [];
    return [
      {
        id: u.id,
        label: u.label,
        reason: u.reason === "unsure" ? "unsure" : "no_record",
        maybe: typeof u.maybe === "string" && fieldFor(u.maybe) ? u.maybe : null,
        note: typeof u.note === "string" ? u.note : "",
        blockId: typeof u.blockId === "string" ? u.blockId : null,
      },
    ];
  });
}
