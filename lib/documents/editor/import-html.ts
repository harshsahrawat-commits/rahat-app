/**
 * HTML made into a Rahat document, on the server (the documents' core, pull
 * request 6): how an uploaded Word file becomes a Rahat document
 * (lib/documents/reading/word.ts). The HTML is read by the editor's own
 * schema, the same rules a paste goes through in the editor, so only Rahat's
 * blocks, marks and attributes come out; anything else (links, colours,
 * fonts, comments) is left behind with its words kept, and a picture that is
 * not kept inside the document is left out rather than fetched.
 *
 * Tiptap's server reader parses the HTML in happy-dom with scripts, style
 * sheets and frames switched off, so nothing in the HTML runs or loads.
 * Server only: it is never imported by a page in the browser
 * (lib/documents/saving.test.ts).
 */

import { generateJSON } from "@tiptap/html/server";
import { checkDocumentBody, documentExtensions, type BodyProblem } from "./schema";

export function bodyFromHtml(html: string): { ok: true; body: Record<string, unknown> } | { ok: false; problem: BodyProblem } {
  let json: Record<string, unknown>;
  try {
    json = generateJSON(html, documentExtensions());
  } catch {
    return { ok: false, problem: "shape" };
  }
  return checkDocumentBody(json);
}
