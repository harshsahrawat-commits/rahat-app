/**
 * Several PDFs joined into one, in the order given, every page of each
 * (the documents' core, pull request 11, part c, second half: "Download all
 * for printing", the owner's answer 3a of 3 November 2026). Each page is
 * copied as it is, so an issued card keeps its number, its strip and its QR
 * exactly as it was printed once.
 *
 * It runs in the browser, which fetches the issued cards and saves the one
 * file (app/[school]/report-cards/[sectionId]/PrintAll.tsx), and it is loaded
 * only when the button is pressed, so the page doesn't carry it.
 *
 * Through `@cantoo/pdf-lib`, the maintained fork of pdf-lib that the
 * documents plan already chose for signing (docs/documents-plan.md, "Making
 * files": it can append a signature as an incremental update, which the
 * original, unmaintained since 2021, cannot), so Rahat carries one PDF
 * library, not two. Its own example of merging (MIGRATION.md, "copyPages").
 */

import { PDFDocument } from "@cantoo/pdf-lib";

export async function joinPdfs(files: readonly (Uint8Array | ArrayBuffer)[], title?: string): Promise<Uint8Array> {
  const joined = await PDFDocument.create();
  for (const bytes of files) {
    const pdf = await PDFDocument.load(bytes);
    const pages = await joined.copyPages(pdf, pdf.getPageIndices());
    for (const page of pages) joined.addPage(page);
  }
  if (title) joined.setTitle(title);
  return joined.save();
}
