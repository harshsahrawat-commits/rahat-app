/**
 * The layouts a slide starts from (the slides plan, section 9 of
 * docs/documents-plan.md: the owner's answer of 11 November 2026, layouts and
 * then free dragging and resizing, as in PowerPoint and Google Slides): Title;
 * Title and points; Two columns; Picture and words; Table; Chart; Section
 * heading; Blank. A layout only places a slide's first boxes; each can then be
 * moved, resized or deleted, and more added.
 *
 * Places are hundredths of the slide. The bottom right corner below 90 is
 * left clear on every layout but the title slide, where the school's own
 * theme puts its logo small (pull request 3).
 *
 * Also here: changing a slide's layout, which moves its words, pictures,
 * tables and charts into the new layout's places in order, as PowerPoint
 * does, and keeps anything that has no place where it was, so nothing is
 * lost. Pure.
 */

// Types only from ./model, which takes LAYOUT_IDS from here for its check: nothing here may import it for its values.
import type { Box, BoxKind, Slide, TextBox, TextRole } from "./model";
import { isTextEmpty, textFromLines } from "./text";

export const LAYOUT_IDS = ["title", "title-points", "two-columns", "picture-words", "table", "chart", "section", "blank"] as const;
export type LayoutId = (typeof LAYOUT_IDS)[number];

type Area = { x: number; y: number; w: number; h: number };
type TextSlot = Area & { kind: "text"; role: TextRole; size: number; points?: true; align?: "center" };
type Slot = TextSlot | (Area & { kind: "picture" | "table" | "chart" });

/** A layout's name as the slide editor shows it, and the boxes it starts a slide with. */
export const LAYOUTS: Record<LayoutId, { name: string; slots: Slot[] }> = {
  title: {
    name: "Title",
    slots: [
      { kind: "text", role: "title", size: 48, align: "center", x: 8, y: 34, w: 84, h: 20 },
      { kind: "text", role: "subtitle", size: 24, align: "center", x: 8, y: 56, w: 84, h: 12 },
    ],
  },
  "title-points": {
    name: "Title and points",
    slots: [
      { kind: "text", role: "title", size: 36, x: 5, y: 5, w: 90, h: 14 },
      { kind: "text", role: "body", size: 24, points: true, x: 5, y: 22, w: 90, h: 67 },
    ],
  },
  "two-columns": {
    name: "Two columns",
    slots: [
      { kind: "text", role: "title", size: 36, x: 5, y: 5, w: 90, h: 14 },
      { kind: "text", role: "body", size: 24, points: true, x: 5, y: 22, w: 43.5, h: 67 },
      { kind: "text", role: "body", size: 24, points: true, x: 51.5, y: 22, w: 43.5, h: 67 },
    ],
  },
  "picture-words": {
    name: "Picture and words",
    slots: [
      { kind: "text", role: "title", size: 36, x: 5, y: 5, w: 90, h: 14 },
      { kind: "picture", x: 5, y: 22, w: 43.5, h: 67 },
      { kind: "text", role: "body", size: 24, x: 51.5, y: 22, w: 43.5, h: 67 },
    ],
  },
  table: {
    name: "Table",
    slots: [
      { kind: "text", role: "title", size: 36, x: 5, y: 5, w: 90, h: 14 },
      { kind: "table", x: 5, y: 22, w: 90, h: 67 },
    ],
  },
  chart: {
    name: "Chart",
    slots: [
      { kind: "text", role: "title", size: 36, x: 5, y: 5, w: 90, h: 14 },
      { kind: "chart", x: 5, y: 22, w: 90, h: 67 },
    ],
  },
  section: {
    name: "Section heading",
    slots: [
      { kind: "text", role: "title", size: 44, x: 8, y: 36, w: 84, h: 18 },
      { kind: "text", role: "subtitle", size: 24, x: 8, y: 56, w: 84, h: 10 },
    ],
  },
  blank: { name: "Blank", slots: [] },
};

/** A new table's cells: three rows of three, the first its headings. */
export const NEW_TABLE: string[][] = [
  ["", "", ""],
  ["", "", ""],
  ["", "", ""],
];
export const TABLE_SIZE = 18;

/** An empty box for a layout's place. */
function boxFor(slot: Slot, id: string): Box {
  const place = { id, x: slot.x, y: slot.y, w: slot.w, h: slot.h };
  switch (slot.kind) {
    case "text":
      return {
        ...place,
        kind: "text",
        role: slot.role,
        size: slot.size,
        text: textFromLines([], { points: slot.points ? "bullet" : undefined, align: slot.align }),
      };
    case "picture":
      return { ...place, kind: "picture" };
    case "table":
      return { ...place, kind: "table", cells: NEW_TABLE.map((r) => [...r]), header: true, size: TABLE_SIZE };
    case "chart":
      return { ...place, kind: "chart" };
  }
}

/** A new slide in a layout, its boxes empty and waiting to be filled. */
export function newSlide(layout: LayoutId, newId: () => string): Slide {
  return { id: newId(), layout, boxes: LAYOUTS[layout].slots.map((slot) => boxFor(slot, newId())) };
}

/** Whether a box holds nothing yet: a text box with no words, or a place for a picture or a chart with none in it. */
export function isEmptyBox(box: Box): boolean {
  switch (box.kind) {
    case "text":
      return isTextEmpty(box.text);
    case "picture":
      return box.file === undefined;
    case "chart":
      return box.chart === undefined;
    case "table":
      return box.cells.every((row) => row.every((c) => c.trim() === ""));
  }
}

/** Which of a layout's places a box can move into: a title to a title, words to words, and each other kind to its own. */
function fits(box: Box, slot: Slot): boolean {
  if (box.kind !== slot.kind) return false;
  if (box.kind !== "text" || slot.kind !== "text") return true;
  return (box.role === "title") === (slot.role === "title");
}

/**
 * A slide put into another layout: each of its filled boxes moves, in order,
 * into the first free place of the new layout that takes its kind (a title
 * into the title's place, other words into the next place for words, a
 * picture, a table or a chart into its own), taking that place's position and
 * size and, for words, its role and size; a box with no place stays where it
 * was. Empty boxes are dropped, and the new layout's places nobody filled
 * start empty. The slide keeps its id, notes and hidden mark.
 */
export function applyLayout(slide: Slide, layout: LayoutId, newId: () => string): Slide {
  const slots = LAYOUTS[layout].slots;
  const taken: (Box | null)[] = slots.map(() => null);
  const kept: Box[] = [];
  for (const box of slide.boxes) {
    if (isEmptyBox(box)) continue;
    const k = slots.findIndex((slot, i) => taken[i] === null && fits(box, slot));
    if (k === -1) {
      kept.push(box);
      continue;
    }
    const slot = slots[k]!;
    const moved: Box = { ...box, x: slot.x, y: slot.y, w: slot.w, h: slot.h };
    if (moved.kind === "text" && slot.kind === "text") {
      (moved as TextBox).role = slot.role;
      (moved as TextBox).size = slot.size;
    }
    taken[k] = moved;
  }
  const boxes = slots.map((slot, i) => taken[i] ?? boxFor(slot, newId()));
  return { ...slide, layout, boxes: [...boxes, ...kept] };
}

/** The kinds of box a person can add to any slide. */
export const ADDABLE: BoxKind[] = ["text", "picture", "table", "chart"];
