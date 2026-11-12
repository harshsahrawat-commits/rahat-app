// Signatures appended to a signed document's PDF (pdf.ts): every step's file
// begins with the one before, byte for byte, so the bytes the first signer
// saw begin the final file; the signatures page is added once and found
// again; a stamp lands in its box; the certificate page comes last. The
// inputs are PDFs pdf-lib makes here, so no browser is needed.

import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";
import { appendPages, appendStamp, isPrefix, SIGNATURES_PAGE, signaturesPageOf, slotBox } from "./pdf";

async function onePage(words: string, size: [number, number] = [595.28, 841.89]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage(size).drawText(words, { x: 10, y: size[1] / 2, size: 10, font });
  return pdf.save();
}

async function twoPages(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([595.28, 841.89]);
  pdf.addPage([595.28, 841.89]);
  return pdf.save();
}

describe("appending signatures", () => {
  it("adds the signatures page once, after the document's pages, and every file begins with the one before", async () => {
    const sent = await twoPages();
    const sigPage = await onePage("Signatures");
    const first = await appendStamp(sent, await onePage("Ritu Sharma", [250, 54]), { slot: 1, signaturesPage: sigPage });
    const second = await appendStamp(first, await onePage("Anil Verma", [250, 54]), { slot: 2, signaturesPage: sigPage });
    const certified = await appendPages(second, await onePage("Certificate of completion"));

    expect(isPrefix(sent, first)).toBe(true);
    expect(isPrefix(first, second)).toBe(true);
    expect(isPrefix(second, certified)).toBe(true);
    expect(isPrefix(sent, certified)).toBe(true);

    expect(await signaturesPageOf(sent)).toBeNull();
    expect(await signaturesPageOf(first)).toBe(3);
    expect(await signaturesPageOf(second)).toBe(3);
    expect((await PDFDocument.load(second)).getPageCount()).toBe(3);
    const final = await PDFDocument.load(certified);
    expect(final.getPageCount()).toBe(4);
    expect(await signaturesPageOf(certified)).toBe(3);
  });

  it("draws a stamp in the signer's box on the document, adding no page", async () => {
    const sent = await twoPages();
    const signed = await appendStamp(sent, await onePage("Ritu Sharma", [250, 54]), { box: { page: 2, x: 300, y: 100, w: 125, h: 27 } });
    expect(isPrefix(sent, signed)).toBe(true);
    const pdf = await PDFDocument.load(signed);
    expect(pdf.getPageCount()).toBe(2);
    expect(await signaturesPageOf(signed)).toBeNull();
    // The page now draws one more object (the stamp, as a form).
    const before = (await PDFDocument.load(sent)).getPages()[1]!.node.Resources()?.toString() ?? "";
    expect(pdf.getPages()[1]!.node.Resources()?.toString()).not.toBe(before);
  });

  it("gives a family's signatures their own page after a form staff already signed, leaving staff's page untouched", async () => {
    const sigPage = await onePage("Signatures");
    const staffSigned = await appendStamp(await twoPages(), await onePage("Ritu Sharma", [250, 54]), { slot: 1, signaturesPage: sigPage });
    const issued = await appendPages(staffSigned, await onePage("Certificate of completion"));
    const staffPage = (await PDFDocument.load(issued)).getPages()[2]!.node.Resources()?.toString();

    const family = await appendStamp(issued, await onePage("Priya Kumar", [250, 54]), { slot: 1, signaturesPage: await onePage("Family"), kind: "family" });
    const second = await appendStamp(family, await onePage("Rakesh Kumar", [250, 54]), { slot: 2, signaturesPage: null, kind: "family" });
    expect(isPrefix(issued, family)).toBe(true);
    expect(isPrefix(family, second)).toBe(true);
    expect(await signaturesPageOf(issued, "family")).toBeNull();
    expect(await signaturesPageOf(second)).toBe(3);
    expect(await signaturesPageOf(second, "family")).toBe(5);
    const pdf = await PDFDocument.load(second);
    expect(pdf.getPageCount()).toBe(5);
    // Staff's page draws nothing new: both family stamps went on the family's page.
    expect(pdf.getPages()[2]!.node.Resources()?.toString()).toBe(staffPage);
  });

  it("refuses a box on a page the document doesn't have", async () => {
    await expect(appendStamp(await twoPages(), await onePage("x", [250, 54]), { box: { page: 5, x: 0, y: 0, w: 10, h: 10 } })).rejects.toThrow(
      "no page 5",
    );
  });
});

describe("the signatures page's slots", () => {
  it("sit one under another inside the margins, ten to a page", () => {
    const s = SIGNATURES_PAGE;
    const first = slotBox(1, 3);
    const last = slotBox(s.slots, 3);
    expect(first).toMatchObject({ page: 3, x: s.margin, w: s.stampWidth, h: s.stampHeight });
    expect(first.y + first.h).toBeCloseTo(s.height - s.firstSlotTop);
    expect(first.y - slotBox(2, 3).y).toBeCloseTo(s.slotHeight);
    expect(last.y).toBeGreaterThan(s.margin);
    expect(() => slotBox(0, 3)).toThrow();
    expect(() => slotBox(s.slots + 1, 3)).toThrow();
  });
});
