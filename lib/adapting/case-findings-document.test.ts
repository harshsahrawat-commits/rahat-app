// A case's file made into the document the general reader is given
// (case-findings-document.ts): photos as the pages of one document in the
// order the case keeps them; a PDF with its pages counted, refused when it
// has more than one reading takes or is locked with a password; a Word file
// as its words and tables in HTML with each picture named; a text file as
// its paragraphs. All before the model is asked, so a refusal costs nothing.

import { PDFDocument } from "@cantoo/pdf-lib";
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from "docx";
import { describe, expect, it } from "vitest";
import { WORD_TYPE } from "@/lib/documents/reading/kinds";
import { FINDINGS_PDF_MAX_PAGES, FINDINGS_TEXT_MAX_CHARS } from "./case-findings";
import { findingsDocument, pdfPages, textAsHtml } from "./case-findings-document";

const enc = new TextEncoder();
const file = (contentType: string, bytes: Uint8Array) => ({ contentType, bytes });

async function pdf(pages: number, password?: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([200, 200]);
  if (password) doc.encrypt({ userPassword: password, ownerPassword: `${password}-owner` });
  return doc.save();
}

const word = async (children: (Paragraph | Table)[]) => new Uint8Array(await Packer.toBuffer(new Document({ sections: [{ children }] })));

describe("a case's file as the reader's document", () => {
  it("gives photos as the pages of one document, in the order the case keeps them", async () => {
    const one = enc.encode("first page");
    const two = enc.encode("second page");
    const made = await findingsDocument([file("image/jpeg", one), file("image/png", two)]);
    expect(made.ok && made.doc.kind === "photos" && made.doc.pages.map((p) => p.toString())).toEqual(["first page", "second page"]);
  });

  it("gives a PDF as it is, with its pages counted so a finding's page is checked", async () => {
    const bytes = await pdf(3);
    expect(await pdfPages(bytes)).toEqual({ pages: 3, locked: false });
    const made = await findingsDocument([file("application/pdf", bytes)]);
    expect(made.ok && made.doc.kind === "pdf" && made.doc.pages).toBe(3);
  });

  it("refuses a PDF of more pages than one reading takes, saying how many it has", async () => {
    const made = await findingsDocument([file("application/pdf", await pdf(FINDINGS_PDF_MAX_PAGES + 1))]);
    expect(made).toEqual({ ok: false, problem: "pages", pages: FINDINGS_PDF_MAX_PAGES + 1 });
    expect((await findingsDocument([file("application/pdf", await pdf(FINDINGS_PDF_MAX_PAGES))])).ok).toBe(true);
  });

  it("refuses a PDF locked with a password, which the model cannot read", async () => {
    const bytes = await pdf(2, "secret");
    expect((await pdfPages(bytes)).locked).toBe(true);
    expect(await findingsDocument([file("application/pdf", bytes)])).toEqual({ ok: false, problem: "locked" });
  });

  it("leaves a PDF pdf-lib cannot open to the model, with its pages not known", async () => {
    const made = await findingsDocument([file("application/pdf", enc.encode("%PDF-1.7 something pdf-lib cannot follow"))]);
    expect(made.ok && made.doc.kind === "pdf" && made.doc.pages).toBeUndefined();
  });

  it("gives a Word file as its words and tables in HTML", async () => {
    const bytes = await word([
      new Paragraph({ children: [new TextRun("Half-day leave needs the vice principal's sign-off.")] }),
      new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph("Monday")] }), new TableCell({ children: [new Paragraph("Mrs Kapoor")] })] })] }),
    ]);
    const made = await findingsDocument([file(WORD_TYPE, bytes)]);
    expect(made.ok && made.doc.kind).toBe("html");
    if (!made.ok || made.doc.kind !== "html") return;
    expect(made.doc.html).toContain("Half-day leave needs the vice principal");
    expect(made.doc.html).toContain("<table");
    expect(made.doc.html).toContain("Mrs Kapoor");
  });

  it("refuses a Word file with no words, and one that is not a Word file at all", async () => {
    expect(await findingsDocument([file(WORD_TYPE, await word([new Paragraph("")]))])).toEqual({ ok: false, problem: "empty" });
    expect(await findingsDocument([file(WORD_TYPE, enc.encode("not a zip"))])).toEqual({ ok: false, problem: "unreadable" });
  });

  it("gives a text file as its paragraphs, escaped, and refuses one with no words or too many", async () => {
    const made = await findingsDocument([file("text/plain", enc.encode("﻿Minutes of 3 Nov\r\nPresent: all\r\n\r\nFees < 10th & late fee 50"))]);
    expect(made.ok && made.doc.kind === "html" && made.doc.html).toBe("<p>Minutes of 3 Nov<br>Present: all</p>\n<p>Fees &lt; 10th &amp; late fee 50</p>");
    expect(await findingsDocument([file("text/plain", enc.encode("  \n\n "))])).toEqual({ ok: false, problem: "empty" });
    expect(await findingsDocument([file("text/plain", enc.encode("a".repeat(FINDINGS_TEXT_MAX_CHARS)))])).toEqual({ ok: false, problem: "long" });
  });

  it("refuses files the reader does not take, checked again here", async () => {
    expect(await findingsDocument([file("text/csv", enc.encode("a,b"))])).toEqual({ ok: false, problem: "type" });
    expect(await findingsDocument([file("application/pdf", await pdf(1)), file("image/jpeg", enc.encode("x"))])).toEqual({ ok: false, problem: "type" });
    expect(await findingsDocument([])).toEqual({ ok: false, problem: "type" });
  });

  it("writes a text file's tags as words, never as HTML", () => {
    expect(textAsHtml("<script>alert(1)</script>")).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
  });
});
