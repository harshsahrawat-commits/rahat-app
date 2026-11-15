/**
 * Rahat's document schema (docs/documents-plan.md, decision 3; the documents'
 * core brief, pull request 3): the blocks a Rahat document is made of, as the
 * editor, the server's save check and, later, printing all read them.
 *
 * A document is stored as Rahat's own JSON: a "doc" holding blocks, each a
 * name Rahat chose with its own attributes. The names are those of the
 * engine Rahat builds on (Tiptap's free core over ProseMirror) wherever they
 * mean the same thing, so no translation stands between the editor and the
 * stored JSON; Rahat's own blocks (the page break, the field chip bound to a
 * record, the letterhead, the issue footer) are defined here. Every Tiptap
 * and ProseMirror import in Rahat sits in this folder or in
 * components/documents/editor (lib/documents/editor/one-module.test.ts), so a
 * later move to another engine (the plan names Lexical, and Wordgard at 1.0)
 * changes these two folders and nothing else.
 *
 * The blocks: paragraphs; three heading levels; bulleted and numbered lists;
 * tables with merged cells and column widths; pictures; dividers; page
 * breaks; field chips; the school's letterhead; the issue footer (number,
 * date, verification code and QR, filled in when a document is issued); and
 * signature places, where a signer's stamp lands.
 * Bold, italic and underline; text aligned left, centre, right or
 * justified. Nothing else: no links (Rahat's documents carry no open
 * links, decision 5), no code, no quotes.
 *
 * A picture is kept inside the document as a small image (a data address of
 * a PNG, JPEG or WebP, resized by the editor before it goes in), so it prints,
 * travels with copies and versions, is read by whoever may read the document
 * and is never erased with the uploads; a document's JSON is at most 2 MB in
 * all. The school's logo comes from School set-up, not from here.
 *
 * Nothing here touches the browser, so the server checks a save against the
 * very schema the editor uses (checkDocumentBody).
 */

import { Node, getSchema, mergeAttributes, type AnyExtension } from "@tiptap/core";
import { Node as PmNode } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import UniqueID from "@tiptap/extension-unique-id";

/** A page break: what follows starts on a new A4 page when printed. */
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: "div[data-page-break]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-page-break": "", class: "rahat-page-break" }), ["span", {}, "Page break"]];
  },
});

/**
 * A field chip: a place bound to one of Rahat's records ("Child's name",
 * "Attendance this term"), filled in when the document is made from a layout.
 * key names the record; label is what the chip shows.
 */
export const FieldChip = Node.create({
  name: "field",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      key: { default: "", parseHTML: (el) => el.getAttribute("data-field") ?? "", renderHTML: (a) => ({ "data-field": a.key }) },
      label: { default: "", parseHTML: (el) => el.textContent ?? "", renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-field]" }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes, { class: "rahat-field" }), String(node.attrs.label || node.attrs.key)];
  },
  renderText({ node }) {
    return `[${String(node.attrs.label || node.attrs.key)}]`;
  },
});

/**
 * The school's letterhead (School set-up › Documents), drawn in its place.
 * The document keeps only the place; the editor's page draws the school's
 * letterhead there from `html` (lib/documents/look.ts, letterheadHtml(),
 * escaped and holding its logos inside it), and the printed page and the
 * downloads draw it themselves. Without it, the place shows its name.
 */
export const Letterhead = Node.create<{ html: string | null }>({
  name: "letterhead",
  group: "block",
  atom: true,
  selectable: true,
  addOptions() {
    return { html: null };
  },
  parseHTML() {
    return [{ tag: "div[data-letterhead]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-letterhead": "", class: "rahat-letterhead" }), ["span", {}, "The school's letterhead"]];
  },
  addNodeView() {
    const html = this.options.html;
    return ({ HTMLAttributes }) => {
      const dom = document.createElement("div");
      for (const [name, value] of Object.entries(mergeAttributes(HTMLAttributes, { "data-letterhead": "" }))) {
        if (typeof value === "string") dom.setAttribute(name, value);
      }
      dom.contentEditable = "false";
      if (html) {
        dom.className = "rahat-letterhead-block";
        // letterheadHtml() escapes every word, and its pictures are data addresses only.
        dom.innerHTML = html;
      } else {
        dom.className = "rahat-letterhead";
        dom.append(Object.assign(document.createElement("span"), { textContent: "The school's letterhead" }));
      }
      return { dom };
    };
  },
});

/** The issue footer: the number, the date, the verification code and its QR, filled in on Issue. */
export const IssueFooter = Node.create({
  name: "issueFooter",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: "div[data-issue-footer]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-issue-footer": "", class: "rahat-issue-footer" }),
      ["span", {}, "Number, date and verification code: added when the school issues it"],
    ];
  },
});

/**
 * A signature place: where a signer's stamp goes when the document is sent
 * for signing (docs/documents.md, section 4, "Signing"). It prints as an
 * empty place the size of a stamp with a dotted line, as a slot on the
 * signatures page does (lib/documents/signing/pages.ts), so a document
 * printed for ink is signed on that line. The first place in the document is
 * the first signer's, the second the second signer's, and so on; the editor
 * numbers them so ("Signature 1"). Aligned left, centre or right with the
 * text, as a letter puts the principal's signature on the right.
 */
export const SignaturePlace = Node.create({
  name: "signaturePlace",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  parseHTML() {
    return [{ tag: "div[data-signature-place]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-signature-place": "", class: "rahat-signature-place" }),
      ["span", { class: "rahat-signature-box" }, "Signature place"],
    ];
  },
  renderText() {
    return "[Signature place]";
  },
});

/** The kinds of picture a document keeps inside it. */
export const PICTURE_PREFIX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/** A picture kept inside the document; width in pixels on the A4 page, or empty for its natural size. */
export const Picture = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      width: { default: null },
    };
  },
  parseHTML() {
    return [
      {
        tag: "img[src]",
        // Only pictures the document can keep inside it; a picture pasted
        // from a web address is left out rather than fetched.
        getAttrs: (el) => {
          const src = (el as HTMLElement).getAttribute("src") ?? "";
          return PICTURE_PREFIX.test(src) ? { src, alt: (el as HTMLElement).getAttribute("alt") ?? "" } : false;
        },
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(HTMLAttributes, { class: "rahat-picture" })];
  },
});

/** The blocks that carry their own lasting id, for comments and, later, Rahat's edits. */
export const BLOCKS_WITH_ID = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "table",
  "image",
  "horizontalRule",
  "pageBreak",
  "letterhead",
  "issueFooter",
  "signaturePlace",
] as const;

/**
 * Rahat's document extensions, the same for the editor and the server. The
 * editor adds only its key bindings and history; the schema is this. The
 * editor also hands in the school's letterhead to draw (it changes nothing
 * the document keeps).
 */
export function documentExtensions(o: { letterheadHtml?: string | null } = {}): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      blockquote: false,
      code: false,
      codeBlock: false,
      strike: false,
      link: false,
    }),
    TableKit.configure({ table: { resizable: true } }),
    TextAlign.configure({ types: ["heading", "paragraph", "signaturePlace"], alignments: ["left", "center", "right", "justify"] }),
    UniqueID.configure({ types: [...BLOCKS_WITH_ID] }),
    PageBreak,
    FieldChip,
    Letterhead.configure({ html: o.letterheadHtml ?? null }),
    IssueFooter,
    Picture,
    SignaturePlace,
  ];
}

let schema: ReturnType<typeof getSchema> | null = null;
/** The ProseMirror schema of a Rahat document, made once. */
export function documentSchema() {
  if (!schema) schema = getSchema(documentExtensions());
  return schema;
}

export type BodyProblem = "shape" | "block" | "picture" | "field" | "attribute";

const FIELD_KEY = /^[a-z][a-z0-9_.]{0,63}$/;
const isNull = (v: unknown) => v === null || v === undefined;
const intIn = (lo: number, hi: number) => (v: unknown) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const oneOf = (...values: unknown[]) => (v: unknown) => values.includes(v);
const orNull = (rule: (v: unknown) => boolean) => (v: unknown) => isNull(v) || rule(v);
const blockId = orNull((v) => typeof v === "string" && v.length >= 1 && v.length <= 64 && /^[A-Za-z0-9_-]+$/.test(v));
const align = orNull(oneOf("left", "center", "right", "justify"));
const cell = {
  colspan: intIn(1, 50),
  rowspan: intIn(1, 200),
  colwidth: orNull((v) => Array.isArray(v) && v.length <= 50 && v.every((w) => w === null || intIn(1, 2000)(w))),
  align: orNull(oneOf("left", "center", "right")),
};

/** What each attribute may hold, block by block; an attribute not named here is never kept. */
const ATTRIBUTE_RULES: Record<string, Record<string, (v: unknown) => boolean>> = {
  paragraph: { id: blockId, textAlign: align },
  heading: { id: blockId, textAlign: align, level: intIn(1, 3) },
  bulletList: { id: blockId },
  orderedList: { id: blockId, start: intIn(0, 9999), type: orNull(oneOf("1", "a", "A", "i", "I")) },
  horizontalRule: { id: blockId },
  table: { id: blockId },
  tableCell: cell,
  tableHeader: cell,
  pageBreak: { id: blockId },
  letterhead: { id: blockId },
  issueFooter: { id: blockId },
  signaturePlace: { id: blockId, textAlign: align },
  image: {
    id: blockId,
    src: (v) => typeof v === "string" && PICTURE_PREFIX.test(v),
    alt: (v) => typeof v === "string" && v.length <= 300,
    width: orNull(intIn(16, 2000)),
  },
  field: { key: (v) => typeof v === "string" && FIELD_KEY.test(v), label: (v) => typeof v === "string" && v.length <= 100 },
};

/**
 * Whether a body is a Rahat document by the editor's own schema: only
 * Rahat's blocks and marks, in an order the schema allows, each attribute
 * of the kind it should be (a picture kept inside the document, a field chip
 * naming a record by its key, an alignment of the four). Answers the body as
 * the schema writes it, so anything the schema does not know is dropped
 * before it is saved. The size limit is checked by isDocumentBody
 * (lib/documents/rules.ts) and the database.
 */
export function checkDocumentBody(body: unknown): { ok: true; body: Record<string, unknown> } | { ok: false; problem: BodyProblem } {
  if (typeof body !== "object" || body === null || Array.isArray(body) || (body as { type?: unknown }).type !== "doc") {
    return { ok: false, problem: "shape" };
  }
  let node: PmNode;
  try {
    node = PmNode.fromJSON(documentSchema(), body as Record<string, unknown>);
    node.check();
  } catch {
    return { ok: false, problem: "block" };
  }
  let problem: BodyProblem | null = null;
  node.descendants((n) => {
    if (problem) return false;
    const rules = ATTRIBUTE_RULES[n.type.name] ?? {};
    for (const [name, value] of Object.entries(n.attrs)) {
      const rule = rules[name];
      if (!rule || !rule(value)) {
        problem = n.type.name === "image" && name === "src" ? "picture" : n.type.name === "field" ? "field" : "attribute";
        return false;
      }
    }
    return true;
  });
  return problem ? { ok: false, problem } : { ok: true, body: node.toJSON() as Record<string, unknown> };
}

/** A document's plain words, block by block, for search and the plain-text download. */
export function documentText(body: unknown): string {
  try {
    const node = PmNode.fromJSON(documentSchema(), body as Record<string, unknown>);
    return node.textBetween(0, node.content.size, "\n\n", (leaf) => (leaf.type.name === "field" ? `[${String(leaf.attrs.label || leaf.attrs.key)}]` : ""));
  } catch {
    return "";
  }
}

/**
 * Whether two bodies hold the same page, setting aside what the editor adds
 * by itself as a page opens: the blocks' ids, the attributes the schema fills
 * in, and the empty line it keeps after a table that ends the page. The
 * editor saves those on its own, so a card nobody changed still matches the
 * card it came from (the Mac check of 2 November 2026). A body the schema
 * refuses matches nothing. It tells the admin which versions of a report card
 * carry the school's changes.
 */
export function sameDocument(a: unknown, b: unknown): boolean {
  const plain = (body: unknown): string | null => {
    if (typeof body !== "object" || body === null) return null;
    try {
      const json = PmNode.fromJSON(documentSchema(), body as Record<string, unknown>).toJSON() as { content?: { type: string; content?: unknown[] }[] };
      const blocks = [...(json.content ?? [])];
      while (blocks.length > 0 && blocks[blocks.length - 1]!.type === "paragraph" && !blocks[blocks.length - 1]!.content?.length) blocks.pop();
      return JSON.stringify({ ...json, content: blocks }, (key, value) => (key === "id" ? undefined : value));
    } catch {
      return null;
    }
  };
  const left = plain(a);
  return left !== null && left === plain(b);
}
