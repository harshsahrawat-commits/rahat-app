import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLOCKS_WITH_ID, checkDocumentBody, documentExtensions, documentSchema, documentText, sameDocument } from "./schema";
import { DOCUMENT_FONTS, fontStack, isDocumentFont } from "../fonts";

/**
 * Rahat's document schema, the one the editor and the server share: what a
 * document may hold, what is dropped before it is saved, and what is refused.
 */

const p = (text: string, attrs: Record<string, unknown> = {}) => ({ type: "paragraph", attrs, content: [{ type: "text", text }] });
const doc = (...content: unknown[]) => ({ type: "doc", content });
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("the blocks", () => {
  it("are Rahat's dozen and the three marks, and nothing else", () => {
    const s = documentSchema();
    expect(Object.keys(s.nodes).sort()).toEqual(
      [
        "bulletList",
        "doc",
        "field",
        "hardBreak",
        "heading",
        "horizontalRule",
        "image",
        "issueFooter",
        "letterhead",
        "listItem",
        "orderedList",
        "pageBreak",
        "paragraph",
        "signaturePlace",
        "table",
        "tableCell",
        "tableHeader",
        "tableRow",
        "text",
      ].sort(),
    );
    expect(Object.keys(s.marks).sort()).toEqual(["bold", "italic", "underline"]);
    for (const block of BLOCKS_WITH_ID) expect(s.nodes[block]!.spec.attrs).toHaveProperty("id");
  });
});

describe("checkDocumentBody", () => {
  it("takes a document with every kind of block, as the schema writes it", () => {
    const body = doc(
      { type: "letterhead", attrs: { id: "lh" } },
      { type: "heading", attrs: { id: "h", level: 2, textAlign: "center" }, content: [{ type: "text", text: "PTM on 14 November" }] },
      p("Dear parents, ", { id: "p1", textAlign: "justify" }),
      {
        type: "paragraph",
        attrs: { id: "p2" },
        content: [
          { type: "text", text: "Name: ", marks: [{ type: "bold" }, { type: "underline" }] },
          { type: "field", attrs: { key: "child.name", label: "Child's name" } },
          { type: "hardBreak" },
          { type: "text", text: "कक्षा ८", marks: [{ type: "italic" }] },
        ],
      },
      { type: "bulletList", attrs: { id: "ul" }, content: [{ type: "listItem", content: [p("Bring the card")] }] },
      { type: "orderedList", attrs: { id: "ol", start: 3 }, content: [{ type: "listItem", content: [p("Third")] }] },
      {
        type: "table",
        attrs: { id: "t" },
        content: [
          { type: "tableRow", content: [{ type: "tableHeader", attrs: { colspan: 2, colwidth: [120, 200] }, content: [p("Subject and marks")] }] },
          { type: "tableRow", content: [{ type: "tableCell", content: [p("Maths")] }, { type: "tableCell", attrs: { align: "right" }, content: [p("86")] }] },
        ],
      },
      { type: "image", attrs: { id: "i", src: PNG, alt: "School stamp", width: 120 } },
      { type: "horizontalRule", attrs: { id: "hr" } },
      { type: "pageBreak", attrs: { id: "pb" } },
      { type: "issueFooter", attrs: { id: "f" } },
      { type: "signaturePlace", attrs: { id: "s1", textAlign: "right" } },
    );
    const checked = checkDocumentBody(body);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    expect((checked.body.content as unknown[]).length).toBe(12);
    expect(documentText(checked.body)).toContain("Name: [Child's name]");
  });

  it("drops what the schema doesn't know before it is saved", () => {
    const checked = checkDocumentBody(doc({ type: "paragraph", attrs: { onclick: "alert(1)", style: "x" }, content: [{ type: "text", text: "Hi" }] }));
    expect(checked).toEqual({ ok: true, body: doc({ type: "paragraph", attrs: { id: null, textAlign: null }, content: [{ type: "text", text: "Hi" }] }) });
  });

  it("keeps a signature place with its alignment, and refuses one aligned some other way or holding words", () => {
    expect(checkDocumentBody(doc({ type: "signaturePlace", attrs: { id: "s1" } }))).toEqual({
      ok: true,
      body: doc({ type: "signaturePlace", attrs: { id: "s1", textAlign: null } }),
    });
    expect(checkDocumentBody(doc({ type: "signaturePlace", attrs: { textAlign: "middle" } }))).toEqual({ ok: false, problem: "attribute" });
    expect(checkDocumentBody(doc({ type: "signaturePlace", content: [{ type: "text", text: "Principal" }] }))).toEqual({ ok: false, problem: "block" });
  });

  it("refuses a block, mark or order the schema doesn't allow", () => {
    expect(checkDocumentBody(doc({ type: "script", content: [] }))).toEqual({ ok: false, problem: "block" });
    expect(checkDocumentBody(doc({ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:x" } }] }] }))).toEqual({
      ok: false,
      problem: "block",
    });
    expect(checkDocumentBody(doc({ type: "text", text: "loose" }))).toEqual({ ok: false, problem: "block" });
    expect(checkDocumentBody(doc({ type: "codeBlock", content: [] }))).toEqual({ ok: false, problem: "block" });
    expect(checkDocumentBody({ type: "paragraph" })).toEqual({ ok: false, problem: "shape" });
    expect(checkDocumentBody([])).toEqual({ ok: false, problem: "shape" });
  });

  it("refuses a picture from a web address or of another kind, and keeps only pictures inside the document", () => {
    expect(checkDocumentBody(doc({ type: "image", attrs: { src: "https://example.com/x.png" } }))).toEqual({ ok: false, problem: "picture" });
    expect(checkDocumentBody(doc({ type: "image", attrs: { src: "data:image/svg+xml;base64,PHN2Zz4=" } }))).toEqual({ ok: false, problem: "picture" });
    expect(checkDocumentBody(doc({ type: "image", attrs: { src: `${PNG}"onerror="x` } }))).toEqual({ ok: false, problem: "picture" });
  });

  it("refuses an attribute of the wrong kind", () => {
    expect(checkDocumentBody(doc({ type: "heading", attrs: { level: 4 }, content: [] }))).toEqual({ ok: false, problem: "attribute" });
    expect(checkDocumentBody(doc(p("x", { textAlign: "middle" })))).toEqual({ ok: false, problem: "attribute" });
    expect(checkDocumentBody(doc(p("x", { id: "<b>" })))).toEqual({ ok: false, problem: "attribute" });
    const badWidth = doc({
      type: "table",
      content: [{ type: "tableRow", content: [{ type: "tableCell", attrs: { colwidth: "100px;background:url(x)" }, content: [p("x")] }] }],
    });
    expect(checkDocumentBody(badWidth)).toEqual({ ok: false, problem: "attribute" });
    expect(checkDocumentBody(doc({ type: "paragraph", content: [{ type: "field", attrs: { key: "Child Name!", label: "x" } }] }))).toEqual({
      ok: false,
      problem: "field",
    });
  });
});

describe("the document fonts", () => {
  it("are the four the database takes, Tinos first, each with Devanagari behind it", () => {
    const migration = readFileSync("supabase/migrations/20261101200000_documents_core.sql", "utf8");
    expect(migration).toContain("font in ('tinos', 'carlito', 'arimo', 'caladea')");
    expect(Object.keys(DOCUMENT_FONTS)).toEqual(["tinos", "carlito", "arimo", "caladea"]);
    expect(fontStack("tinos")).toBe('"Times New Roman", "Rahat Doc Tinos", "Noto Sans Devanagari", "Rahat Doc Devanagari", "Nirmala UI", Mangal, serif');
    // Caladea has no rupee sign, so Tinos stands behind it.
    expect(fontStack("caladea")).toBe('Cambria, "Rahat Doc Caladea", "Rahat Doc Tinos", "Noto Sans Devanagari", "Rahat Doc Devanagari", "Nirmala UI", Mangal, serif');
    expect(isDocumentFont("lexend")).toBe(false);
  });
  it("hands the editor's page the school's letterhead to draw, which changes nothing the document keeps", () => {
    const options = (o?: { letterheadHtml?: string | null }) =>
      (documentExtensions(o).find((e) => e.name === "letterhead") as unknown as { options: { html: string | null } }).options;
    expect(options().html).toBeNull();
    expect(options({ letterheadHtml: '<div class="rahat-lh"></div>' }).html).toBe('<div class="rahat-lh"></div>');
    expect(checkDocumentBody({ type: "doc", content: [{ type: "letterhead" }] })).toMatchObject({ ok: true });
  });
});

describe("sameDocument", () => {
  const card = doc({ type: "letterhead" }, { type: "heading", attrs: { level: 1, textAlign: "center" }, content: [{ type: "text", text: "Holistic Progress Card" }] }, p("Child's name"));

  it("matches a page with its blocks' ids, the schema's own attributes and its keys in another order", () => {
    const saved = {
      content: [
        { attrs: { id: "lh-1" }, type: "letterhead" },
        { type: "heading", content: [{ text: "Holistic Progress Card", type: "text" }], attrs: { textAlign: "center", id: "h-1", level: 1 } },
        { type: "paragraph", attrs: { id: "p-1", textAlign: null }, content: [{ type: "text", text: "Child's name" }] },
      ],
      type: "doc",
    };
    expect(sameDocument(saved, card)).toBe(true);
  });

  it("matches a page with the empty last line the editor keeps after a final table, but not one with words on that line", () => {
    const table = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [p("Signature")] }] }] };
    expect(sameDocument(doc(p("Card"), table, { type: "paragraph", attrs: { id: "x" } }), doc(p("Card"), table))).toBe(true);
    expect(sameDocument(doc(p("Card"), table), doc(p("Card"), table, { type: "paragraph" }, { type: "paragraph" }))).toBe(true);
    expect(sameDocument(doc(p("Card"), table, p("Seal")), doc(p("Card"), table))).toBe(false);
  });

  it("tells a changed word, a moved block or a page the schema refuses", () => {
    expect(sameDocument(doc({ type: "letterhead" }, p("Child's full name")), doc({ type: "letterhead" }, p("Child's name")))).toBe(false);
    expect(sameDocument(doc(p("Child's name"), { type: "letterhead" }), doc({ type: "letterhead" }, p("Child's name")))).toBe(false);
    expect(sameDocument(doc({ type: "nonsense" }), doc({ type: "nonsense" }))).toBe(false);
    expect(sameDocument(null, null)).toBe(false);
  });
});
