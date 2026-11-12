/**
 * A slide's text box words read as plain paragraphs (the slides plan, section
 * 9 of docs/documents-plan.md, pull request 1): each paragraph with its runs
 * of bold, italic and underlined words, its alignment, and whether it is a
 * point (bulleted or numbered, at level 1 or 2). The text box keeps the
 * editor engine's JSON (lib/documents/editor/slide-text.ts); this file walks
 * that JSON as plain data, so fitting text into its box (./fit.ts), the
 * PowerPoint download and Rahat's reading of a deck need no editor.
 *
 * Also here: the JSON for words Rahat or a layout puts into a box, from plain
 * lines (textFromLines). Pure.
 */

import type { Slide } from "./model";

export type TextRun = { text: string; b?: true; i?: true; u?: true };

export type TextParagraph = {
  runs: TextRun[];
  align: "left" | "center" | "right";
  /** A point's list, or null for an ordinary paragraph. */
  list: "bullet" | "number" | null;
  /** 0 for an ordinary paragraph; 1 or 2 for a point and a sub-point. */
  level: number;
  /** A numbered point's number. */
  number?: number;
};

type Json = { type?: unknown; text?: unknown; attrs?: Record<string, unknown>; marks?: { type?: unknown }[]; content?: unknown[] };

const asJson = (v: unknown): Json | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : null);
const children = (n: Json): Json[] => (Array.isArray(n.content) ? n.content.map(asJson).filter((c): c is Json => c !== null) : []);

function runsOf(paragraph: Json): TextRun[] {
  const runs: TextRun[] = [];
  for (const leaf of children(paragraph)) {
    if (leaf.type === "hardBreak") {
      runs.push({ text: "\n" });
      continue;
    }
    if (leaf.type !== "text" || typeof leaf.text !== "string" || leaf.text === "") continue;
    const marks = new Set((leaf.marks ?? []).map((m) => m?.type));
    const run: TextRun = { text: leaf.text };
    if (marks.has("bold")) run.b = true;
    if (marks.has("italic")) run.i = true;
    if (marks.has("underline")) run.u = true;
    runs.push(run);
  }
  return runs;
}

function alignOf(paragraph: Json): TextParagraph["align"] {
  const a = paragraph.attrs?.textAlign;
  return a === "center" || a === "right" ? a : "left";
}

/** A text box's words as paragraphs, in order; anything that is not a slide's block is passed over. */
export function textParagraphs(doc: unknown): TextParagraph[] {
  const root = asJson(doc);
  if (!root || root.type !== "doc") return [];
  const out: TextParagraph[] = [];
  const walk = (blocks: Json[], list: "bullet" | "number" | null, level: number) => {
    for (const block of blocks) {
      if (block.type === "paragraph") {
        out.push({ runs: runsOf(block), align: alignOf(block), list, level });
      } else if (block.type === "bulletList" || block.type === "orderedList") {
        const kind = block.type === "bulletList" ? "bullet" : "number";
        const start = typeof block.attrs?.start === "number" ? block.attrs.start : 1;
        children(block).forEach((item, index) => {
          if (item.type !== "listItem") return;
          const first = out.length;
          walk(children(item), kind, level + 1);
          // The item's first paragraph carries the bullet or number; the rest of the item continues it.
          const head = out[first];
          if (head && kind === "number") head.number = start + index;
          for (let k = first + 1; k < out.length; k += 1) {
            if (out[k]!.level === level + 1 && out[k]!.list === kind) out[k]!.list = null;
          }
        });
      }
    }
  };
  walk(children(root), null, 0);
  return out;
}

/** A paragraph's words, its line breaks kept. */
export function paragraphText(p: TextParagraph): string {
  return p.runs.map((r) => r.text).join("");
}

/** A text box's plain words, a paragraph a line: what Rahat reads and a search finds. */
export function textPlain(doc: unknown): string {
  return textParagraphs(doc)
    .map(paragraphText)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Whether a text box holds no words, so the editor shows its prompt and a show and a download leave it out. */
export function isTextEmpty(doc: unknown): boolean {
  return textParagraphs(doc).every((p) => paragraphText(p).trim() === "");
}

const paragraph = (text: string, align?: "center" | "right") => ({
  type: "paragraph",
  ...(align ? { attrs: { textAlign: align } } : {}),
  ...(text ? { content: [{ type: "text", text }] } : {}),
});

/**
 * A text box's JSON from plain lines: as paragraphs, or as points (a line
 * starting with two spaces, or a tab, is a sub-point of the point above it).
 * Empty lines are dropped from points. An empty list of lines makes an empty
 * box.
 */
export function textFromLines(lines: string[], o: { points?: "bullet" | "number"; align?: "center" | "right" } = {}): Record<string, unknown> {
  if (!o.points) {
    const blocks = lines.length > 0 ? lines.map((l) => paragraph(l, o.align)) : [paragraph("", o.align)];
    return { type: "doc", content: blocks };
  }
  const listType = o.points === "bullet" ? "bulletList" : "orderedList";
  const items: { text: string; subs: string[] }[] = [];
  for (const raw of lines) {
    const sub = /^( {2,}|\t)/.test(raw);
    const text = raw.trim();
    if (!text) continue;
    if (sub && items.length > 0) items[items.length - 1]!.subs.push(text);
    else items.push({ text, subs: [] });
  }
  if (items.length === 0) return { type: "doc", content: [{ type: listType, content: [{ type: "listItem", content: [paragraph("")] }] }] };
  return {
    type: "doc",
    content: [
      {
        type: listType,
        content: items.map((item) => ({
          type: "listItem",
          content: [
            paragraph(item.text),
            ...(item.subs.length > 0
              ? [{ type: listType, content: item.subs.map((s) => ({ type: "listItem", content: [paragraph(s)] })) }]
              : []),
          ],
        })),
      },
    ],
  };
}

/** A slide's title, as the slides list, a screen reader and a comment name it: its title box's words, at most 80 characters, or null. */
export function slideTitle(slide: Slide): string | null {
  const box = slide.boxes.find((b) => b.kind === "text" && b.role === "title");
  const words = box && box.kind === "text" ? textPlain(box.text).replace(/\s+/g, " ").trim() : "";
  return words ? words.slice(0, 80) : null;
}
