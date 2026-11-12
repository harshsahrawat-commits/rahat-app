/**
 * A Rahat presentation as it is saved: Rahat's own JSON, never a slides
 * library's (docs/documents-plan.md, decision 3, applied to slides by section
 * 9 of that plan). One version of a deck is one `document_versions.body`,
 * like a Rahat document's or a sheet's, and every save is checked here first
 * (checkDeck) before the database keeps it.
 *
 *   { type: "slides", version: 1, theme, slides: [{ id, layout, boxes: [{ id, kind, x, y, w, h, ... }], notes?, hidden? }] }
 *
 * A slide is 16:9 and holds boxes, drawn in order (the last on top): text
 * (a title, a subtitle or body words, kept as the editor's JSON:
 * lib/documents/editor/slide-text.ts), a picture (a file in the school's
 * store, by its id, with its own size in pixels, never the picture itself), a
 * table of words, or a chart (a copy of the numbers a sheet's chart showed,
 * with the sheet it came from, so a colleague the deck is shared with sees the
 * chart even if the sheet is not shared with them). A box's place and size
 * are hundredths of the slide's width and height, so the same deck draws at
 * any size. A slide remembers the layout it started from (./layouts.ts) and
 * may have speaker notes and be hidden from a show. The theme is the school's
 * own (its letterhead's logo, name and font, and its heading colour) or one
 * of four plain ones.
 *
 * Limits: 100 slides, 20 boxes a slide, 3,000 characters a text box, a table
 * of 20 rows and 10 columns, a chart of 8 series and 60 categories (the
 * sheet's chart limits), 5,000 characters of notes; the database refuses a
 * version larger than 2 MB.
 *
 * Pure: the slide editor and Rahat's server check a deck the same way.
 */

import { z } from "zod";
import { checkSlideText } from "@/lib/documents/editor/slide-text";
import { CHART_TYPES, MAX_CATEGORIES, MAX_CHART_TITLE, MAX_SERIES } from "@/lib/sheets/chart";
import { NUMBER_FORMATS } from "@/lib/sheets/format";
import { LAYOUT_IDS } from "./layouts";

export const MAX_SLIDES = 100;
export const MAX_BOXES = 20;
export const MAX_NOTES_CHARS = 5000;
export const MAX_TABLE_ROWS = 20;
export const MAX_TABLE_COLS = 10;
export const MAX_TABLE_CELL_CHARS = 500;
export const MAX_ALT_CHARS = 300;
/** A text box's size in points: from small print to a title across the slide. */
export const MIN_TEXT_SIZE = 8;
export const MAX_TEXT_SIZE = 96;
/** The smallest a box may be made, in hundredths of the slide. */
export const MIN_BOX_W = 3;
export const MIN_BOX_H = 3;

/** The school's own theme, then the four plain ones. */
export const THEMES = ["school", "white", "paper", "slate", "night"] as const;
export type Theme = (typeof THEMES)[number];

export const TEXT_ROLES = ["title", "subtitle", "body"] as const;
export type TextRole = (typeof TEXT_ROLES)[number];

const ID = /^[a-z0-9-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A share of the slide, 0 to 100, kept to two decimals. */
const share = z
  .number()
  .min(0)
  .max(100)
  .refine((v) => Math.abs(Math.round(v * 100) / 100 - v) < 1e-9, "two decimals");

const place = { id: z.string().regex(ID), x: share, y: share, w: share, h: share };

const textBox = z
  .object({
    ...place,
    kind: z.literal("text"),
    role: z.enum(TEXT_ROLES),
    /** Its words' size in points before they shrink to fit (./fit.ts). */
    size: z.number().int().min(MIN_TEXT_SIZE).max(MAX_TEXT_SIZE),
    /** Its words, as the slide editor keeps them; checked against the editor's schema below. */
    text: z.record(z.string(), z.unknown()),
  })
  .strict();

const pictureBox = z
  .object({
    ...place,
    kind: z.literal("picture"),
    /** The picture's file in the school's store; none while the slide only has a place for one. */
    file: z.string().regex(UUID).optional(),
    /** The picture's own width and height in pixels, so it is drawn whole, never stretched. */
    iw: z.number().int().min(1).max(10000).optional(),
    ih: z.number().int().min(1).max(10000).optional(),
    /** What the picture shows, for someone who can't see it. */
    alt: z.string().max(MAX_ALT_CHARS).optional(),
  })
  .strict();

const tableBox = z
  .object({
    ...place,
    kind: z.literal("table"),
    /** Rows of cells, each its words. */
    cells: z.array(z.array(z.string().max(MAX_TABLE_CELL_CHARS)).min(1).max(MAX_TABLE_COLS)).min(1).max(MAX_TABLE_ROWS),
    /** Whether the first row is the table's headings. */
    header: z.boolean(),
    size: z.number().int().min(MIN_TEXT_SIZE).max(MAX_TEXT_SIZE),
  })
  .strict();

const chartData = z
  .object({
    type: z.enum(CHART_TYPES),
    title: z.string().min(1).max(MAX_CHART_TITLE).optional(),
    categories: z.array(z.string().max(100)).min(1).max(MAX_CATEGORIES),
    series: z
      .array(
        z
          .object({
            name: z.string().max(100),
            values: z.array(z.number().refine(Number.isFinite).nullable()),
            /** How the sheet wrote its numbers (85% stays 85%). */
            format: z.enum(NUMBER_FORMATS).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_SERIES),
  })
  .strict();

const chartBox = z
  .object({
    ...place,
    kind: z.literal("chart"),
    /** What the chart shows, copied from a sheet when it was added or last updated; none while the slide only has a place for one. */
    chart: chartData.optional(),
    /** The sheet's chart it came from, for "Update from the sheet". */
    from: z
      .object({ document: z.string().regex(UUID), tab: z.string().regex(ID), chart: z.string().regex(ID) })
      .strict()
      .optional(),
  })
  .strict();

const boxSchema = z.discriminatedUnion("kind", [textBox, pictureBox, tableBox, chartBox]);

export type Box = z.infer<typeof boxSchema>;
export type TextBox = z.infer<typeof textBox>;
export type PictureBox = z.infer<typeof pictureBox>;
export type TableBox = z.infer<typeof tableBox>;
export type ChartBox = z.infer<typeof chartBox>;
export type SlideChart = z.infer<typeof chartData>;
export type BoxKind = Box["kind"];

const slideSchema = z
  .object({
    id: z.string().regex(ID),
    layout: z.enum(LAYOUT_IDS),
    boxes: z.array(boxSchema).max(MAX_BOXES),
    notes: z.string().min(1).max(MAX_NOTES_CHARS).optional(),
    hidden: z.literal(true).optional(),
  })
  .strict();

export type Slide = z.infer<typeof slideSchema>;

const deckSchema = z
  .object({
    type: z.literal("slides"),
    version: z.literal(1),
    theme: z.enum(THEMES),
    slides: z.array(slideSchema).min(1).max(MAX_SLIDES),
  })
  .strict();

export type Deck = z.infer<typeof deckSchema>;

export type DeckProblem = "shape" | "ids" | "outside" | "text" | "picture" | "chart";

/** A box sits wholly on its slide, at least the smallest size; a hair of rounding is forgiven. */
function onSlide(b: Box): boolean {
  const e = 1e-6;
  return b.w >= MIN_BOX_W - e && b.h >= MIN_BOX_H - e && b.x + b.w <= 100 + e && b.y + b.h <= 100 + e;
}

/**
 * A saved or about-to-be-saved deck, checked: its shape, every slide's and
 * box's id its own, every box on its slide, every text box's words by the
 * slide editor's schema (answered as the schema writes them), a picture's
 * size given with its file, and every chart's numbers one for each category.
 * What is wrong with it otherwise.
 */
export function checkDeck(body: unknown): { ok: true; deck: Deck } | { ok: false; problem: DeckProblem } {
  const parsed = deckSchema.safeParse(body);
  if (!parsed.success) return { ok: false, problem: "shape" };
  const deck = parsed.data;
  const slideIds = new Set<string>();
  const slides: Slide[] = [];
  for (const slide of deck.slides) {
    if (slideIds.has(slide.id)) return { ok: false, problem: "ids" };
    slideIds.add(slide.id);
    const boxIds = new Set<string>();
    const boxes: Box[] = [];
    for (const box of slide.boxes) {
      if (boxIds.has(box.id)) return { ok: false, problem: "ids" };
      boxIds.add(box.id);
      if (!onSlide(box)) return { ok: false, problem: "outside" };
      if (box.kind === "text") {
        const text = checkSlideText(box.text);
        if (!text.ok) return { ok: false, problem: "text" };
        boxes.push({ ...box, text: text.text });
        continue;
      }
      if (box.kind === "picture" && (box.file === undefined) !== (box.iw === undefined || box.ih === undefined)) {
        return { ok: false, problem: "picture" };
      }
      if (box.kind === "chart" && box.chart) {
        const c = box.chart;
        if (c.series.some((s) => s.values.length !== c.categories.length) || (c.type === "pie" && c.series.length !== 1)) {
          return { ok: false, problem: "chart" };
        }
      }
      if (box.kind === "table" && box.cells.some((row) => row.length !== box.cells[0]!.length)) return { ok: false, problem: "shape" };
      boxes.push(box);
    }
    slides.push({ ...slide, boxes });
  }
  return { ok: true, deck: { ...deck, slides } };
}

/** A new slide's or box's id: short, random, and only letters, digits and dashes. */
export function newSlideId(): string {
  return globalThis.crypto.randomUUID().slice(0, 8);
}

/** The pictures a deck shows: their files' ids, each once, in the order they first appear. */
export function deckPictureFiles(deck: Deck): string[] {
  const ids = new Set<string>();
  for (const slide of deck.slides) for (const box of slide.boxes) if (box.kind === "picture" && box.file) ids.add(box.file);
  return [...ids];
}
