// Where a document's signature places landed on its PDF printed for signing
// (places.ts): each place's box by its number, the links taken out so the
// signed document carries none, a PDF with no place untouched; and, where
// Rahat can print (pdf.test.ts says where), a real print of a letter with two
// places, each found where the page puts it, with a stamp drawn into one.

import { existsSync } from "node:fs";
import { PDFArray, PDFDocument, PDFString } from "@cantoo/pdf-lib";
import { afterAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { SIGNATURE_PLACE_LINK } from "../editor/print-html";
import { printablePage } from "../print/page";
import { closePrinter, printPdf } from "../print/pdf";
import { appendStamp, isPrefix } from "./pdf";
import { signaturePlaceCount, takePlaces } from "./places";
import { SIGNATURES_PAGE } from "./sizes";

const canPrint =
  Boolean(process.env.RAHAT_CHROME_PATH) ||
  (process.platform === "linux" && process.arch === "x64") ||
  (process.platform === "darwin" && existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));

afterAll(async () => {
  await closePrinter();
});

/** A PDF with link annotations, as Chromium writes them: each [page, uri, rect]. */
async function withLinks(links: [number, string, [number, number, number, number]][], pages = 2): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pages; i++) pdf.addPage([595.28, 841.89]);
  for (const [page, uri, rect] of links) {
    const annot = pdf.context.register(
      pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: rect, A: { Type: "Action", S: "URI", URI: PDFString.of(uri) } }),
    );
    pdf.getPage(page - 1).node.addAnnot(annot);
  }
  return pdf.save();
}

/** Every link left on a PDF's pages. */
async function linksOf(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().flatMap((page) => {
    const annots = page.node.Annots();
    if (!(annots instanceof PDFArray)) return [];
    return annots.asArray().map((_, k) => String(annots.lookup(k)));
  });
}

describe("a document's signature places", () => {
  it("are counted wherever they sit, in a table cell too", () => {
    const cell = (content: unknown[]) => ({ type: "tableCell", content });
    const body = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Dear parents," }] },
        { type: "signaturePlace" },
        { type: "table", content: [{ type: "tableRow", content: [cell([{ type: "signaturePlace" }]), cell([{ type: "paragraph" }])] }] },
      ],
    };
    expect(signaturePlaceCount(body)).toBe(2);
    expect(signaturePlaceCount({ type: "doc", content: [] })).toBe(0);
    expect(signaturePlaceCount(null)).toBe(0);
  });

  it("are found by number, the stamp's height kept from each place's top, and their links taken out", async () => {
    const bytes = await withLinks([
      [1, `${SIGNATURE_PLACE_LINK}1`, [56.7, 300, 306.7, 354.8]],
      [2, `${SIGNATURE_PLACE_LINK}2`, [300, 700, 425, 754]],
      [2, "https://example.com/", [10, 10, 20, 20]],
    ]);
    const { bytes: kept, places } = await takePlaces(bytes);
    // Full width: 250 wide, a stamp's 54 tall, from the top at 354.8.
    expect(places.get(1)).toEqual({ page: 1, x: 56.7, y: 354.8 - 54, w: 250, h: 54 });
    // Half a stamp's width (a table cell): the stamp's shape at that width, its rule (half as far down) on the
    // place's dotted line, a full stamp's rule below the place's top.
    const second = places.get(2)!;
    expect(second.page).toBe(2);
    expect(second.w).toBe(125);
    expect(second.h).toBeCloseTo((SIGNATURES_PAGE.stampHeight * 125) / SIGNATURES_PAGE.stampWidth, 6);
    const rule = second.y + second.h - (SIGNATURES_PAGE.stampRule * second.h) / SIGNATURES_PAGE.stampHeight;
    expect(rule).toBeCloseTo(754 - SIGNATURES_PAGE.stampRule, 6);
    // Only the places' links go; any other stays as it was.
    const left = await linksOf(kept);
    expect(left).toHaveLength(1);
    expect(left[0]).toContain("example.com");
    expect(left.join(" ")).not.toContain(SIGNATURE_PLACE_LINK);
  });

  it("leave a PDF with no place's link exactly as it was", async () => {
    const bytes = await withLinks([[1, "https://example.com/", [10, 10, 20, 20]]], 1);
    const { bytes: kept, places } = await takePlaces(bytes);
    expect(kept).toBe(bytes);
    expect(places.size).toBe(0);
  });
});

describe.runIf(canPrint)("printed for signing", () => {
  it("finds each place where the page puts it, takes its link out, and a stamp drawn there lands in it", async () => {
    const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const body = {
      type: "doc",
      content: [
        para("Dear parents,"),
        para("Sports day is on Friday."),
        { type: "signaturePlace" },
        para("Class teacher"),
        { type: "pageBreak" },
        para("Yours sincerely,"),
        { type: "signaturePlace", attrs: { textAlign: "right" } },
        para("Principal"),
      ],
    };
    const page = await printablePage({ title: "Sports day", body, font: "tinos", signing: true });
    expect(page).toContain(`href="${SIGNATURE_PLACE_LINK}1"`);
    expect(page).toContain(`href="${SIGNATURE_PLACE_LINK}2"`);
    const printed = await printPdf(page);
    const { bytes, places } = await takePlaces(printed);

    const first = places.get(1)!;
    const second = places.get(2)!;
    expect(first.page).toBe(1);
    expect(second.page).toBe(2);
    // A stamp wide, at the left margin (20 mm, about 56.7 points), and at the right margin when aligned right.
    expect(first.w).toBeGreaterThan(SIGNATURES_PAGE.stampWidth - 2);
    expect(first.w).toBeLessThan(SIGNATURES_PAGE.stampWidth + 1);
    expect(Math.abs(first.x - 56.7)).toBeLessThan(2);
    expect(Math.abs(second.x + second.w - (595.28 - 56.7))).toBeLessThan(2);
    // Below the letter's first lines on page 1.
    expect(first.y).toBeLessThan(841.89 - 56.7 - 40);
    expect(await linksOf(bytes)).toEqual([]);

    // A stamp drawn into the second place appends to the kept bytes, as each signature does.
    const stamp = await printPdf(
      `<!doctype html><html><head><style>@page{size:${SIGNATURES_PAGE.stampWidth}pt ${SIGNATURES_PAGE.stampHeight}pt;margin:0}</style></head><body>Anil Verma</body></html>`,
    );
    const signed = await appendStamp(bytes, stamp, { box: second });
    expect(isPrefix(bytes, signed)).toBe(true);
  }, testLimit(60_000));
});
