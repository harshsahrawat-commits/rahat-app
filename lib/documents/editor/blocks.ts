/**
 * A Rahat document read block by block, for the Rahat bar's document tools
 * (docs/documents-plan.md, "The helper's four document tools"): each block
 * at the top of the page with the reference an edit names it by, what kind
 * of block it is, its words written as Markdown, and its fingerprint.
 *
 * The fingerprint is the plan's "content fingerprint per block": a short
 * hash of what the block holds, setting aside the ids the editor gives its
 * blocks and the order the database keeps an object's keys in. An edit
 * Rahat makes carries the fingerprint of the block it read, and is refused
 * when the block has changed since, as Claude Docs does with its own
 * documents. Tiptap's own block hash is a fixed label, not a fingerprint, so
 * Rahat keeps its own (the plan, section 2, "The editor").
 *
 * A block's reference is its lasting id (BLOCKS_WITH_ID in ./schema.ts). A
 * document made on the server (from one of the school's documents, or from
 * a Word file) keeps no ids until the editor first saves it, so such a block
 * is named by its place on the page instead ("#3", the third block); its
 * fingerprint still tells when that place now holds something else.
 *
 * Pure, with nothing that runs only on the server or only in the browser,
 * so the editor on the page can check the same fingerprint the server did.
 */

import { Node as PmNode } from "@tiptap/pm/model";
import { documentSchema } from "./schema";

type Json = Record<string, unknown>;

/** What each block is called, as Rahat reads it out. */
export const BLOCK_KINDS: Record<string, string> = {
  paragraph: "paragraph",
  heading: "heading",
  bulletList: "bulleted list",
  orderedList: "numbered list",
  table: "table",
  image: "picture",
  horizontalRule: "divider",
  pageBreak: "page break",
  letterhead: "letterhead",
  issueFooter: "issue footer",
  signaturePlace: "signature place",
};

export type DocumentBlock = {
  /** The block's id, or "#n" (its place, counted from 1) when it has none yet. */
  ref: string;
  /** "paragraph", "heading 2", "bulleted list", "table"… */
  kind: string;
  /** Its words as Markdown; a block with no words of its own says what it is ("[Page break]"). */
  text: string;
  fingerprint: string;
};

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** The blocks at the top of a document's page, as its JSON holds them; none when it is not a document. */
export function topBlocks(body: unknown): Json[] {
  if (!isObject(body) || body.type !== "doc" || !Array.isArray(body.content)) return [];
  return body.content.filter(isObject);
}

/** A block's id, or null when it has none. */
export function blockId(block: Json): string | null {
  const id = isObject(block.attrs) ? block.attrs.id : null;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/** The reference an edit names a block by: its id, or "#n" for the n-th block when it has none. */
export function blockRef(block: Json, index: number): string {
  return blockId(block) ?? `#${index + 1}`;
}

// ─── The fingerprint ────────────────────────────────────────────────────────

/** The block as the schema writes it (its attributes filled in), or as it is when the schema refuses it. */
function asSchemaWrites(block: Json): unknown {
  try {
    return PmNode.fromJSON(documentSchema(), block).toJSON();
  } catch {
    return block;
  }
}

/** JSON with every object's keys in order and every id left out, so the same block always reads the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (isObject(value)) {
    const keys = Object.keys(value)
      .filter((k) => k !== "id" && value[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * A 53-bit hash of a string (cyrb53, a public-domain hash by bryc), written
 * in base 36: quick, the same in every browser and on the server, and plenty
 * to tell that a block changed. It is not a seal against anyone: who may
 * edit a document is the database's rule, not this.
 */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** What a block holds, as a short fingerprint: the same whatever its ids or the order of its keys. */
export function blockFingerprint(block: Json): string {
  return hash(canonical(asSchemaWrites(block)));
}

// ─── Markdown ───────────────────────────────────────────────────────────────

type Mark = { type?: unknown };

/**
 * One piece of text with its bold, italic and underline written as Markdown
 * (underline as <u>…</u>). A record's place reads as its label ("[Name]"),
 * or, for the admin's layouts, as its key in double braces ("{{child.name}}"),
 * which ./markdown.ts makes into the record's place again.
 */
function inlineText(node: Json, keys = false): string {
  if (node.type === "hardBreak") return "\n";
  if (node.type === "field") {
    const attrs = isObject(node.attrs) ? node.attrs : {};
    if (keys && typeof attrs.key === "string" && attrs.key) return `{{${attrs.key}}}`;
    const label = typeof attrs.label === "string" && attrs.label ? attrs.label : typeof attrs.key === "string" ? attrs.key : "";
    return `[${label}]`;
  }
  if (node.type !== "text" || typeof node.text !== "string") return "";
  const marks = new Set((Array.isArray(node.marks) ? (node.marks as Mark[]) : []).map((m) => m?.type));
  // Spaces stay outside the marks, as Markdown needs them to.
  const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(node.text) ?? ["", "", node.text, ""];
  if (!core) return node.text;
  let out = core;
  if (marks.has("underline")) out = `<u>${out}</u>`;
  if (marks.has("italic")) out = `*${out}*`;
  if (marks.has("bold")) out = `**${out}**`;
  return `${lead}${out}${trail}`;
}

/** A paragraph's or heading's words. */
function lineOf(node: Json, keys = false): string {
  return (Array.isArray(node.content) ? node.content.filter(isObject) : []).map((n) => inlineText(n, keys)).join("");
}

/** A list's items, one a line, nested items indented by two spaces. */
function listLines(list: Json, depth: number, keys = false): string[] {
  const ordered = list.type === "orderedList";
  const start = isObject(list.attrs) && Number.isInteger(list.attrs.start) ? (list.attrs.start as number) : 1;
  const out: string[] = [];
  const items = Array.isArray(list.content) ? list.content.filter(isObject) : [];
  items.forEach((item, i) => {
    const marker = ordered ? `${start + i}.` : "-";
    const pad = "  ".repeat(depth);
    let first = true;
    for (const child of Array.isArray(item.content) ? item.content.filter(isObject) : []) {
      if (child.type === "bulletList" || child.type === "orderedList") {
        out.push(...listLines(child, depth + 1, keys));
        continue;
      }
      const words = lineOf(child, keys).replace(/\n/g, " ");
      out.push(first ? `${pad}${marker} ${words}` : `${pad}  ${words}`);
      first = false;
    }
    if (first) out.push(`${pad}${marker}`);
  });
  return out;
}

/** A table as Markdown's rows, the first row as its heading row. */
function tableLines(table: Json, keys = false): string[] {
  const rows = (Array.isArray(table.content) ? table.content.filter(isObject) : []).map((row) =>
    (Array.isArray(row.content) ? row.content.filter(isObject) : []).map((cell) =>
      (Array.isArray(cell.content) ? cell.content.filter(isObject) : [])
        .map((p) => (p.type === "bulletList" || p.type === "orderedList" ? listLines(p, 0, keys).join(" ") : lineOf(p, keys)))
        .join(" ")
        .replace(/\n/g, " ")
        .replace(/\|/g, "\\|")
        .trim(),
    ),
  );
  if (rows.length === 0) return [];
  const width = Math.max(...rows.map((r) => r.length), 1);
  const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  return [line(rows[0]!), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)];
}

/** A block's words as Markdown, or what it is when it has no words of its own; `keys` writes records' places as {{key}}. */
export function blockMarkdown(block: Json, keys = false): string {
  switch (block.type) {
    case "paragraph":
      return lineOf(block, keys);
    case "heading": {
      const level = isObject(block.attrs) && Number.isInteger(block.attrs.level) ? Math.min(3, Math.max(1, block.attrs.level as number)) : 1;
      return `${"#".repeat(level)} ${lineOf(block, keys)}`;
    }
    case "bulletList":
    case "orderedList":
      return listLines(block, 0, keys).join("\n");
    case "table":
      return tableLines(block, keys).join("\n");
    case "image": {
      const alt = isObject(block.attrs) && typeof block.attrs.alt === "string" ? block.attrs.alt.trim() : "";
      return alt ? `[Picture: ${alt}]` : "[Picture]";
    }
    case "horizontalRule":
      return "---";
    case "pageBreak":
      return "[Page break]";
    case "letterhead":
      return "[The school's letterhead]";
    case "issueFooter":
      return "[Number, date and verification code: added when the school issues it]";
    case "signaturePlace": {
      const side = isObject(block.attrs) ? block.attrs.textAlign : null;
      return side === "right" ? "[Signature place, right]" : side === "center" ? "[Signature place, centred]" : "[Signature place]";
    }
    default:
      return "";
  }
}

/** What kind of block it is, as Rahat reads it out: "heading 2", "table". */
export function blockKind(block: Json): string {
  const kind = typeof block.type === "string" ? (BLOCK_KINDS[block.type] ?? block.type) : "block";
  if (block.type === "heading" && isObject(block.attrs) && Number.isInteger(block.attrs.level)) return `${kind} ${block.attrs.level as number}`;
  return kind;
}

/** A document's blocks, top to bottom, as the Rahat bar reads them; a layout's with its records' places as {{key}}. */
export function documentBlocks(body: unknown, read: { recordKeys?: boolean } = {}): DocumentBlock[] {
  const keys = read.recordKeys === true;
  return topBlocks(body).map((block, i) => ({ ref: blockRef(block, i), kind: blockKind(block), text: blockMarkdown(block, keys), fingerprint: blockFingerprint(block) }));
}

/**
 * What a whole page holds, as one short fingerprint: each block's fingerprint
 * in order, so it changes when any block is changed, moved, added or taken
 * out. Undo of a change to a layout's draft, which keeps no versions of its
 * own, checks it to know nobody changed the draft since. What the page adds
 * by itself as soon as it shows a draft, and saves, is left out, since it
 * changes nothing the admin would see: ids for blocks that have none (Rahat's
 * own card, and the blocks Rahat writes; left out of each block's fingerprint
 * too), and an empty line after a page that ends with a table. The Mac
 * browser check of #675 found Undo refused after that save.
 */
export function bodyFingerprint(body: unknown): string {
  const blocks = documentBlocks(body);
  let end = blocks.length;
  while (end > 0 && blocks[end - 1]!.kind === "paragraph" && blocks[end - 1]!.text === "") end--;
  return hash(
    blocks
      .slice(0, end)
      .map((b) => b.fingerprint)
      .join("\n"),
  );
}
