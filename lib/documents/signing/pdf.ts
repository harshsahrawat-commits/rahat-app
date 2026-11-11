/**
 * Each signature, and at the end the certificate page, appended to a signed
 * document's PDF as an incremental update (docs/documents-plan.md,
 * "Signing", decision 9; the signing tail's S2): the bytes are loaded for an
 * incremental update and saved, so the new file is the old one, byte for
 * byte, with only the change written after it. The bytes every signer saw,
 * printed once when the issuer sent it, therefore stay the start of the
 * final file by construction (pdf.test.ts proves it on each step).
 *
 * The stamp and the pages are PDFs Rahat printed with the same Chromium and
 * fonts as the document (pages.ts), so a Hindi name prints as well as an
 * English one and Rahat carries no font code for pdf-lib: a stamp is drawn
 * as an embedded page, scaled into its place; a page is copied in whole.
 *
 * Where a stamp goes: the signer's box on the document when the document has
 * a signature place, or otherwise its numbered slot on the signatures page,
 * which the first such stamp adds once, after the document's own pages.
 * Rahat marks that page in its page dictionary so a later signature finds it.
 * A family's signatures on their copy of an issued form get a page of their
 * own, marked apart: the form may already carry staff's signatures page from
 * its own signing, and a parent's stamp must never land on a staff signature.
 *
 * Through `@cantoo/pdf-lib` 2.11.1, the fork the documents plan chose for
 * this ("Making files"): `PDFDocument.load(bytes, { forIncrementalUpdate:
 * true })` then `save()` writes the original plus the increment (its
 * README, "Incremental Document Modification", read through Context7 on
 * 11 November 2026).
 */

import { PDFBool, PDFDocument, PDFName } from "@cantoo/pdf-lib";

/**
 * Whose signatures page: staff's, on a document sent for signing, or a
 * family's, on their signed copy of an issued form (which may already hold
 * staff's page).
 */
export type SignaturesKind = "signing" | "family";

/** The mark on each kind of signatures page Rahat adds, so a later signature finds it. */
const SIGNATURES_MARKS: Record<SignaturesKind, PDFName> = {
  signing: PDFName.of("RahatSignatures"),
  family: PDFName.of("RahatFamilySignatures"),
};

/** A place on a page, in PDF points from the page's bottom left; pages count from 1. */
export type StampBox = { page: number; x: number; y: number; w: number; h: number };

/**
 * The signatures page: A4 in points, the slots' places on it, and the size of
 * a stamp in a slot. pages.ts prints the page's words to the same
 * measurements, so the slot outlines and the stamps meet.
 */
export const SIGNATURES_PAGE = {
  width: 595.28,
  height: 841.89,
  /** 20 mm, the document's own margin. */
  margin: 56.69,
  /** From the top of the page to the top of the first slot. */
  firstSlotTop: 150,
  slotHeight: 64,
  stampWidth: 250,
  stampHeight: 54,
  slots: 10,
} as const;

/** Where slot n's stamp goes on the signatures page, in PDF points from the bottom left. */
export function slotBox(slot: number, page: number): StampBox {
  const s = SIGNATURES_PAGE;
  if (!Number.isInteger(slot) || slot < 1 || slot > s.slots) throw new Error(`no slot ${slot} on the signatures page`);
  const top = s.firstSlotTop + (slot - 1) * s.slotHeight;
  return { page, x: s.margin, y: s.height - top - s.stampHeight, w: s.stampWidth, h: s.stampHeight };
}

/** The page number (from 1) of the signatures page of this kind Rahat added to these bytes, if any. */
export async function signaturesPageOf(bytes: Uint8Array, kind: SignaturesKind = "signing"): Promise<number | null> {
  const pdf = await PDFDocument.load(bytes);
  const mark = SIGNATURES_MARKS[kind];
  const pages = pdf.getPages();
  for (let i = 0; i < pages.length; i++) {
    if (pages[i]!.node.get(mark) === PDFBool.True) return i + 1;
  }
  return null;
}

/**
 * One signature appended: the stamp (a one-page PDF) drawn in the signer's
 * box, or, with no box, in its slot on the signatures page, which is copied
 * in from `signaturesPage` (a one-page PDF) the first time; signaturesPageOf()
 * says whether it is needed. `kind` says whose page (staff's by default).
 * Returns the new bytes, which begin with `latest`.
 */
export async function appendStamp(
  latest: Uint8Array,
  stamp: Uint8Array,
  place: { box: StampBox } | { slot: number; signaturesPage: Uint8Array | null; kind?: SignaturesKind },
): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(latest, { forIncrementalUpdate: true });
  let box: StampBox;
  if ("box" in place) {
    box = place.box;
  } else {
    const mark = SIGNATURES_MARKS[place.kind ?? "signing"];
    let pageNumber = pdf.getPages().findIndex((p) => p.node.get(mark) === PDFBool.True) + 1;
    if (pageNumber === 0) {
      if (!place.signaturesPage) throw new Error("the signatures page is needed and was not given");
      const source = await PDFDocument.load(place.signaturesPage);
      const [copied] = await pdf.copyPages(source, [0]);
      copied!.node.set(mark, PDFBool.True);
      pdf.addPage(copied);
      pageNumber = pdf.getPageCount();
    }
    box = slotBox(place.slot, pageNumber);
  }
  const page = pdf.getPages()[box.page - 1];
  if (!page) throw new Error(`the PDF has no page ${box.page}`);
  const [drawn] = await pdf.embedPdf(stamp, [0]);
  // Scaled to fit the box, keeping the stamp's shape, at the box's bottom left.
  const scale = Math.min(box.w / drawn!.width, box.h / drawn!.height);
  page.drawPage(drawn!, { x: box.x, y: box.y, width: drawn!.width * scale, height: drawn!.height * scale });
  return pdf.save();
}

/** Pages appended after the last one (the certificate of completion). Returns the new bytes, which begin with `latest`. */
export async function appendPages(latest: Uint8Array, pages: Uint8Array): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(latest, { forIncrementalUpdate: true });
  const source = await PDFDocument.load(pages);
  const copied = await pdf.copyPages(source, source.getPageIndices());
  for (const page of copied) pdf.addPage(page);
  return pdf.save();
}

/** Whether `earlier` is the start of `later`, byte for byte (and `later` is longer). */
export function isPrefix(earlier: Uint8Array, later: Uint8Array): boolean {
  if (later.byteLength <= earlier.byteLength) return false;
  for (let i = 0; i < earlier.byteLength; i++) if (earlier[i] !== later[i]) return false;
  return true;
}
