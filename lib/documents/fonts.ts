/**
 * The fonts a school's documents use (docs/documents-plan.md, decision 12):
 * the free metric twins of the fonts Indian schools type in, chosen once by
 * the admin in School set-up › Documents (document_settings.font), Tinos by
 * default. On screen the real font is used where the person's computer has
 * it (a school's Windows PC draws Times New Roman with its own licensed
 * copy), the twin elsewhere; because the widths match, every line breaks in
 * the same place. Hindi inside a document uses Noto Sans Devanagari.
 *
 * The twins are Rahat's own fixed-weight cuts in fonts/documents/, made by
 * scripts/fonts/build-document-fonts.py and named "Rahat Doc …" inside, so a
 * browser draws exactly the file Rahat serves. The editor's page loads them
 * (components/documents/editor/editor.css) and the PDF printer embeds them
 * (lib/documents/print/print-fonts.ts), never the real fonts, which
 * Microsoft's licence keeps off a server. Word downloads name the real font
 * (looksLike), so they open in it on a school's PC.
 */

export const DOCUMENT_FONTS = {
  tinos: { name: "Tinos", looksLike: "Times New Roman", local: '"Times New Roman"', face: "Rahat Doc Tinos", file: "tinos", generic: "serif" },
  carlito: { name: "Carlito", looksLike: "Calibri", local: "Calibri", face: "Rahat Doc Sans C", file: "carlito", generic: "sans-serif" },
  arimo: { name: "Arimo", looksLike: "Arial", local: "Arial", face: "Rahat Doc Arimo", file: "arimo", generic: "sans-serif" },
  caladea: { name: "Caladea", looksLike: "Cambria", local: "Cambria", face: "Rahat Doc Caladea", file: "caladea", generic: "serif" },
} as const;

export type DocumentFont = keyof typeof DOCUMENT_FONTS;

export const DEFAULT_DOCUMENT_FONT: DocumentFont = "tinos";

/** Rahat's cut of Noto Sans Devanagari, for Hindi inside a document. */
export const DEVANAGARI_FACE = "Rahat Doc Devanagari";

/** The font Word is told to use for Hindi: the one every Windows PC carries. */
export const WORD_DEVANAGARI = "Mangal";

export function isDocumentFont(value: unknown): value is DocumentFont {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(DOCUMENT_FONTS, value);
}

/**
 * The twins a printed page in this font needs, in order: the font's own,
 * then Tinos where the font lacks the rupee sign (Caladea has none), then
 * the Devanagari cut.
 */
export function printFaces(font: DocumentFont): string[] {
  const f = DOCUMENT_FONTS[font];
  return font === "caladea" ? [f.face, DOCUMENT_FONTS.tinos.face, DEVANAGARI_FACE] : [f.face, DEVANAGARI_FACE];
}

const quote = (face: string) => `"${face}"`;

/**
 * The CSS font-family of a document page on screen: the real font where the
 * computer has it, Rahat's twin otherwise, and for Hindi the phone's own Noto
 * Sans Devanagari, then Rahat's copy of it, then Windows' Devanagari fonts.
 */
export function fontStack(font: DocumentFont): string {
  const f = DOCUMENT_FONTS[font];
  const twins = printFaces(font).filter((face) => face !== DEVANAGARI_FACE).map(quote);
  return [f.local, ...twins, '"Noto Sans Devanagari"', quote(DEVANAGARI_FACE), '"Nirmala UI"', "Mangal", f.generic].join(", ");
}

/** The CSS font-family of a printed page: Rahat's twins only, so every PDF embeds the same files. */
export function printStack(font: DocumentFont): string {
  return [...printFaces(font).map(quote), DOCUMENT_FONTS[font].generic].join(", ");
}
