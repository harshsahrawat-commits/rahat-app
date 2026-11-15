/**
 * Where each signature place landed on a document printed for signing, so
 * each signer's stamp is drawn there (docs/documents.md, section 4,
 * "Signing"; the signing plan's choice of finding the place on the PDF with
 * pdf-lib's own objects, no new dependency).
 *
 * Printed for signing, the n-th signature place in the document is a link to
 * SIGNATURE_PLACE_LINK followed by n (lib/documents/editor/print-html.ts),
 * and Chromium writes every link into the PDF as a link annotation whose
 * rectangle is the place, in PDF points from the page's bottom left. Rahat
 * reads those rectangles and takes the links out again before the PDF is
 * kept, so a signed document carries no link, as no Rahat document does
 * (the documents plan, decision 5). The reserved .invalid name (RFC 2606)
 * means no link could reach anywhere even if one were left.
 *
 * The place kept for a stamp is the place's width and a stamp's height at
 * that width, set so the stamp's rule lands on the place's dotted line. The
 * dotted line is always a full stamp's rule below the place's top
 * (lib/documents/print/page.ts), so in a table cell narrower than a stamp,
 * where the stamp is drawn smaller and its rule sits higher in it, the box
 * moves down by the difference.
 */

import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFString } from "@cantoo/pdf-lib";
import { SIGNATURE_PLACE_LINK } from "../editor/print-html";
import type { StampBox } from "./pdf";
import { SIGNATURES_PAGE } from "./sizes";

type Json = Record<string, unknown>;

/** How many signature places a document's body holds, in tables too. */
export function signaturePlaceCount(body: unknown): number {
  if (typeof body !== "object" || body === null) return 0;
  const node = body as Json;
  const own = node.type === "signaturePlace" ? 1 : 0;
  return own + (Array.isArray(node.content) ? node.content.reduce((sum: number, child) => sum + signaturePlaceCount(child), 0) : 0);
}

/** The text of a PDF string, or null. */
function textOf(value: unknown): string | null {
  return value instanceof PDFString || value instanceof PDFHexString ? value.decodeText() : null;
}

/**
 * Each signature place's box on a PDF printed for signing, by its number
 * (the first place in the document is 1), and the PDF without the places'
 * links. A PDF with no such link comes back as it was, byte for byte.
 */
export async function takePlaces(bytes: Uint8Array): Promise<{ bytes: Uint8Array; places: Map<number, StampBox> }> {
  const pdf = await PDFDocument.load(bytes);
  const found = new Map<number, StampBox & { tall: number }>();
  let removed = 0;
  pdf.getPages().forEach((page, index) => {
    const annots = page.node.Annots();
    if (!(annots instanceof PDFArray)) return;
    for (let k = annots.size() - 1; k >= 0; k--) {
      const annot = annots.lookup(k);
      if (!(annot instanceof PDFDict)) continue;
      const action = annot.lookup(PDFName.of("A"));
      const uri = action instanceof PDFDict ? textOf(action.lookup(PDFName.of("URI"))) : null;
      if (!uri?.startsWith(SIGNATURE_PLACE_LINK)) continue;
      annots.remove(k);
      removed++;
      const n = Number(uri.slice(SIGNATURE_PLACE_LINK.length));
      const rect = annot.lookup(PDFName.of("Rect"));
      if (!Number.isInteger(n) || n < 1 || !(rect instanceof PDFArray) || rect.size() !== 4) continue;
      const corners = [0, 1, 2, 3].map((j) => rect.lookup(j));
      if (!corners.every((c) => c instanceof PDFNumber)) continue;
      const [x1, y1, x2, y2] = corners.map((c) => (c as PDFNumber).asNumber()) as [number, number, number, number];
      const left = Math.min(x1, x2);
      const top = Math.max(y1, y2);
      const w = Math.abs(x2 - x1);
      const tall = Math.abs(y2 - y1);
      const h = Math.min(tall, (SIGNATURES_PAGE.stampHeight * w) / SIGNATURES_PAGE.stampWidth);
      if (!(w > 0 && h > 0)) continue;
      // The stamp is drawn at h / stampHeight of its size, its rule that much higher in it than the place's dotted line.
      const drop = Math.min(tall - h, SIGNATURES_PAGE.stampRule * (1 - h / SIGNATURES_PAGE.stampHeight));
      // A place split over two pages (it is kept whole, so this should not happen) keeps its taller part.
      const known = found.get(n);
      if (!known || tall > known.tall) found.set(n, { page: index + 1, x: left, y: top - drop - h, w, h, tall });
    }
  });
  const places = new Map<number, StampBox>([...found].map(([n, { page, x, y, w, h }]) => [n, { page, x, y, w, h }]));
  if (removed === 0) return { bytes, places };
  return { bytes: await pdf.save(), places };
}
