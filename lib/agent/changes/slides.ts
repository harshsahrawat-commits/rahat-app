/**
 * A change Rahat makes to the Rahat presentation the person is editing on
 * screen (the slides plan, section 9 of docs/documents-plan.md, pull request
 * 6): edit_slides. "Add a slide about the Annual Day timings after the
 * second", "Make the third slide's title shorter", "Hide the last slide",
 * "Put the slides about marks before the one about attendance": slides
 * added after one, changed (their layout, title, subtitle, points, table,
 * chart or speaker notes), deleted, moved, hidden and shown, up to ten in one
 * call, all or none (lib/slides/rahat.ts, changeDeck). A slide is changed or
 * deleted only while it still holds what Rahat read, by its fingerprint, so
 * the person's own typing since is never written over.
 *
 * Saved at once as a new version under the person's own lock, as edit_text's
 * change to a document and edit_cells' to a sheet are (./documents.ts,
 * ./sheets.ts): a presentation is a copy and changes no record, so the card
 * is carried out as soon as Rahat proposes it, with Undo for 30 minutes
 * (CardProposal.setAtOnce), and the page shows it at once as one step Ctrl+Z
 * takes back.
 *
 * Also here: a slide's parts as Rahat writes them, the one shape both
 * edit_slides and create_file's slides take from the model.
 *
 * Pure: the card in the browser draws from this, and ./slides-run.ts carries
 * it out.
 */

import { z } from "zod";
import { TITLE_MAX } from "@/lib/documents/rules";
import { CHART_TYPES, MAX_CATEGORIES, MAX_CHART_TITLE, MAX_SERIES } from "@/lib/sheets/chart";
import { LAYOUT_IDS, LAYOUTS } from "@/lib/slides/layouts";
import { MAX_NOTES_CHARS, MAX_TABLE_CELL_CHARS, MAX_TABLE_COLS, MAX_TABLE_ROWS } from "@/lib/slides/model";
import { BOX_CHARS, CHANGES_MAX, SLIDE_ACTIONS, type SlideAction } from "@/lib/slides/rahat";
import type { ChangeSpec } from "./spec";

export const EDIT_SLIDES_TOOL = "edit_slides";

/** A text box's lines, as Rahat writes them. */
const lines = z.array(z.string().max(BOX_CHARS)).max(60);

/** A slide's parts as Rahat writes them: the model's input, and the card's. Null leaves a part as the layout starts it, or as the slide holds it. */
export const SLIDE_PARTS = {
  title: z.string().max(BOX_CHARS).nullable().describe("The slide's title; null to leave it (on a new slide, empty)"),
  subtitle: z.string().max(BOX_CHARS).nullable().describe("A subtitle, for a Title or Section heading slide; null to leave it"),
  points: lines.nullable().describe('The slide\'s words, a line each: a point on a points layout, a paragraph on Picture and words; a line set in by two spaces is a sub-point. On Two columns, the left column. Empty list to empty it; null to leave it'),
  points2: lines.nullable().describe("On Two columns only, the right column's points; null to leave it"),
  table: z
    .array(z.array(z.string().max(MAX_TABLE_CELL_CHARS)).max(MAX_TABLE_COLS))
    .max(MAX_TABLE_ROWS)
    .nullable()
    .describe(`A table's rows, the first its headings, up to ${MAX_TABLE_ROWS} rows of ${MAX_TABLE_COLS} cells; null for none, or to leave it`),
  chart: z
    .object({
      type: z.enum(CHART_TYPES).describe("column, bar, line or pie"),
      title: z.string().trim().min(1).max(MAX_CHART_TITLE).nullable(),
      categories: z.array(z.string().max(100)).min(1).max(MAX_CATEGORIES).describe("The names along the chart: months, tests, Sections"),
      series: z
        .array(
          z.object({
            name: z.string().max(100),
            values: z.array(z.number().nullable()).max(MAX_CATEGORIES).describe("One number for each category, in order; null where there is none"),
          }),
        )
        .min(1)
        .max(MAX_SERIES)
        .describe("Each set of numbers; a pie draws one"),
    })
    .nullable()
    .describe("A chart's numbers, only from a tool's read or the person's words; null for none, or to leave it"),
  notes: z.string().max(MAX_NOTES_CHARS).nullable().describe("The slide's speaker notes, seen only while editing; empty to empty them, null to leave them"),
};

/** A new slide as Rahat writes it. */
export const SlideOutlineInput = z.object({
  layout: z.enum(LAYOUT_IDS).describe("title, title-points, two-columns, picture-words (its picture left for the person), table, chart, section (a section heading) or blank"),
  ...SLIDE_PARTS,
});

/** One change to the deck. */
export const DeckChangeInput = z.object({
  action: z.enum(SLIDE_ACTIONS).describe("add, change, delete, move, hide or show"),
  slide: z.string().trim().min(1).max(64).nullable().describe('The slide changed, deleted, moved, hidden or shown: its id from read_file, or "#3" for the third slide as you read the deck; null for add'),
  fingerprint: z.string().trim().min(1).max(40).nullable().describe("For change and delete, the slide's fingerprint from read_file; null otherwise"),
  after: z.string().trim().min(1).max(64).nullable().describe('Where an added or moved slide goes: after this slide (its id, or "#2"), "start" for first, or null for the end'),
  layout: z.enum(LAYOUT_IDS).nullable().describe("For add, the new slide's layout; for change, a new layout (its words move into the new places), or null to keep it"),
  ...SLIDE_PARTS,
});

export const EditSlides = z.object({
  /** The presentation open on the person's screen. */
  documentId: z.uuid(),
  /** Its name, for the card. */
  title: z.string().trim().min(1).max(TITLE_MAX),
  /** Rahat's changes, every slide named by its id (pinChanges), made again on the newest version when the card is carried out. */
  changes: z.array(DeckChangeInput).min(1).max(CHANGES_MAX),
  /** For the card: each change's slide as Rahat read it ("Slide 3, Annual day"), or the new slide's title. */
  labels: z.array(z.string().max(120)).max(CHANGES_MAX),
});
export type EditSlides = z.infer<typeof EditSlides>;

/** "PTM, Class 4-A" or a name cut to fit a summary of 300 characters. */
function fit(title: string, room: number): string {
  const t = title.replace(/\s+/g, " ").trim();
  return t.length <= room ? t : `${t.slice(0, room - 1).trimEnd()}…`;
}

/** What "What Rahat did for you" and the card say once the slides are changed. */
export function slidesSummary(p: Pick<EditSlides, "title">): string {
  return `Changed the slides of ${fit(p.title, 300 - "Changed the slides of ".length)}`;
}

const DOES: Record<SlideAction, string> = { add: "New slide", change: "Changes", delete: "Deletes", move: "Moves", hide: "Hides", show: "Shows" };

/** A slide as the card names it: "Slide 3, Annual day", as the tool labelled it. */
export function slideLabel(number: number, title: string | null): string {
  const t = title ? `, ${title.replace(/\s+/g, " ").trim()}` : "";
  const line = `Slide ${number}${t}`;
  return line.length <= 120 ? line : `${line.slice(0, 119).trimEnd()}…`;
}

/** The card's lines for the first few changes: "New slide: Timings", "Changes slide 3, Annual day". */
function changeLines(p: EditSlides): string[] {
  const out = p.changes.slice(0, 4).map((c, i) => {
    const label = p.labels[i] ?? "";
    if (c.action === "add") return `${DOES.add}: ${label || (c.layout ? LAYOUTS[c.layout].name : "a slide")}`;
    return `${DOES[c.action]} ${label ? label.charAt(0).toLowerCase() + label.slice(1) : "a slide"}`;
  });
  if (p.changes.length > 4) out.push(`and ${p.changes.length - 4} more ${p.changes.length - 4 === 1 ? "change" : "changes"}`);
  return out;
}

export const editSlidesChange: ChangeSpec<EditSlides> = {
  tool: EDIT_SLIDES_TOOL,
  title: "Change the slides",
  schema: EditSlides,
  lines: (p) => [p.title, ...changeLines(p), "Saved as a new version, on your page at once; the page's Undo takes it back too"],
  fields: [],
};
