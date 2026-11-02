/**
 * A Rahat document's blocks as HTML, for printing (the documents' core, pull
 * request 5). The PDF printer (lib/documents/print/pdf.ts) puts this inside
 * an A4 page styled as the editor's page is, so the PDF shows what the
 * person saw.
 *
 * It renders with the editor's own schema (schema.ts) through Tiptap's static
 * renderer, which needs no browser, so every block prints as the editor
 * draws it, with four exceptions for paper: a page break is an empty mark
 * where the next page starts, not the "Page break" label; a field chip prints
 * its label in square brackets, as the plain-text download writes it; the
 * letterhead prints the school's (School set-up › Documents, pull request 7;
 * lib/documents/look.ts), or nothing when none is given; and the issue
 * footer's place prints nothing until issuing (pull request 10) fills it.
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

/** The document's blocks as HTML for an A4 page; empty when the body is not a Rahat document. */
export function documentHtml(body: unknown, o: { letterhead?: LetterheadView | null } = {}): string {
  const checked = checkDocumentBody(body);
  if (!checked.ok) return "";
  return renderToHTMLString({
    extensions: documentExtensions(),
    content: checked.body,
    options: {
      nodeMapping: {
        pageBreak: () => '<div class="rahat-page-break"></div>',
        letterhead: () => (o.letterhead ? letterheadHtml(o.letterhead) : ""),
        issueFooter: () => "",
        field: ({ node }) => `<span class="rahat-field">[${escape(String(node.attrs.label || node.attrs.key))}]</span>`,
      },
    },
  });
}
