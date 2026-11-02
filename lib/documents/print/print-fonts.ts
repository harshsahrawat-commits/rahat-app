/**
 * The @font-face rules a printed page carries (the documents' core, pull
 * request 5): Rahat's fixed-weight cuts of the school's document font and of
 * Noto Sans Devanagari, read from fonts/documents/ and put inside the page as
 * data addresses, so the printer asks nothing of the network and every PDF
 * embeds the same files as proper TrueType subsets, never drawn shapes
 * (#334; scripts/fonts/build-document-fonts.py says why).
 *
 * The files reach the Vercel Function through next.config.ts's
 * outputFileTracingIncludes, which names this folder for the download route.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { DEVANAGARI_FACE, DOCUMENT_FONTS, printFaces, type DocumentFont } from "../fonts";

export const FONT_DIR = path.join(process.cwd(), "fonts", "documents");

type Cut = { file: string; weight: 400 | 700; italic: boolean };

const LATIN_CUTS = (stem: string): Cut[] => [
  { file: `${stem}-400.woff2`, weight: 400, italic: false },
  { file: `${stem}-400-italic.woff2`, weight: 400, italic: true },
  { file: `${stem}-700.woff2`, weight: 700, italic: false },
  { file: `${stem}-700-italic.woff2`, weight: 700, italic: true },
];

/** Every face's cuts: the four document fonts' four styles, and Devanagari's two weights. */
export const FACE_CUTS: Record<string, Cut[]> = {
  ...Object.fromEntries(Object.values(DOCUMENT_FONTS).map((f) => [f.face, LATIN_CUTS(f.file)])),
  [DEVANAGARI_FACE]: [
    { file: "devanagari-400.woff2", weight: 400, italic: false },
    { file: "devanagari-700.woff2", weight: 700, italic: false },
  ],
};

const cache = new Map<string, Promise<string>>();

function dataAddress(file: string): Promise<string> {
  let hit = cache.get(file);
  if (!hit) {
    hit = readFile(path.join(FONT_DIR, file)).then((bytes) => `data:font/woff2;base64,${bytes.toString("base64")}`);
    // A failed read is not kept, so the next print tries again.
    hit.catch(() => cache.delete(file));
    cache.set(file, hit);
  }
  return hit;
}

/** The @font-face rules for a page printed in this font. */
export async function printFontFaces(font: DocumentFont): Promise<string> {
  const rules: string[] = [];
  for (const face of printFaces(font)) {
    for (const cut of FACE_CUTS[face] ?? []) {
      const src = await dataAddress(cut.file);
      rules.push(
        `@font-face{font-family:"${face}";src:url(${src}) format("woff2");font-weight:${cut.weight};font-style:${cut.italic ? "italic" : "normal"};}`,
      );
    }
  }
  return rules.join("\n");
}
