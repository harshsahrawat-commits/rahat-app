/**
 * Words Rahat writes, as Markdown, made into a Rahat document's blocks
 * (docs/documents-plan.md, "The helper's four document tools": "content as
 * Markdown converted to Rahat's schema"). The Rahat bar's document tools
 * write with it: a new document's starting words, and later an edit.
 *
 * Only the Markdown a school's document needs, and only what Rahat's schema
 * keeps (./schema.ts): headings of three levels; paragraphs, a line break
 * inside one kept as a line break, as a letter's address needs; bulleted
 * and numbered lists, nested by indenting two spaces; tables, the first row
 * a heading row when a "| --- |" line follows it; a divider ("---"); bold,
 * italic and underline (written <u>…</u>). Three lines read back from a
 * document stand for blocks of their own, so what Rahat read it can write
 * again: "[Page break]", "[The school's letterhead]" and "[Signature place]"
 * ("[Signature place, right]" or "[Signature place, centred]" when it is
 * aligned so), alone on a line (./blocks.ts writes them so). Anything else is kept as plain words: no
 * links, pictures, code or HTML ever come in this way.
 *
 * In the admin's layouts a record's place is written as its key in double
 * braces, "{{child.name}}", and made into the place by withRecordPlaces().
 *
 * Every block it makes gets a new lasting id, as the editor gives a block
 * typed by hand, so a later edit can name it. The result is checked against
 * the editor's own schema before anyone saves it.
 *
 * Pure, with nothing that runs only on the server or only in the browser.
 */

import { checkDocumentBody, type BodyProblem } from "./schema";

type Json = Record<string, unknown>;

/** How long Rahat's words for one document or one edit may be. */
export const MARKDOWN_MAX = 40_000;

/** A new lasting id, as the editor's UniqueID gives one. */
export type MakeId = () => string;
const newId: MakeId = () => crypto.randomUUID();

const PAGE_BREAK = /^\[page break\]$/i;
const LETTERHEAD = /^\[the school['’]s letterhead\]$/i;
const SIGNATURE_PLACE = /^\[signature place(?:,\s*(left|right|cent(?:red?|er(?:ed)?)))?\]$/i;
const DIVIDER = /^(?:-{3,}|\*{3,}|_{3,})$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const NUMBERED = /^(\s*)(\d{1,4})[.)]\s+(.*)$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*(:?-{3,}:?\s*)?\|?\s*$/;

// ─── Words inside a block ───────────────────────────────────────────────────

type Marks = { bold: boolean; italic: boolean; underline: boolean };

function textNode(text: string, m: Marks): Json {
  const marks = [m.bold ? { type: "bold" } : null, m.italic ? { type: "italic" } : null, m.underline ? { type: "underline" } : null].filter(Boolean);
  return marks.length ? { type: "text", text, marks } : { type: "text", text };
}

/** Whether a closing marker of this kind comes later in the line. */
function closes(s: string, from: number, marker: string): boolean {
  return s.indexOf(marker, from) > from;
}

/**
 * One line's words with their bold (**…**), italic (*…* or _…_) and
 * underline (<u>…</u>). A marker with no partner is kept as it is, so
 * "Fee: Rs 500*" stays as written; a backslash keeps the next character.
 */
export function inlineNodes(line: string): Json[] {
  const out: Json[] = [];
  const m: Marks = { bold: false, italic: false, underline: false };
  let buf = "";
  const flush = () => {
    if (buf) out.push(textNode(buf, m));
    buf = "";
  };
  for (let i = 0; i < line.length; i++) {
    const rest = line.slice(i);
    if (line[i] === "\\" && i + 1 < line.length && /[\\*_<>|[\]#-]/.test(line[i + 1]!)) {
      buf += line[i + 1];
      i++;
      continue;
    }
    if (rest.startsWith("**") && (m.bold || closes(line, i + 2, "**"))) {
      flush();
      m.bold = !m.bold;
      i++;
      continue;
    }
    if ((line[i] === "*" || line[i] === "_") && (m.italic || closes(line, i + 1, line[i]!))) {
      // An underscore inside a word ("roll_no") is a letter, not a mark.
      if (line[i] === "_" && !m.italic && /\w/.test(line[i - 1] ?? "")) {
        buf += line[i];
        continue;
      }
      flush();
      m.italic = !m.italic;
      continue;
    }
    if (/^<u>/i.test(rest) && (m.underline || /<\/u>/i.test(line.slice(i + 3)))) {
      flush();
      m.underline = true;
      i += 2;
      continue;
    }
    if (/^<\/u>/i.test(rest) && m.underline) {
      flush();
      m.underline = false;
      i += 3;
      continue;
    }
    buf += line[i];
  }
  flush();
  // Text nodes may not be empty in a document.
  return out.filter((n) => typeof n.text === "string" && n.text.length > 0);
}

/** A paragraph from one or more lines, each line after the first after a line break. */
function paragraph(lines: string[], id: MakeId): Json {
  const content: Json[] = [];
  lines.forEach((l, i) => {
    if (i > 0) content.push({ type: "hardBreak" });
    content.push(...inlineNodes(l.trim()));
  });
  return { type: "paragraph", attrs: { id: id(), textAlign: null }, ...(content.length ? { content } : {}) };
}

// ─── Lists ──────────────────────────────────────────────────────────────────

type ListLine = { depth: number; ordered: boolean; start: number; words: string };

function listLine(line: string): ListLine | null {
  const n = NUMBERED.exec(line);
  if (n) return { depth: Math.floor(n[1]!.replace(/\t/g, "  ").length / 2), ordered: true, start: Number(n[2]), words: n[3]! };
  const b = BULLET.exec(line);
  if (b && !DIVIDER.test(line.trim())) return { depth: Math.floor(b[1]!.replace(/\t/g, "  ").length / 2), ordered: false, start: 1, words: b[2]! };
  return null;
}

/** A list (and the lists nested in it) from its lines, starting at `at`; answers the list and where it stopped. */
function list(lines: ListLine[], at: number, depth: number, id: MakeId): { node: Json; next: number } {
  const first = lines[at]!;
  const items: Json[] = [];
  let i = at;
  while (i < lines.length) {
    const l = lines[i]!;
    if (l.depth < depth) break;
    if (l.depth > depth) {
      // A nested list belongs to the item before it (or starts one when there is none).
      const nested = list(lines, i, l.depth, id);
      if (items.length === 0) items.push({ type: "listItem", content: [paragraph([""], id)] });
      (items[items.length - 1]!.content as Json[]).push(nested.node);
      i = nested.next;
      continue;
    }
    if (l.ordered !== first.ordered) break;
    items.push({ type: "listItem", content: [paragraph([l.words], id)] });
    i++;
  }
  const node: Json = first.ordered
    ? { type: "orderedList", attrs: { id: id(), start: first.start, type: null }, content: items }
    : { type: "bulletList", attrs: { id: id() }, content: items };
  return { node, next: i };
}

// ─── Tables ─────────────────────────────────────────────────────────────────

function cells(row: string): string[] {
  const inner = row.trim().replace(/^\|/, "").replace(/\|$/, "");
  const out: string[] = [];
  let buf = "";
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] === "\\" && inner[i + 1] === "|") {
      buf += "|";
      i++;
    } else if (inner[i] === "|") {
      out.push(buf.trim());
      buf = "";
    } else buf += inner[i];
  }
  out.push(buf.trim());
  return out;
}

function table(rows: string[], id: MakeId): Json {
  const headed = rows.length > 1 && TABLE_RULE.test(rows[1]!);
  const body = rows.filter((_, i) => !(headed && i === 1)).map(cells);
  const width = Math.max(...body.map((r) => r.length), 1);
  return {
    type: "table",
    attrs: { id: id() },
    content: body.map((r, ri) => ({
      type: "tableRow",
      content: Array.from({ length: width }, (_, ci) => ({
        type: headed && ri === 0 ? "tableHeader" : "tableCell",
        attrs: { colspan: 1, rowspan: 1, colwidth: null },
        content: [paragraph([r[ci] ?? ""], id)],
      })),
    })),
  };
}

// ─── Blocks ─────────────────────────────────────────────────────────────────

/** Rahat's Markdown as a list of Rahat blocks, each with a new id; none for empty words. */
export function blocksFromMarkdown(markdown: string, id: MakeId = newId): Json[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Json[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const t = line.trim();
    if (!t) {
      i++;
      continue;
    }
    if (PAGE_BREAK.test(t)) {
      blocks.push({ type: "pageBreak", attrs: { id: id() } });
      i++;
      continue;
    }
    if (LETTERHEAD.test(t)) {
      blocks.push({ type: "letterhead", attrs: { id: id() } });
      i++;
      continue;
    }
    const place = SIGNATURE_PLACE.exec(t);
    if (place) {
      const side = place[1]?.toLowerCase();
      const textAlign = side === "right" ? "right" : side?.startsWith("cent") ? "center" : null;
      blocks.push({ type: "signaturePlace", attrs: textAlign ? { id: id(), textAlign } : { id: id() } });
      i++;
      continue;
    }
    if (DIVIDER.test(t)) {
      blocks.push({ type: "horizontalRule", attrs: { id: id() } });
      i++;
      continue;
    }
    const h = HEADING.exec(t);
    if (h) {
      const content = inlineNodes(h[2]!.replace(/\s+#+\s*$/, "").trim());
      blocks.push({ type: "heading", attrs: { id: id(), textAlign: null, level: Math.min(3, h[1]!.length) }, ...(content.length ? { content } : {}) });
      i++;
      continue;
    }
    if (TABLE_ROW.test(line)) {
      const rows: string[] = [];
      while (i < lines.length && TABLE_ROW.test(lines[i]!)) rows.push(lines[i++]!);
      blocks.push(table(rows, id));
      continue;
    }
    if (listLine(line)) {
      const items: ListLine[] = [];
      while (i < lines.length && lines[i]!.trim() && listLine(lines[i]!)) items.push(listLine(lines[i++]!)!);
      // Depths start at the shallowest line, however far the first is indented.
      const least = Math.min(...items.map((l) => l.depth));
      const level = items.map((l) => ({ ...l, depth: l.depth - least }));
      let at = 0;
      while (at < level.length) {
        const made = list(level, at, 0, id);
        blocks.push(made.node);
        at = made.next;
      }
      continue;
    }
    // A paragraph: this line and those after it, up to a blank line or another kind of block.
    const para: string[] = [];
    while (i < lines.length) {
      const l = lines[i]!;
      const lt = l.trim();
      if (!lt || PAGE_BREAK.test(lt) || LETTERHEAD.test(lt) || SIGNATURE_PLACE.test(lt) || DIVIDER.test(lt) || HEADING.test(lt) || TABLE_ROW.test(l) || (para.length > 0 && listLine(l))) break;
      para.push(l);
      i++;
    }
    blocks.push(paragraph(para, id));
  }
  return blocks;
}

/** Rahat's Markdown as a whole document, checked by the editor's own schema. */
export function documentFromMarkdown(markdown: string, id: MakeId = newId): { ok: true; body: Json } | { ok: false; problem: BodyProblem } {
  return checkDocumentBody({ type: "doc", content: blocksFromMarkdown(markdown, id) });
}

// ─── Records' places, for the admin's layouts ───────────────────────────────

/** A record's place as Rahat writes it in a layout: its key in double braces, "{{child.name}}" (./blocks.ts reads one back so). */
const RECORD = /\{\{\s*([^{}\s][^{}]{0,79}?)\s*\}\}/g;

/** The place of the record a key names, as the layout keeps it, or null for a key Rahat does not know. */
export type RecordPlace = (key: string) => Json | null;

/**
 * These blocks with every {{key}} in their words made into that record's
 * place, where `place` knows the key; any other is left as words. Bold,
 * italic and underline around it stay on the words beside it.
 */
export function withRecordPlaces(blocks: Json[], place: RecordPlace): Json[] {
  const walk = (node: Json): Json => {
    if (!Array.isArray(node.content)) return node;
    const content: Json[] = [];
    for (const child of node.content as Json[]) {
      const text = child.type === "text" && typeof child.text === "string" ? child.text : null;
      if (text === null || !text.includes("{{")) {
        content.push(walk(child));
        continue;
      }
      let last = 0;
      for (const m of text.matchAll(RECORD)) {
        const chip = place(m[1]!);
        if (!chip) continue;
        if (m.index > last) content.push({ ...child, text: text.slice(last, m.index) });
        content.push(chip);
        last = m.index + m[0].length;
      }
      if (last < text.length) content.push(last === 0 ? child : { ...child, text: text.slice(last) });
    }
    return { ...node, content };
  };
  return blocks.map(walk);
}

/** The {{key}} names in some words that `place` does not know, once each. */
export function unknownRecordNames(markdown: string, place: RecordPlace): string[] {
  return [...new Set([...markdown.matchAll(RECORD)].map((m) => m[1]!.trim()).filter((k) => !place(k)))];
}
