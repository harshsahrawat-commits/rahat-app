/**
 * An uploaded PowerPoint file (.pptx) made into a Rahat presentation (the
 * slides plan, section 9 of docs/documents-plan.md, pull request 7; the
 * owner's answer (a) to Q5 of 11 November 2026): its slides, titles, words,
 * pictures, tables and speaker notes come across onto Rahat's layouts; its
 * own design (backgrounds, colours, animations, drawn shapes) does not, and
 * the original stays beside the new presentation, one click away. It is the
 * twin of a Word file becoming a Rahat document and an Excel file a Rahat
 * sheet (lib/sheets/import.ts).
 *
 * A .pptx is a zip of XML parts (ECMA-376, PresentationML):
 * ppt/presentation.xml lists the slides in order and their size; each slide's
 * shapes sit in its shape tree, in drawing order: text shapes (p:sp, a
 * placeholder of the slide's layout or a text box of its own), pictures
 * (p:pic, the picture's bytes in ppt/media through the slide's
 * relationships), tables (a:tbl in a p:graphicFrame) and groups (p:grpSp,
 * whose shapes are placed through the group's own frame). A placeholder the
 * slide did not move takes its place from the slide's layout, or from the
 * layout's master. Only these parts are unpacked, within the zip's limits
 * (lib/documents/reading/zip.ts), and nothing in the file is ever followed
 * as an instruction.
 *
 * Each slide goes onto the Rahat layout its content fits exactly: a title
 * slide's title and subtitle onto Title, a section heading onto Section
 * heading, a title with one set of points onto Title & points, two onto Two
 * columns, a picture with words onto Picture & words, a table onto Table,
 * taking the layout's places, as PowerPoint does when a slide changes layout.
 * A slide that fits none, or that has a text box it placed itself, goes onto
 * Blank, every box where the file had it.
 * Words keep their points and sub-points, numbering, bold, italic, underline
 * and alignment; a box's words past what a slide holds are cut, and the
 * report says so, as it says what stayed in the file: charts and diagrams,
 * videos, pictures of a kind Rahat does not keep (drawings such as EMF), and
 * anything past a deck's limits (lib/slides/model.ts).
 *
 * The pictures come back as bytes, each part once with the boxes that show
 * it, with their boxes empty: Rahat's server makes each a slide's picture in
 * the school's store and fills its boxes (withPictures). Pure.
 */

import { strFromU8 } from "fflate";
import { checkSlideText, MAX_SLIDE_TEXT_CHARS } from "@/lib/documents/editor/slide-text";
import { unzipWithinLimits } from "@/lib/documents/reading/zip";
import { NEW_PICTURE_AREA, placedPicture, round2, type Area } from "./geometry";
import { LAYOUTS, newSlide, TABLE_SIZE, type LayoutId } from "./layouts";
import { isBoldRole } from "./look";
import {
  MAX_ALT_CHARS,
  MAX_BOXES,
  MAX_NOTES_CHARS,
  MAX_SLIDES,
  MAX_TABLE_CELL_CHARS,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  MAX_TEXT_SIZE,
  MIN_BOX_H,
  MIN_BOX_W,
  MIN_TEXT_SIZE,
  newSlideId,
  type Box,
  type Deck,
  type Slide,
  type TextRole,
  type Theme,
} from "./model";
import { textFromLines, type TextParagraph, type TextRun } from "./text";
import { descendants, intAttr, kid, kids, parseXml, textOf, type XmlElement } from "./xml";

/** The most different pictures one file brings across; the rest stay in the file. */
export const PICTURES_MAX = 40;

/** What did not come across from the file as it was, for the page to say. */
export type DeckImportReport = {
  /** Slides past the 100th, which stayed in the file. */
  slidesLeftOut: number;
  /** Pictures on slides that stayed in the file: a kind Rahat doesn't keep, one past PICTURES_MAX, or one that couldn't be read. */
  picturesLeftOut: number;
  /** Charts, diagrams (SmartArt), embedded objects, videos and sounds. */
  chartsLeftOut: number;
  /** Boxes whose words were longer than a box holds, and were cut. */
  wordsCut: number;
  /** Tables larger than a slide's table, or with a cell longer than one holds, and were cut. */
  tablesCut: number;
  /** Boxes past the 20th on a slide. */
  boxesLeftOut: number;
  /** Slides whose speaker notes were longer than a slide holds, and were cut. */
  notesCut: number;
};

/** A picture in the file, once, with every box that shows it; `place` is a layout's place for a picture, kept empty if the picture can't be made. */
export type ImportedPicture = { part: string; bytes: Uint8Array; at: { slide: string; box: string; place: boolean }[] };

export type DeckImport =
  | { ok: true; deck: Deck; pictures: ImportedPicture[]; report: DeckImportReport }
  | { ok: false; problem: "unreadable" | "empty" };

// ─── the file's parts ──────────────────────────────────────────────────────

const PICTURE_PART = /\.(png|jpe?g|gif|webp|tiff?)$/i;

function wantedPart(name: string): boolean {
  return (
    name === "ppt/presentation.xml" ||
    name === "ppt/_rels/presentation.xml.rels" ||
    /^ppt\/(slides|slideLayouts|notesSlides|slideMasters)\/[^/]+\.xml$/.test(name) ||
    /^ppt\/(slides|slideLayouts)\/_rels\/[^/]+\.xml\.rels$/.test(name) ||
    (/^ppt\/media\/[^/]+$/.test(name) && PICTURE_PART.test(name))
  );
}

/** A relationship's target as a part's name, from the part that names it. */
function resolvePart(from: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== "." && seg !== "") parts.push(seg);
  }
  return parts.join("/");
}

/**
 * One of the file's own parts by name, or null. A crafted file can link to
 * "/__proto__" or "/constructor", which plain `parts[name]` would find on the
 * object's prototype (#1348).
 */
function partOf(parts: Record<string, Uint8Array>, name: string | null | undefined): Uint8Array | null {
  return name && Object.hasOwn(parts, name) ? parts[name]! : null;
}

/** One of the file's own parts read as XML, or null when it is missing or unreadable. */
function xmlOf(parts: Record<string, Uint8Array>, name: string | null | undefined): XmlElement | null {
  const bytes = partOf(parts, name);
  return bytes ? parseXml(strFromU8(bytes)) : null;
}

type Rel = { type: string; part: string | null };

/** A part's relationships by id; a link to outside the file has no part. */
function relsOf(parts: Record<string, Uint8Array>, part: string): Map<string, Rel> {
  const slash = part.lastIndexOf("/");
  const name = `${part.slice(0, slash)}/_rels/${part.slice(slash + 1)}.rels`;
  const out = new Map<string, Rel>();
  const xml = xmlOf(parts, name);
  for (const r of kids(xml, "Relationship")) {
    const id = r.attrs.Id;
    const target = r.attrs.Target;
    if (!id || !target) continue;
    out.set(id, { type: r.attrs.Type ?? "", part: r.attrs.TargetMode === "External" ? null : resolvePart(part, target) });
  }
  return out;
}

function relOfType(rels: Map<string, Rel>, ending: string): string | null {
  for (const r of rels.values()) if (r.type.endsWith(ending) && r.part) return r.part;
  return null;
}

/** The slides' parts in the order the deck shows them. */
function slideOrder(parts: Record<string, Uint8Array>, presentation: XmlElement): string[] {
  const rels = relsOf(parts, "ppt/presentation.xml");
  const listed = kids(kid(presentation, "p:sldIdLst"), "p:sldId")
    .map((s) => rels.get(s.attrs["r:id"] ?? "")?.part)
    .filter((n): n is string => !!partOf(parts, n));
  if (listed.length > 0) return listed;
  return Object.keys(parts)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));
}

// ─── places ────────────────────────────────────────────────────────────────

/** A shape's frame in the file's own units (EMU). */
type Rect = { x: number; y: number; w: number; h: number };
type Transform = (r: Rect) => Rect;

function rectOf(xfrm: XmlElement | null): Rect | null {
  const off = kid(xfrm, "a:off");
  const ext = kid(xfrm, "a:ext");
  const x = intAttr(off, "x");
  const y = intAttr(off, "y");
  const w = intAttr(ext, "cx");
  const h = intAttr(ext, "cy");
  if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

/** A group's frame: its shapes' own units placed into the group's place on the slide. */
function groupTransform(xfrm: XmlElement | null, outer: Transform): Transform {
  const at = rectOf(xfrm);
  const chOff = kid(xfrm, "a:chOff");
  const chExt = kid(xfrm, "a:chExt");
  const cx = intAttr(chOff, "x") ?? 0;
  const cy = intAttr(chOff, "y") ?? 0;
  const cw = intAttr(chExt, "cx") ?? 0;
  const ch = intAttr(chExt, "cy") ?? 0;
  if (!at || cw <= 0 || ch <= 0) return outer;
  const sx = at.w / cw;
  const sy = at.h / ch;
  return (r) => outer({ x: at.x + (r.x - cx) * sx, y: at.y + (r.y - cy) * sy, w: r.w * sx, h: r.h * sy });
}

/**
 * A frame in the file as a box's place in hundredths of a Rahat slide. A
 * slide of another shape than 16:9 (an old 4:3 deck) is set in the middle,
 * its shape kept, so nothing on it is stretched.
 */
function areaOf(r: Rect, page: { cx: number; cy: number }): Area {
  const ratio = page.cx / page.cy / (16 / 9);
  const fw = ratio < 1 ? ratio : 1;
  const fh = ratio > 1 ? 1 / ratio : 1;
  const x0 = (1 - fw) * 50 + (r.x / page.cx) * fw * 100;
  const y0 = (1 - fh) * 50 + (r.y / page.cy) * fh * 100;
  const w = Math.min(100, Math.max(MIN_BOX_W, round2((r.w / page.cx) * fw * 100)));
  const h = Math.min(100, Math.max(MIN_BOX_H, round2((r.h / page.cy) * fh * 100)));
  return { x: round2(Math.min(Math.max(0, x0), 100 - w)), y: round2(Math.min(Math.max(0, y0), 100 - h)), w, h };
}

// ─── placeholders ──────────────────────────────────────────────────────────

/** A placeholder's kind, as a slide, its layout and its master write it; no type is a content place ("obj"). */
type Placeholder = { type: string; idx: string | null };

function placeholderOf(shape: XmlElement): Placeholder | null {
  const nv = kids(shape).find((k) => k.name.startsWith("p:nv"));
  const ph = kid(nv, "p:nvPr", "p:ph");
  if (!ph) return null;
  return { type: ph.attrs.type ?? "obj", idx: ph.attrs.idx ?? null };
}

const TITLE_TYPES = new Set(["title", "ctrTitle"]);
/** Places that are the slide's furniture, not its content: left out. */
const FURNITURE = new Set(["dt", "ftr", "sldNum", "hdr", "sldImg"]);
/** Places for something other than words; a slide's shape in one with no content is left out. */
const NOT_WORDS = new Set(["pic", "tbl", "chart", "dgm", "media", "clipArt"]);

const masterType = (type: string) => (TITLE_TYPES.has(type) ? "title" : "body");

/** A layout's or master's placeholder: its place, and the list style its words take (which levels have bullets). */
type Spot = Placeholder & { rect: Rect | null; style: XmlElement | null };

function spotsOf(xml: XmlElement | null): Spot[] {
  const tree = kid(xml, "p:cSld", "p:spTree");
  const out: Spot[] = [];
  for (const shape of kids(tree)) {
    const ph = placeholderOf(shape);
    if (!ph) continue;
    const xfrm = shape.name === "p:graphicFrame" ? kid(shape, "p:xfrm") : kid(shape, shape.name === "p:grpSp" ? "p:grpSpPr" : "p:spPr", "a:xfrm");
    out.push({ ...ph, rect: rectOf(xfrm), style: kid(shape, "p:txBody", "a:lstStyle") });
  }
  return out;
}

/** Where a placeholder the slide did not place sits: its layout's place of the same number or kind, else its master's. */
function inheritedRect(ph: Placeholder, layout: Spot[], master: Spot[]): Rect | null {
  const byIdx = ph.idx !== null ? layout.find((s) => s.idx === ph.idx && s.rect) : undefined;
  if (byIdx) return byIdx.rect;
  const byType = layout.find((s) => s.type === ph.type && s.rect) ?? layout.find((s) => masterType(s.type) === masterType(ph.type) && TITLE_TYPES.has(ph.type) && s.rect);
  if (byType) return byType.rect;
  return master.find((s) => s.type === masterType(ph.type) && s.rect)?.rect ?? null;
}

/**
 * What a paragraph with no point of its own is at each level, as PowerPoint
 * works it out: the shape's own list style says, else its layout's
 * placeholder's (of the same number, else kind), else the master's
 * placeholder's, else the master's style for body words. So the words under a
 * section heading or a picture's caption, whose layouts turn points off, come
 * as lines. A title has no points; a subtitle and words the slide placed
 * itself have none unless a style gives them; any other placeholder has
 * bullets unless one turns them off.
 */
function pointsOf(shape: XmlElement, ph: Placeholder | null, o: { layout: Spot[]; master: Spot[]; bodyStyle: XmlElement | null }): (lvl: number) => ListKind {
  const own = kid(shape, "p:txBody", "a:lstStyle");
  if (!ph) return (lvl) => pointAt(own, lvl) || null;
  if (TITLE_TYPES.has(ph.type)) return NO_POINTS;
  const fromLayout = (ph.idx !== null ? o.layout.find((s) => s.idx === ph.idx) : undefined) ?? o.layout.find((s) => s.type === ph.type);
  const fromMaster = o.master.find((s) => s.type === masterType(fromLayout?.type ?? ph.type));
  const subtitle = ph.type === "subTitle";
  const styles = [own, fromLayout?.style, fromMaster?.style, subtitle ? null : o.bodyStyle];
  return (lvl) => {
    for (const style of styles) {
      const said = pointAt(style, lvl);
      if (said !== undefined) return said;
    }
    return subtitle ? null : "bullet";
  };
}

// ─── words ─────────────────────────────────────────────────────────────────

/** A paragraph as read, its alignment null when the file left it to the layout. */
type ReadParagraph = Omit<TextParagraph, "align"> & { align: TextParagraph["align"] | null };

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const on = (v: string | undefined) => v === "1" || v === "true";

type ListKind = TextParagraph["list"];
/** What a paragraph's properties say of its point: none, a number or a bullet, or undefined when they say nothing. */
function pointOf(pPr: XmlElement | null): ListKind | undefined {
  if (kid(pPr, "a:buNone")) return null;
  if (kid(pPr, "a:buAutoNum")) return "number";
  if (kid(pPr, "a:buChar") || kid(pPr, "a:buBlip")) return "bullet";
  return undefined;
}
/** What a list style says of the point at a level (0 is the first), or undefined when it says nothing. */
const pointAt = (style: XmlElement | null | undefined, lvl: number) => pointOf(kid(style, `a:lvl${Math.min(Math.max(lvl, 0), 8) + 1}pPr`));
const NO_POINTS = () => null;

/** A text body's paragraphs: points where the file shows them (`points` is what a paragraph is at a level with no point of its own), and its first size in points. */
function readParagraphs(txBody: XmlElement | null, points: (lvl: number) => ListKind): { paragraphs: ReadParagraph[]; size: number | null } {
  const paragraphs: ReadParagraph[] = [];
  let size: number | null = null;
  for (const p of kids(txBody, "a:p")) {
    const pPr = kid(p, "a:pPr");
    const algn = pPr?.attrs.algn;
    const lvl = intAttr(pPr, "lvl") ?? 0;
    const own = pointOf(pPr);
    const list = own === undefined ? points(lvl) : own;
    const runs: TextRun[] = [];
    for (const c of kids(p)) {
      if (c.name === "a:br") {
        runs.push({ text: "\n" });
        continue;
      }
      if (c.name !== "a:r" && c.name !== "a:fld") continue;
      const rPr = kid(c, "a:rPr");
      const text = textOf(kid(c, "a:t")).replace(CONTROL, "");
      if (!text) continue;
      size ??= intAttr(rPr, "sz");
      const run: TextRun = { text };
      if (on(rPr?.attrs.b)) run.b = true;
      if (on(rPr?.attrs.i)) run.i = true;
      if (rPr?.attrs.u && rPr.attrs.u !== "none") run.u = true;
      runs.push(run);
    }
    size ??= intAttr(kid(p, "a:endParaRPr"), "sz");
    const startAt = intAttr(kid(pPr, "a:buAutoNum"), "startAt");
    paragraphs.push({
      runs,
      align: algn === "ctr" ? "center" : algn === "r" ? "right" : algn ? "left" : null,
      list,
      level: list ? (lvl >= 1 ? 2 : 1) : 0,
      ...(list === "number" && startAt !== null && startAt > 1 && startAt <= 9999 ? { number: startAt } : {}),
    });
  }
  return { paragraphs, size: size === null ? null : size / 100 };
}

const hasWords = (p: ReadParagraph) => p.runs.some((r) => r.text.trim() !== "");

/** Paragraphs ready for a box: an empty point dropped, and empty lines at the start and the end. */
function tidy(paragraphs: ReadParagraph[]): ReadParagraph[] {
  const kept = paragraphs.filter((p) => p.list === null || hasWords(p));
  let start = 0;
  let end = kept.length;
  while (start < end && !hasWords(kept[start]!)) start += 1;
  while (end > start && !hasWords(kept[end - 1]!)) end -= 1;
  return kept.slice(start, end);
}

type Json = Record<string, unknown>;

function paragraphJson(p: ReadParagraph, align: "left" | "center" | "right"): Json {
  const content: Json[] = [];
  for (const r of p.runs) {
    if (r.text === "\n") {
      content.push({ type: "hardBreak" });
      continue;
    }
    const marks = [r.b ? { type: "bold" } : null, r.i ? { type: "italic" } : null, r.u ? { type: "underline" } : null].filter((m) => m !== null);
    content.push({ type: "text", text: r.text, ...(marks.length > 0 ? { marks } : {}) });
  }
  const a = p.align ?? align;
  return { type: "paragraph", ...(a !== "left" ? { attrs: { textAlign: a } } : {}), ...(content.length > 0 ? { content } : {}) };
}

/**
 * A box's words as the slide editor keeps them: paragraphs, and points and
 * sub-points as lists two deep, within MAX_SLIDE_TEXT_CHARS (words past it
 * are cut). Checked by the editor's own schema; words it would refuse come
 * as plain lines instead.
 */
function textJson(paragraphs: ReadParagraph[], align: "left" | "center" | "right"): { text: Json; cut: boolean } {
  let room = MAX_SLIDE_TEXT_CHARS;
  let cut = false;
  const fitted: ReadParagraph[] = [];
  for (const p of paragraphs) {
    if (room <= 0) {
      cut ||= hasWords(p);
      continue;
    }
    const runs: TextRun[] = [];
    for (const r of p.runs) {
      if (r.text === "\n") {
        runs.push(r);
        continue;
      }
      if (room <= 0) {
        cut = true;
        break;
      }
      const text = r.text.length > room ? r.text.slice(0, room) : r.text;
      if (text.length < r.text.length) cut = true;
      room -= text.length;
      runs.push({ ...r, text });
    }
    fitted.push({ ...p, runs });
  }

  // PowerPoint numbers a paragraph on from the one before at its level while
  // both start at the same number (each paragraph carries its list's startAt,
  // 1 when it has none), and starts again at its own number when they differ;
  // so a numbered paragraph with another start begins a new list here.
  type List = { type: string; content: Json[]; attrs?: { start: number } };
  const listOf = (type: string, start: number, item: Json): List =>
    type === "orderedList" && start !== 1 ? { type, attrs: { start }, content: [item] } : { type, content: [item] };
  const continues = (l: { type?: unknown; attrs?: { start?: number } }, type: string, start: number) =>
    l.type === type && (type !== "orderedList" || (l.attrs?.start ?? 1) === start);
  const blocks: Json[] = [];
  let list: List | null = null;
  for (const p of fitted) {
    if (p.list === null) {
      list = null;
      blocks.push(paragraphJson(p, align));
      continue;
    }
    const type = p.list === "bullet" ? "bulletList" : "orderedList";
    const start = p.number ?? 1;
    const item = { type: "listItem", content: [paragraphJson(p, align)] as Json[] };
    const last = list?.content[list.content.length - 1] as { content: Json[] } | undefined;
    if (p.level === 2 && list && last) {
      const inner = last.content[last.content.length - 1] as List & { content?: Json[] };
      if (inner.content && continues(inner, type, start)) inner.content.push(item);
      else last.content.push(listOf(type, start, item));
      continue;
    }
    if (list && continues(list, type, start)) {
      list.content.push(item);
      continue;
    }
    list = listOf(type, start, item);
    blocks.push(list);
  }
  const doc = { type: "doc", content: blocks.length > 0 ? blocks : [{ type: "paragraph" }] };
  const checked = checkSlideText(doc);
  if (checked.ok) return { text: checked.text, cut };
  const lines = fitted.map((p) => p.runs.map((r) => r.text).join(""));
  const plain = checkSlideText(textFromLines(lines));
  return plain.ok ? { text: plain.text, cut } : { text: textFromLines([]), cut: true };
}

/** A text body's words as plain lines, for speaker notes and a table's cells. */
function plainLines(txBody: XmlElement | null): string[] {
  return readParagraphs(txBody, NO_POINTS).paragraphs.map((p) =>
    p.runs
      .map((r) => r.text)
      .join("")
      .trimEnd(),
  );
}

// ─── a slide's content ─────────────────────────────────────────────────────

type TextItem = { kind: "text"; ph: string | null; idx: string | null; paragraphs: ReadParagraph[]; size: number | null; rect: Rect | null };
type PictureItem = { kind: "picture"; part: string; alt: string | undefined; rect: Rect | null };
type TableItem = { kind: "table"; cells: string[][]; header: boolean; size: number | null; rect: Rect | null };
type Item = TextItem | PictureItem | TableItem;

type Counts = { picturesLeftOut: number; chartsLeftOut: number; tablesCut: number };

function readTable(tbl: XmlElement): { cells: string[][]; header: boolean; size: number | null; cut: boolean } | null {
  let cut = false;
  let size: number | null = null;
  const rows = kids(tbl, "a:tr");
  if (rows.length > MAX_TABLE_ROWS) cut = true;
  const cells = rows.slice(0, MAX_TABLE_ROWS).map((tr) => {
    const tcs = kids(tr, "a:tc");
    if (tcs.length > MAX_TABLE_COLS) cut = true;
    return tcs.slice(0, MAX_TABLE_COLS).map((tc) => {
      // A cell another one spreads over holds nothing of its own.
      if (on(tc.attrs.hMerge) || on(tc.attrs.vMerge)) return "";
      const body = kid(tc, "a:txBody");
      size ??= readParagraphs(body, NO_POINTS).size;
      const words = plainLines(body).join("\n").trim();
      if (words.length > MAX_TABLE_CELL_CHARS) cut = true;
      return words.slice(0, MAX_TABLE_CELL_CHARS);
    });
  });
  const width = Math.max(0, ...cells.map((r) => r.length));
  if (width === 0) return null;
  return { cells: cells.map((r) => [...r, ...Array.from({ length: width - r.length }, () => "")]), header: on(kid(tbl, "a:tblPr")?.attrs.firstRow), size, cut };
}

/** A slide's shapes as boxes to be, in drawing order, and what is left out counted. */
function readItems(
  tree: XmlElement | null,
  o: { rels: Map<string, Rel>; parts: Record<string, Uint8Array>; layout: Spot[]; master: Spot[]; bodyStyle: XmlElement | null; counts: Counts },
): Item[] {
  const items: Item[] = [];
  const place = (shape: XmlElement, xfrm: XmlElement | null, at: Transform, ph: Placeholder | null): Rect | null => {
    const own = rectOf(xfrm);
    if (own) return at(own);
    return ph ? inheritedRect(ph, o.layout, o.master) : null;
  };

  const walk = (el: XmlElement, at: Transform, grouped: boolean) => {
    for (const shape of kids(el)) {
      if (shape.name === "mc:AlternateContent") {
        // The plainer form is the one every app can read.
        const alt = kid(shape, "mc:Fallback") ?? kid(shape, "mc:Choice");
        if (alt) walk(alt, at, grouped);
        continue;
      }
      if (shape.name === "p:grpSp") {
        walk(shape, groupTransform(kid(shape, "p:grpSpPr", "a:xfrm"), at), true);
        continue;
      }
      const ph = grouped ? null : placeholderOf(shape);
      if (ph && FURNITURE.has(ph.type)) continue;

      if (shape.name === "p:sp") {
        if (ph && NOT_WORDS.has(ph.type)) continue;
        const read = readParagraphs(kid(shape, "p:txBody"), pointsOf(shape, ph, o));
        const paragraphs = tidy(read.paragraphs);
        if (!paragraphs.some(hasWords)) continue;
        items.push({ kind: "text", ph: ph?.type ?? null, idx: ph?.idx ?? null, paragraphs, size: read.size, rect: place(shape, kid(shape, "p:spPr", "a:xfrm"), at, ph) });
      } else if (shape.name === "p:pic") {
        const nvPr = kid(shape, "p:nvPicPr", "p:nvPr");
        if (kid(nvPr, "a:videoFile") || kid(nvPr, "a:audioFile") || kid(nvPr, "a:quickTimeFile") || descendants(nvPr, "p14:media").length > 0) {
          o.counts.chartsLeftOut += 1;
          continue;
        }
        const embed = kid(shape, "p:blipFill", "a:blip")?.attrs["r:embed"];
        const part = embed ? o.rels.get(embed)?.part : null;
        if (!part || !PICTURE_PART.test(part) || !partOf(o.parts, part)) {
          o.counts.picturesLeftOut += 1;
          continue;
        }
        const descr = kid(shape, "p:nvPicPr", "p:cNvPr")?.attrs.descr?.replace(/\s+/g, " ").trim();
        items.push({ kind: "picture", part, alt: descr ? descr.slice(0, MAX_ALT_CHARS) : undefined, rect: place(shape, kid(shape, "p:spPr", "a:xfrm"), at, ph) });
      } else if (shape.name === "p:graphicFrame") {
        const data = kid(shape, "a:graphic", "a:graphicData");
        const tbl = kid(data, "a:tbl");
        if (tbl) {
          const table = readTable(tbl);
          if (!table) continue;
          if (table.cut) o.counts.tablesCut += 1;
          items.push({ kind: "table", cells: table.cells, header: table.header, size: table.size, rect: place(shape, kid(shape, "p:xfrm"), at, ph) });
        } else if (data) {
          // A chart, a diagram (SmartArt) or an embedded object stays in the file.
          o.counts.chartsLeftOut += 1;
        }
      }
      // Connectors, ink and drawn shapes with no words are the file's design.
    }
  };
  if (tree) walk(tree, (r) => r, false);
  return items;
}

// ─── onto a Rahat layout ───────────────────────────────────────────────────

/**
 * The Rahat layout a slide's content fits exactly, and which of its places
 * each piece takes; null for Blank. Only the layout's own places (its title,
 * subtitle and content placeholders) and its pictures and tables go onto a
 * Rahat layout: a text box the slide placed itself keeps its place, so a
 * slide with one goes onto Blank, as does a slide something stayed in the
 * file from, so its title does not move into the middle of the slide.
 */
function fitLayout(items: Item[], o: { first: boolean; layoutType: string | null; more: boolean }): { layout: LayoutId; slots: (Item | null)[] } | null {
  const texts = items.filter((i): i is TextItem => i.kind === "text");
  const titles = texts.filter((t) => t.ph !== null && TITLE_TYPES.has(t.ph));
  const subtitles = texts.filter((t) => t.ph === "subTitle");
  const words = texts.filter((t) => t.ph !== null && !TITLE_TYPES.has(t.ph) && t.ph !== "subTitle");
  const pictures = items.filter((i) => i.kind === "picture");
  const tables = items.filter((i) => i.kind === "table");
  if (titles.length > 1 || texts.some((t) => t.ph === null) || o.more) return null;
  const title = titles[0] ?? null;
  const nothingElse = pictures.length === 0 && tables.length === 0;
  const second = subtitles[0] ?? words[0] ?? null;

  const titleSlide = titles.some((t) => t.ph === "ctrTitle") || o.layoutType === "title";
  if (titleSlide && nothingElse && subtitles.length + words.length <= 1) return { layout: "title", slots: [title, second] };
  if (o.layoutType === "secHead" && title && nothingElse && subtitles.length + words.length <= 1) return { layout: "section", slots: [title, second] };
  if (title && nothingElse && words.length === 0 && subtitles.length <= 1) {
    // A title alone: the deck's first slide is its title slide; on a layout for words, the points' place waits empty, as PowerPoint's does.
    if (o.first) return { layout: "title", slots: [title, second] };
    if (subtitles.length === 0 && (o.layoutType === "obj" || o.layoutType === "tx")) return { layout: "title-points", slots: [title, null] };
    return null;
  }
  if (subtitles.length > 0) return null;
  if (tables.length === 1 && pictures.length === 0 && words.length === 0) return { layout: "table", slots: [title, tables[0]!] };
  if (pictures.length === 1 && tables.length === 0 && words.length === 1) return { layout: "picture-words", slots: [title, pictures[0]!, words[0]!] };
  if (nothingElse && words.length === 1) return { layout: "title-points", slots: [title, words[0]!] };
  if (nothingElse && words.length === 2) {
    // The left-hand place's words go in the left column, whichever the file drew first; with no places apart, the lower-numbered placeholder's.
    const [a, b] = words as [TextItem, TextItem];
    const swap = a.rect && b.rect && a.rect.x !== b.rect.x ? b.rect.x < a.rect.x : Number(b.idx ?? NaN) < Number(a.idx ?? NaN);
    return { layout: "two-columns", slots: [title, swap ? b : a, swap ? a : b] };
  }
  return null;
}

/** A text box's size in points as the file wrote it, within a slide's sizes, or the size its kind starts at. */
function sizeFor(item: TextItem | TableItem): number {
  const fallback = item.kind === "table" ? TABLE_SIZE : item.ph === "ctrTitle" ? 44 : item.ph === "title" ? 36 : item.ph === null ? 18 : 24;
  if (item.size === null) return fallback;
  return Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, Math.round(item.size)));
}

const roleOf = (ph: string | null): TextRole => (ph !== null && TITLE_TYPES.has(ph) ? "title" : ph === "subTitle" ? "subtitle" : "body");

/** Where a box goes when the file gives it no place: its kind's place on Title & points. */
function fallbackArea(item: Item): Area {
  const tp = LAYOUTS["title-points"].slots;
  if (item.kind === "picture") return NEW_PICTURE_AREA;
  if (item.kind === "text" && roleOf(item.ph) === "title") return { x: tp[0]!.x, y: tp[0]!.y, w: tp[0]!.w, h: tp[0]!.h };
  if (item.kind === "text" && roleOf(item.ph) === "subtitle") return { x: 8, y: 56, w: 84, h: 12 };
  return { x: tp[1]!.x, y: tp[1]!.y, w: tp[1]!.w, h: tp[1]!.h };
}

type Built = { boxes: Box[]; pictures: { part: string; box: string; place: boolean }[]; wordsCut: number };

/** A piece as a box at a place: on a layout, the place's role, size and alignment; on Blank, the file's. */
function boxOf(item: Item, area: Area, id: string, slot: { role: TextRole; size: number; align?: "center" } | null, built: Built): Box {
  if (item.kind === "text") {
    const role = slot?.role ?? roleOf(item.ph);
    const centred = slot ? slot.align === "center" : item.ph === "ctrTitle" || item.ph === "subTitle";
    // A title is always drawn bold, so bold in its words would change nothing, and is left off.
    const paragraphs = isBoldRole(role) ? item.paragraphs.map((p) => ({ ...p, runs: p.runs.map((r) => (r.b ? { text: r.text, ...(r.i ? { i: true as const } : {}), ...(r.u ? { u: true as const } : {}) } : r)) })) : item.paragraphs;
    const words = textJson(paragraphs, centred ? "center" : "left");
    if (words.cut) built.wordsCut += 1;
    return { id, kind: "text", ...area, role, size: slot?.size ?? sizeFor(item), text: words.text };
  }
  if (item.kind === "table") return { id, kind: "table", ...area, cells: item.cells, header: item.header, size: slot ? TABLE_SIZE : sizeFor(item) };
  return { id, kind: "picture", ...area, ...(item.alt ? { alt: item.alt } : {}) };
}

function buildBoxes(items: Item[], o: { first: boolean; layoutType: string | null; more: boolean; page: { cx: number; cy: number } }, newId: () => string): { layout: LayoutId; built: Built } {
  const built: Built = { boxes: [], pictures: [], wordsCut: 0 };
  const fit = fitLayout(items, o);
  if (fit) {
    const empty = newSlide(fit.layout, newId).boxes;
    LAYOUTS[fit.layout].slots.forEach((slot, i) => {
      const item = fit.slots[i] ?? null;
      if (!item) {
        built.boxes.push(empty[i]!);
        return;
      }
      const area = { x: slot.x, y: slot.y, w: slot.w, h: slot.h };
      const box = boxOf(item, area, newId(), slot.kind === "text" ? slot : null, built);
      if (item.kind === "picture") built.pictures.push({ part: item.part, box: box.id, place: true });
      built.boxes.push(box);
    });
    return { layout: fit.layout, built };
  }
  for (const item of items) {
    const box = boxOf(item, item.rect ? areaOf(item.rect, o.page) : fallbackArea(item), newId(), null, built);
    if (item.kind === "picture") built.pictures.push({ part: item.part, box: box.id, place: false });
    built.boxes.push(box);
  }
  return { layout: "blank", built };
}

// ─── the whole file ────────────────────────────────────────────────────────

function readNotes(parts: Record<string, Uint8Array>, part: string | null): string | null {
  const xml = xmlOf(parts, part);
  const tree = kid(xml, "p:cSld", "p:spTree");
  for (const shape of descendants(tree, "p:sp")) {
    if (placeholderOf(shape)?.type !== "body") continue;
    const words = plainLines(kid(shape, "p:txBody"))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return words || null;
  }
  return null;
}

export function deckFromPowerPoint(file: Uint8Array, theme: Theme, newId: () => string = newSlideId): DeckImport {
  const parts = unzipWithinLimits(file, wantedPart);
  const presentation = parts ? xmlOf(parts, "ppt/presentation.xml") : null;
  if (!parts || !presentation) return { ok: false, problem: "unreadable" };
  const size = kid(presentation, "p:sldSz");
  const page = { cx: intAttr(size, "cx") ?? 12192000, cy: intAttr(size, "cy") ?? 6858000 };
  if (page.cx <= 0 || page.cy <= 0) return { ok: false, problem: "unreadable" };

  const order = slideOrder(parts, presentation);
  if (order.length === 0) return { ok: false, problem: "empty" };
  const report: DeckImportReport = { slidesLeftOut: Math.max(0, order.length - MAX_SLIDES), picturesLeftOut: 0, chartsLeftOut: 0, wordsCut: 0, tablesCut: 0, boxesLeftOut: 0, notesCut: 0 };
  type Master = { spots: Spot[]; bodyStyle: XmlElement | null };
  const layouts = new Map<string, { type: string | null; spots: Spot[]; master: Master }>();
  const masters = new Map<string, Master>();
  const noMaster: Master = { spots: [], bodyStyle: null };
  const layoutOf = (part: string | null) => {
    if (!part) return { type: null, spots: [], master: noMaster };
    const known = layouts.get(part);
    if (known) return known;
    const xml = xmlOf(parts, part);
    const masterPart = relOfType(relsOf(parts, part), "/slideMaster");
    let master = masterPart ? masters.get(masterPart) : noMaster;
    if (masterPart && !master) {
      const masterXml = xmlOf(parts, masterPart);
      master = { spots: spotsOf(masterXml), bodyStyle: kid(masterXml, "p:txStyles", "p:bodyStyle") };
      masters.set(masterPart, master);
    }
    const made = { type: xml?.attrs.type ?? null, spots: spotsOf(xml), master: master ?? noMaster };
    layouts.set(part, made);
    return made;
  };

  const slides: Slide[] = [];
  const pictures = new Map<string, ImportedPicture>();
  for (const [n, part] of order.slice(0, MAX_SLIDES).entries()) {
    const xml = parseXml(strFromU8(parts[part]!));
    const slideId = newId();
    if (!xml) {
      // A slide that can't be read keeps its place in the order, empty.
      slides.push({ id: slideId, layout: "blank", boxes: [] });
      continue;
    }
    const rels = relsOf(parts, part);
    const layout = layoutOf(relOfType(rels, "/slideLayout"));
    const before = report.picturesLeftOut + report.chartsLeftOut;
    const items = readItems(kid(xml, "p:cSld", "p:spTree"), { rels, parts, layout: layout.spots, master: layout.master.spots, bodyStyle: layout.master.bodyStyle, counts: report });
    const more = report.picturesLeftOut + report.chartsLeftOut > before;
    const { layout: id, built } = buildBoxes(items, { first: n === 0, layoutType: layout.type, more, page }, newId);
    report.wordsCut += built.wordsCut;

    let boxes = built.boxes;
    if (boxes.length > MAX_BOXES) {
      report.boxesLeftOut += boxes.length - MAX_BOXES;
      boxes = boxes.slice(0, MAX_BOXES);
    }
    const kept = new Set(boxes.map((b) => b.id));
    for (const p of built.pictures) {
      if (!kept.has(p.box)) continue;
      const known = pictures.get(p.part);
      if (known) {
        known.at.push({ slide: slideId, box: p.box, place: p.place });
        continue;
      }
      if (pictures.size >= PICTURES_MAX) {
        // Past the most pictures one file brings: a layout's place stays empty, any other picture stays in the file.
        report.picturesLeftOut += 1;
        if (!p.place) boxes = boxes.filter((b) => b.id !== p.box);
        continue;
      }
      pictures.set(p.part, { part: p.part, bytes: parts[p.part]!, at: [{ slide: slideId, box: p.box, place: p.place }] });
    }

    const slide: Slide = { id: slideId, layout: id, boxes };
    const notes = readNotes(parts, relOfType(rels, "/notesSlide"));
    if (notes) {
      if (notes.length > MAX_NOTES_CHARS) report.notesCut += 1;
      slide.notes = notes.slice(0, MAX_NOTES_CHARS).trim();
    }
    if (xml.attrs.show === "0" || xml.attrs.show === "false") slide.hidden = true;
    slides.push(slide);
  }
  return { ok: true, deck: { type: "slides", version: 1, theme, slides }, pictures: [...pictures.values()], report };
}

/**
 * The deck with its pictures in: each picture Rahat's server made (its file
 * in the school's store and its size in pixels) goes into every box that
 * shows it, drawn whole in the box's place; for a picture it could not make,
 * a layout's place stays empty and any other box is taken off its slide.
 * Answers how many boxes were left without their picture.
 */
export function withPictures(deck: Deck, pictures: ImportedPicture[], made: Map<string, { file: string; iw: number; ih: number } | null>): { deck: Deck; leftOut: number } {
  const fill = new Map<string, { file: string; iw: number; ih: number } | null>();
  const drop = new Set<string>();
  let leftOut = 0;
  for (const p of pictures) {
    const got = made.get(p.part) ?? null;
    for (const at of p.at) {
      const key = `${at.slide}/${at.box}`;
      if (got) fill.set(key, got);
      else {
        leftOut += 1;
        if (!at.place) drop.add(key);
      }
    }
  }
  const slides = deck.slides.map((slide) => ({
    ...slide,
    boxes: slide.boxes
      .filter((b) => !drop.has(`${slide.id}/${b.id}`))
      .map((b): Box => {
        const got = b.kind === "picture" ? fill.get(`${slide.id}/${b.id}`) : undefined;
        if (!got || b.kind !== "picture") return b;
        return { ...b, ...placedPicture(b, got.iw, got.ih), file: got.file, iw: got.iw, ih: got.ih };
      }),
  }));
  return { deck: { ...deck, slides }, leftOut };
}
