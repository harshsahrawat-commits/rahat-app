/**
 * A signer's stamp and the signatures page, measured in PDF points: kept
 * apart from pdf.ts, which loads the PDF library, so the printed page and the
 * Word download (lib/documents/print/page.ts, word.ts) size a document's
 * signature place to a stamp without loading it. The editor's page draws the
 * place to the same measurements (components/documents/editor/editor.css;
 * lib/documents/print/page.test.ts holds them together).
 */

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
  /** How far down a stamp its rule sits, where an empty place's dotted line goes too (pages.ts; a document's signature place). */
  stampRule: 31,
  slots: 10,
} as const;
