/**
 * A deck as Rahat reads, makes and changes it (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 6; the tools are in lib/agent/tools/
 * documents.ts and slides.ts), as lib/sheets/rahat.ts is for a sheet.
 *
 * Reading (readDeck): slide by slide, each with its number, its id, its
 * layout, whether it is hidden, its fingerprint (what it holds, so a change
 * Rahat makes later is refused when the slide changed since: the person may
 * have typed in it), its boxes' words as plain lines (a point as "- ", a
 * numbered point as "1. ", a sub-point set in by two spaces), a table's rows,
 * what a picture shows, a chart's numbers, and its speaker notes.
 *
 * Making (slideFromOutline, deckFromOutline): a slide from an outline Rahat
 * writes, its layout (lib/slides/layouts.ts) and the words for its places: a
 * title, a subtitle, points (two columns of them on a Two columns slide), a
 * table's rows, a chart's numbers, and notes. Rahat never puts a picture on a
 * slide: a Picture and words slide keeps its place for the person to fill.
 *
 * Changing (changeDeck): slides added after one, changed (their layout,
 * title, subtitle, points, table, chart or notes, each left as it is when not
 * given), deleted, moved, hidden and shown, all or none, in the order given;
 * a slide changed or deleted only while it still holds what Rahat read, by
 * its fingerprint. The result is checked as every save is (checkDeck).
 *
 * Pure: the tools and the server's change runtimes both use it.
 */

import { blockFingerprint } from "@/lib/documents/editor/blocks";
import { CHART_TYPES, MAX_CATEGORIES, MAX_CHART_TITLE, MAX_SERIES, type ChartType } from "@/lib/sheets/chart";
import { applyLayout, LAYOUTS, newSlide, TABLE_SIZE, type LayoutId } from "./layouts";
import { checkDeck, MAX_NOTES_CHARS, MAX_SLIDES, MAX_TABLE_CELL_CHARS, MAX_TABLE_COLS, MAX_TABLE_ROWS, newSlideId, type Box, type Deck, type Slide, type SlideChart, type TextBox, type Theme } from "./model";
import { paragraphText, slideTitle, textFromLines, textParagraphs } from "./text";

/** The longest words Rahat puts in one text box: the deck's own limit, 3,000 characters. */
export const BOX_CHARS = 3000;
/** The most changes one call makes. */
export const CHANGES_MAX = 10;
/** The most slides Rahat makes in one presentation at once. */
export const NEW_SLIDES_MAX = 40;

// ─── Reading ────────────────────────────────────────────────────────────────

export type ReadBox =
  | { kind: "title" | "subtitle" | "words"; lines: string[] }
  | { kind: "table"; rows: string[][]; headings: boolean }
  | { kind: "picture"; shows: string | null; empty?: true }
  | { kind: "chart"; type: ChartType; title: string | null; categories: string[]; series: { name: string; values: (number | null)[] }[]; fromSheet?: true }
  | { kind: "chart"; empty: true };

export type ReadSlide = {
  slide: number;
  id: string;
  layout: LayoutId;
  hidden?: true;
  fingerprint: string;
  boxes: ReadBox[];
  notes?: string;
};

/** What a slide holds, as a short fingerprint: the same whatever its boxes' ids. */
export function slideFingerprint(slide: Slide): string {
  return blockFingerprint({ type: "slide", layout: slide.layout, boxes: slide.boxes, notes: slide.notes ?? null, hidden: slide.hidden ?? false });
}

/** A text box's words as plain lines: "- " a point, "1. " a numbered point, two spaces in for each level below the first. */
export function textLines(text: unknown): string[] {
  return textParagraphs(text).map((p) => {
    const words = paragraphText(p);
    if (!p.list) return words;
    const indent = "  ".repeat(Math.max(0, p.level - 1));
    return `${indent}${p.list === "number" ? `${p.number ?? 1}. ` : "- "}${words}`;
  });
}

const ROLE_KIND = { title: "title", subtitle: "subtitle", body: "words" } as const;

function readBox(box: Box): ReadBox {
  switch (box.kind) {
    case "text":
      return { kind: ROLE_KIND[box.role], lines: textLines(box.text) };
    case "table":
      return { kind: "table", rows: box.cells.map((r) => [...r]), headings: box.header };
    case "picture":
      return box.file ? { kind: "picture", shows: box.alt ?? null } : { kind: "picture", shows: null, empty: true };
    case "chart":
      if (!box.chart) return { kind: "chart", empty: true };
      return {
        kind: "chart",
        type: box.chart.type,
        title: box.chart.title ?? null,
        categories: box.chart.categories,
        series: box.chart.series.map((s) => ({ name: s.name, values: s.values })),
        ...(box.from ? { fromSheet: true as const } : {}),
      };
  }
}

/** One slide as Rahat reads it. */
export function readSlide(slide: Slide, number: number): ReadSlide {
  return {
    slide: number,
    id: slide.id,
    layout: slide.layout,
    ...(slide.hidden ? { hidden: true as const } : {}),
    fingerprint: slideFingerprint(slide),
    boxes: slide.boxes.map(readBox),
    ...(slide.notes ? { notes: slide.notes } : {}),
  };
}

/** The slide a reference names: its id, or "#3" (or "3") for its place in the deck; -1 when none. */
export function slideIndex(deck: Deck, ref: string): number {
  const r = ref.trim();
  const byId = deck.slides.findIndex((s) => s.id === r);
  if (byId !== -1) return byId;
  const n = /^#?(\d{1,3})$/.exec(r);
  if (!n) return -1;
  const i = Number(n[1]) - 1;
  return i >= 0 && i < deck.slides.length ? i : -1;
}

/**
 * Slides from the one named (the first when null), as many as `room`
 * characters hold (at least one), and the slide to read on from; null when
 * no slide is the one named.
 */
export function readDeck(deck: Deck, from: string | null, room: number): { slides: ReadSlide[]; next: string | null; left: number } | null {
  const start = from === null ? 0 : slideIndex(deck, from);
  if (start < 0) return null;
  const out: ReadSlide[] = [];
  let chars = 0;
  for (let i = start; i < deck.slides.length; i += 1) {
    const read = readSlide(deck.slides[i]!, i + 1);
    const size = JSON.stringify(read).length;
    if (out.length > 0 && chars + size > room) return { slides: out, next: deck.slides[i]!.id, left: deck.slides.length - i };
    out.push(read);
    chars += size;
  }
  return { slides: out, next: null, left: 0 };
}

// ─── Making ─────────────────────────────────────────────────────────────────

/** A chart's numbers as Rahat writes them: from a tool's read (marks, attendance) or the person's words, never made up. */
export type ChartOutline = { type: ChartType; title: string | null; categories: string[]; series: { name: string; values: (number | null)[] }[] };

/** A slide as Rahat writes it: its layout and the words for its places; null leaves a place as the layout starts it. */
export type SlideOutline = {
  layout: LayoutId;
  title: string | null;
  subtitle: string | null;
  points: string[] | null;
  points2: string[] | null;
  table: string[][] | null;
  chart: ChartOutline | null;
  notes: string | null;
};

/** A change to a slide: what is given replaces what it holds; null leaves it as it is. Empty points, an empty title or empty notes empty them. */
export type SlideChange = Omit<SlideOutline, "layout"> & { layout: LayoutId | null };

export type OutlineRefusal = "box_words" | "table" | "chart" | "notes" | "too_many_slides" | "shape";

/** Where a place goes when the slide's layout has none for it, as PowerPoint adds a title or a text box. */
const SPARE: Record<"title" | "subtitle" | "body" | "table" | "chart", { x: number; y: number; w: number; h: number }> = {
  title: { x: 5, y: 5, w: 90, h: 14 },
  subtitle: { x: 8, y: 56, w: 84, h: 10 },
  body: { x: 5, y: 22, w: 90, h: 67 },
  table: { x: 5, y: 22, w: 90, h: 67 },
  chart: { x: 5, y: 22, w: 90, h: 67 },
};

/** The words for a text box, set out as the box sets them (points or paragraphs, its alignment): its new JSON, or null when they are too long. */
function wordsFor(box: TextBox, lines: string[]): Record<string, unknown> | null {
  const clean = lines.flatMap((l) => l.replace(/\r/g, "").split("\n")).map((l) => l.replace(/\s+$/, ""));
  if (clean.join("\n").length > BOX_CHARS) return null;
  const first = textParagraphs(box.text)[0];
  // A line written as a point ("- Reading aloud", "1. Reading aloud") is a point, also in a box set as paragraphs.
  const bullets = clean.map((l) => /^(\s*)(?:[-*•]|\d{1,3}[.)])\s+/.exec(l));
  const asPoints = first?.list ?? (clean.length > 1 && bullets.every((b, i) => b || !clean[i]!.trim()) ? (/\d/.test(bullets.find(Boolean)?.[0] ?? "") ? "number" : "bullet") : null);
  if (!asPoints) return textFromLines(clean, { align: first && first.align !== "left" ? first.align : undefined });
  // Points: the bullet marks Rahat wrote are dropped, and a line set in by two spaces or more is a sub-point.
  const points = clean.map((l, i) => {
    const b = bullets[i];
    return b ? `${b[1]!.length >= 2 ? "  " : ""}${l.slice(b[0].length)}` : l;
  });
  return textFromLines(points, { points: asPoints });
}

function tableCells(rows: string[][]): string[][] | null {
  const kept = rows.filter((r) => r.length > 0);
  if (kept.length === 0 || kept.length > MAX_TABLE_ROWS) return null;
  const cols = Math.max(...kept.map((r) => r.length));
  if (cols > MAX_TABLE_COLS) return null;
  if (kept.some((r) => r.some((c) => c.length > MAX_TABLE_CELL_CHARS))) return null;
  return kept.map((r) => [...r.map((c) => c.replace(/\r/g, "")), ...Array<string>(cols - r.length).fill("")]);
}

function slideChart(c: ChartOutline): SlideChart | null {
  if (!CHART_TYPES.includes(c.type)) return null;
  const categories = c.categories.map((x) => x.trim().slice(0, 100));
  if (categories.length === 0 || categories.length > MAX_CATEGORIES) return null;
  if (c.series.length === 0 || c.series.length > MAX_SERIES || (c.type === "pie" && c.series.length !== 1)) return null;
  if (c.series.some((s) => s.values.length > categories.length || s.values.some((v) => v !== null && !Number.isFinite(v)))) return null;
  const title = c.title?.trim().slice(0, MAX_CHART_TITLE);
  return {
    type: c.type,
    ...(title ? { title } : {}),
    categories,
    series: c.series.map((s) => ({ name: s.name.trim().slice(0, 100), values: [...s.values, ...Array<null>(categories.length - s.values.length).fill(null)] })),
  };
}

/** A place of the slide's layout for a part, or a spare place when the layout has none. */
function placeFor(slide: Slide, part: keyof typeof SPARE, nth = 0): { x: number; y: number; w: number; h: number; size?: number; points?: true; align?: "center" } {
  const slots = LAYOUTS[slide.layout].slots.filter((s) => (part === "table" || part === "chart" ? s.kind === part : s.kind === "text" && s.role === part));
  const slot = slots[nth];
  if (slot) return slot;
  if (part === "body" && nth === 1) return { x: 51.5, y: 22, w: 43.5, h: 67 };
  return SPARE[part];
}

/** The slide with its nth box of a role, filled with words; a box is added at the layout's place, or a spare one, when it has none. */
function setWords(slide: Slide, role: "title" | "subtitle" | "body", lines: string[], newId: () => string, nth = 0): Slide | null {
  const boxes = slide.boxes.filter((b): b is TextBox => b.kind === "text" && b.role === role);
  const box = boxes[nth];
  if (box) {
    const text = wordsFor(box, lines);
    if (!text) return null;
    return { ...slide, boxes: slide.boxes.map((b) => (b === box ? { ...box, text } : b)) };
  }
  if (lines.every((l) => !l.trim())) return slide;
  const place = placeFor(slide, role, nth);
  const size = "size" in place && place.size ? place.size : role === "title" ? 36 : 24;
  const empty: TextBox = {
    id: newId(),
    kind: "text",
    role,
    size,
    x: place.x,
    y: place.y,
    w: place.w,
    h: place.h,
    text: textFromLines([], { points: "points" in place && place.points ? "bullet" : undefined, align: "align" in place ? place.align : undefined }),
  };
  const text = wordsFor(empty, lines);
  if (!text) return null;
  return { ...slide, boxes: [...slide.boxes, { ...empty, text }] };
}

/** A slide with the parts a change gives put into it, each where the slide's layout keeps it. */
function fill(start: Slide, c: Omit<SlideOutline, "layout">, newId: () => string): { ok: true; slide: Slide } | { ok: false; why: OutlineRefusal } {
  let slide = start;
  const words: [keyof Pick<SlideOutline, "title" | "subtitle" | "points" | "points2">, "title" | "subtitle" | "body", number][] = [
    ["title", "title", 0],
    ["subtitle", "subtitle", 0],
    ["points", "body", 0],
    ["points2", "body", 1],
  ];
  for (const [key, role, nth] of words) {
    const given = c[key];
    if (given === null) continue;
    const lines = typeof given === "string" ? [given] : given;
    const next = setWords(slide, role, lines, newId, nth);
    if (!next) return { ok: false, why: "box_words" };
    slide = next;
  }
  if (c.table !== null) {
    const cells = tableCells(c.table);
    if (!cells) return { ok: false, why: "table" };
    const box = slide.boxes.find((b) => b.kind === "table");
    if (box) slide = { ...slide, boxes: slide.boxes.map((b) => (b === box ? { ...box, cells } : b)) };
    else slide = { ...slide, boxes: [...slide.boxes, { id: newId(), kind: "table", ...placeFor(slide, "table"), cells, header: true, size: TABLE_SIZE }] };
  }
  if (c.chart !== null) {
    const chart = slideChart(c.chart);
    if (!chart) return { ok: false, why: "chart" };
    const box = slide.boxes.find((b) => b.kind === "chart");
    // New numbers are Rahat's copy, no longer the sheet's: Update from the sheet would put back the old ones.
    if (box) slide = { ...slide, boxes: slide.boxes.map((b) => (b === box ? { id: box.id, kind: "chart", x: box.x, y: box.y, w: box.w, h: box.h, chart } : b)) };
    else {
      const p = placeFor(slide, "chart");
      slide = { ...slide, boxes: [...slide.boxes, { id: newId(), kind: "chart", x: p.x, y: p.y, w: p.w, h: p.h, chart }] };
    }
  }
  if (c.notes !== null) {
    const notes = c.notes.replace(/\r/g, "").trim();
    if (notes.length > MAX_NOTES_CHARS) return { ok: false, why: "notes" };
    const rest = { ...slide };
    delete rest.notes;
    slide = notes ? { ...rest, notes } : rest;
  }
  return { ok: true, slide };
}

/** A new slide from Rahat's outline. */
export function slideFromOutline(o: SlideOutline, newId: () => string = newSlideId): { ok: true; slide: Slide } | { ok: false; why: OutlineRefusal } {
  return fill(newSlide(o.layout, newId), o, newId);
}

/** A new deck from Rahat's outline, in a theme (the school's own unless asked), checked as a save is. */
export function deckFromOutline(theme: Theme, outlines: SlideOutline[], newId: () => string = newSlideId): { ok: true; deck: Deck } | { ok: false; why: OutlineRefusal; slide?: number } {
  if (outlines.length === 0 || outlines.length > Math.min(MAX_SLIDES, NEW_SLIDES_MAX)) return { ok: false, why: "too_many_slides" };
  const slides: Slide[] = [];
  for (const [i, o] of outlines.entries()) {
    const made = slideFromOutline(o, newId);
    if (!made.ok) return { ok: false, why: made.why, slide: i + 1 };
    slides.push(made.slide);
  }
  const checked = checkDeck({ type: "slides", version: 1, theme, slides });
  return checked.ok ? { ok: true, deck: checked.deck } : { ok: false, why: "shape" };
}

// ─── Changing ───────────────────────────────────────────────────────────────

export const SLIDE_ACTIONS = ["add", "change", "delete", "move", "hide", "show"] as const;
export type SlideAction = (typeof SLIDE_ACTIONS)[number];

/** One change Rahat makes to a deck. `slide` names a slide by its id, or by "#3" for its place before any of the call's changes. */
export type DeckChange = SlideChange & {
  action: SlideAction;
  slide: string | null;
  fingerprint: string | null;
  /** Where an added or moved slide goes: after this slide, "start" for first, or null for the end. */
  after: string | null;
};

/**
 * The changes with every slide they name by its place ("#3") named by its id
 * instead, as the deck Rahat read numbers them, so they mean the same slides
 * when they are made again on the newest version.
 */
export function pinChanges<T extends Pick<DeckChange, "slide" | "after">>(deck: Deck, changes: readonly T[]): T[] {
  const pin = (ref: string | null): string | null => {
    if (ref === null || ref.trim().toLowerCase() === "start") return ref;
    const i = slideIndex(deck, ref);
    return i === -1 ? ref.trim() : deck.slides[i]!.id;
  };
  return changes.map((c) => ({ ...c, slide: pin(c.slide), after: pin(c.after) }));
}

export type ChangeRefusal = OutlineRefusal | "no_slide" | "not_found" | "no_fingerprint" | "changed" | "last_slide" | "no_layout" | "too_many";

/** What one change did, for the card and for Rahat to tell the person. */
export type DoneChange = { action: SlideAction; slideId: string; title: string | null };

/**
 * The deck with Rahat's changes made, in order, all or none: each slide named
 * by its id (or "#3", its place before any of these changes), a slide changed
 * or deleted only while its fingerprint still matches what Rahat read. The
 * result is checked as a save is.
 */
export function changeDeck(
  deck: Deck,
  changes: readonly DeckChange[],
  newId: () => string = newSlideId,
): { ok: true; deck: Deck; done: DoneChange[] } | { ok: false; why: ChangeRefusal; at: number } {
  if (changes.length === 0 || changes.length > CHANGES_MAX) return { ok: false, why: "too_many", at: 0 };
  // Every slide named, as it was before these changes: places shift as slides come and go.
  const idOf = (ref: string | null): string | null => {
    if (ref === null) return null;
    const i = slideIndex(deck, ref);
    return i === -1 ? null : deck.slides[i]!.id;
  };
  let slides = [...deck.slides];
  const done: DoneChange[] = [];
  // Slides added after the same slide come in the order given, each after the one added before it, as "add these three after slide 2" means.
  const lastAdded = new Map<string, string>();
  const at = (id: string) => slides.findIndex((s) => s.id === id);
  const afterIndex = (ref: string | null): number | null => {
    if (ref === null) return slides.length - 1;
    if (ref.trim().toLowerCase() === "start") return -1;
    const id = idOf(ref) ?? (slides.some((s) => s.id === ref.trim()) ? ref.trim() : null);
    if (!id) return null;
    const i = at(id);
    return i === -1 ? null : i;
  };
  for (const [n, c] of changes.entries()) {
    if (c.action === "add") {
      if (!c.layout) return { ok: false, why: "no_layout", at: n };
      if (slides.length >= MAX_SLIDES) return { ok: false, why: "too_many_slides", at: n };
      const anchor = c.after === null ? "end" : c.after.trim().toLowerCase() === "start" ? "start" : (idOf(c.after) ?? c.after.trim());
      const before = lastAdded.get(anchor);
      const where = before !== undefined && at(before) !== -1 ? at(before) : afterIndex(c.after);
      if (where === null) return { ok: false, why: "not_found", at: n };
      const made = slideFromOutline({ ...c, layout: c.layout }, newId);
      if (!made.ok) return { ok: false, why: made.why, at: n };
      slides.splice(where + 1, 0, made.slide);
      lastAdded.set(anchor, made.slide.id);
      done.push({ action: "add", slideId: made.slide.id, title: slideTitle(made.slide) });
      continue;
    }
    // Slides added by an earlier change of this call are named by the id it gave them.
    const id = c.slide === null ? null : (idOf(c.slide) ?? (slides.some((s) => s.id === c.slide!.trim()) ? c.slide.trim() : null));
    if (c.slide === null) return { ok: false, why: "no_slide", at: n };
    if (!id || at(id) === -1) return { ok: false, why: "not_found", at: n };
    const i = at(id);
    const slide = slides[i]!;
    if (c.action === "change" || c.action === "delete") {
      const original = deck.slides.find((s) => s.id === id);
      // A slide that was in the deck Rahat read is changed only while it holds what Rahat read.
      if (original) {
        if (!c.fingerprint) return { ok: false, why: "no_fingerprint", at: n };
        if (slideFingerprint(original) !== c.fingerprint.trim()) return { ok: false, why: "changed", at: n };
      }
    }
    if (c.action === "delete") {
      if (slides.length <= 1) return { ok: false, why: "last_slide", at: n };
      slides.splice(i, 1);
      done.push({ action: "delete", slideId: id, title: slideTitle(slide) });
    } else if (c.action === "move") {
      const rest = slides.filter((s) => s.id !== id);
      const before = slides;
      slides = rest;
      const where = afterIndex(c.after);
      if (where === null) {
        slides = before;
        return { ok: false, why: "not_found", at: n };
      }
      slides.splice(where + 1, 0, slide);
      done.push({ action: "move", slideId: id, title: slideTitle(slide) });
    } else if (c.action === "hide" || c.action === "show") {
      const rest = { ...slide };
      delete rest.hidden;
      slides[i] = c.action === "hide" ? { ...rest, hidden: true } : rest;
      done.push({ action: c.action, slideId: id, title: slideTitle(slide) });
    } else {
      const laidOut = c.layout && c.layout !== slide.layout ? applyLayout(slide, c.layout, newId) : slide;
      const changed = fill(laidOut, c, newId);
      if (!changed.ok) return { ok: false, why: changed.why, at: n };
      slides[i] = changed.slide;
      done.push({ action: "change", slideId: id, title: slideTitle(changed.slide) });
    }
  }
  const checked = checkDeck({ ...deck, slides });
  if (!checked.ok) return { ok: false, why: checked.problem === "text" ? "box_words" : "shape", at: changes.length - 1 };
  return { ok: true, deck: checked.deck, done };
}
