import { describe, expect, it } from "vitest";
import { PDFDocument } from "@cantoo/pdf-lib";
import { joinPdfs } from "./join";

/**
 * Joining issued cards for printing: every page of each file, in the order
 * given, as they were; the joined file carries the title it is given.
 */

/** A PDF of pages of the sizes given, each a different size so the order shows. */
async function pdfOf(...sizes: [number, number][]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const size of sizes) pdf.addPage(size);
  return pdf.save();
}

describe("joinPdfs", () => {
  it("keeps every page of each file, in the order given", async () => {
    const first = await pdfOf([100, 200]);
    const second = await pdfOf([300, 400], [500, 600]);
    const third = await pdfOf([700, 800]);
    const joined = await PDFDocument.load(await joinPdfs([first, second.slice().buffer, third], "Report cards for 4-A, Term II"));
    expect(joined.getPageCount()).toBe(4);
    expect(joined.getPages().map((p) => [p.getWidth(), p.getHeight()])).toEqual([
      [100, 200],
      [300, 400],
      [500, 600],
      [700, 800],
    ]);
    expect(joined.getTitle()).toBe("Report cards for 4-A, Term II");
  });

  it("refuses bytes that aren't a PDF rather than leaving a card out", async () => {
    await expect(joinPdfs([await pdfOf([100, 200]), new TextEncoder().encode("not a pdf")])).rejects.toThrow();
  });
});
