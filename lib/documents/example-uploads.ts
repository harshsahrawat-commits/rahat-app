/**
 * The file a school would upload, made from a made-up page, for the by-hand
 * paid checks only: `npm run cards:read` (example-reader.live.test.ts) and
 * `npm run documents:read` (document-reader.live.test.ts). Nothing in the app
 * imports this file.
 *
 * A PDF is printed in the Chrome Rahat prints with; a photo is the first
 * page drawn and made to look like a phone's photo of the printed page
 * (example-pictures.ts); a Word file is the page's words and tables saved as
 * a .docx by Rahat's own Word download. Each comes back with what Rahat sends
 * the model for it, made the way the upload's server action makes it
 * (app/actions/setup-examples.ts, inputFor): a Word file is read back with
 * Rahat's own Word reader and sent as its words and tables, so the check
 * reads exactly what a school's Word file would reach the model as.
 */

import sharp from "sharp";
import { bodyFromHtml } from "./editor/import-html";
import { documentHtml } from "./editor/print-html";
import { documentText } from "./editor/schema";
import { asPhoto, firstPagePicture } from "./example-pictures";
import type { ExampleInput } from "./example-reader";
import { documentWord } from "./print/word";
import { printPdf } from "./print/pdf";
import { readWord } from "./reading/word";

export type ExampleUpload = { file: string; bytes: Buffer; input: ExampleInput };

/** The page as the file a school would upload, named after `slug`, and what Rahat sends for it. */
export async function exampleUpload(slug: string, html: string, as: "pdf" | "photo" | "word"): Promise<ExampleUpload> {
  if (as === "pdf") {
    const bytes = Buffer.from(await printPdf(html));
    return { file: `${slug}.pdf`, bytes, input: { kind: "pdf", data: bytes } };
  }
  if (as === "photo") {
    const bytes = await asPhoto(await firstPagePicture(html));
    // A photo of a white page is mostly light; anything else means the picture went wrong, before any paid call.
    const light = (await sharp(bytes).stats()).channels.slice(0, 3).map((c) => c.mean);
    if (Math.min(...light) <= 180) throw new Error(`${slug}-photo.jpg should be mostly white paper`);
    return { file: `${slug}-photo.jpg`, bytes, input: { kind: "image", data: bytes } };
  }
  const made = bodyFromHtml(html);
  if (!made.ok) throw new Error(`${slug}: its words could not be made into a Word file (${made.problem})`);
  const bytes = await documentWord({ title: slug, body: made.body, font: "tinos" });
  const word = await readWord(new Uint8Array(bytes));
  if (!word.ok) throw new Error(`${slug}.docx could not be read back (${word.problem})`);
  // As inputFor sends it: the words and tables only, a picture as a word.
  const sent = documentHtml(word.body).replace(/<img\b[^>]*>/g, "[picture]");
  if (!sent.trim() || !documentText(word.body).trim()) throw new Error(`${slug}.docx read back empty`);
  return { file: `${slug}.docx`, bytes, input: { kind: "html", html: sent } };
}
