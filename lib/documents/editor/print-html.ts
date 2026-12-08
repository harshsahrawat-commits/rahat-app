/**
 * A Rahat document's blocks as HTML, for printing (the documents' core, pull
 * request 5). The PDF printer (lib/documents/print/pdf.ts) puts this inside
 * an A4 page styled as the editor's page is, so the PDF shows what the
 * person saw.
 *
 * It renders with the editor's own schema (schema.ts) through Tiptap's static
 * renderer, which needs no browser, so every block prints as the editor
 * draws it, with five exceptions for paper: a page break is an empty mark
 * where the next page starts, not the "Page break" label; a field chip prints
 * its label in square brackets, as the document's plain words (schema.ts) write it; the
 * letterhead prints the school's (School set-up › Documents, pull request 7;
 * lib/documents/look.ts), or nothing when none is given; the issue
 * footer's place prints nothing until issuing (pull request 10) fills it;
 * and a signature place prints as an empty place with its dotted line, not
 * the words "Signature place".
 *
 * The body is checked against the schema first, so only what the editor
 * itself could have saved is printed; a body that fails the check prints as
 * an empty page rather than as anything the schema does not know. Text is
 * escaped by the renderer; a picture is always a data address of a PNG,
 * JPEG or WebP (PICTURE_PREFIX), so the page asks nothing of the network.
 */

import { renderToHTMLString } from "@tiptap/static-renderer/pm/html-string";
import { letterheadHtml, type LetterheadView } from "../look";
import { checkDocumentBody, documentExtensions } from "./schema";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** The alignments a signature place may take on paper; the schema has already refused any other. */
const PLACE_ALIGN = new Set(["center", "right"]);

/**
 * Where a signature place points when the document is printed for signing,
 * followed by its number: Chromium writes the link into the PDF with the
 * place's rectangle, and lib/documents/signing/places.ts reads it and takes
 * the link out again. A reserved name (RFC 2606) that reaches nowhere.
 */
export const SIGNATURE_PLACE_LINK = "https://signature-place.rahat.invalid/";

/**
 * A signature place on paper: an empty place the size of a stamp, aligned as
 * the text around it may be. Printed for signing, the place is the n-th
 * place's link, so its rectangle can be found on the PDF.
 */
function signaturePlaceHtml(align: unknown, link: number | null): string {
  const style = typeof align === "string" && PLACE_ALIGN.has(align) ? ` style="text-align: ${align}"` : "";
  const box = link === null ? '<span class="rahat-signature-box"></span>' : `<a class="rahat-signature-box" href="${SIGNATURE_PLACE_LINK}${link}"></a>`;
  return `<div class="rahat-signature-place"${style}>${box}</div>`;
}

/**
 * The document's blocks as HTML for an A4 page; empty when the body is not a
 * Rahat document. `signing` prints each signature place as its numbered link,
 * for a document sent for signing.
 */
export function documentHtml(body: unknown, o: { letterhead?: LetterheadView | null; signing?: boolean } = {}): string {
  const checked = checkDocumentBody(body);
  if (!checked.ok) return "";
  // The static renderer draws the blocks in the document's order, so the places count from the top.
  let places = 0;
  return renderToHTMLString({
    extensions: documentExtensions(),
    content: checked.body,
    options: {
      nodeMapping: {
        pageBreak: () => '<div class="rahat-page-break"></div>',
        letterhead: () => (o.letterhead ? letterheadHtml(o.letterhead) : ""),
        issueFooter: () => "",
        field: ({ node }) => `<span class="rahat-field">[${escape(String(node.attrs.label || node.attrs.key))}]</span>`,
        signaturePlace: ({ node }) => signaturePlaceHtml(node.attrs.textAlign, o.signing ? ++places : null),
      },
    },
  });
}
