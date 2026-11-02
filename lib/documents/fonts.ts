/**
 * The fonts a school's documents use (docs/documents-plan.md, decision 12):
 * the free metric twins of the fonts Indian schools type in, chosen once by
 * the admin in School set-up › Documents (document_settings.font), Tinos by
 * default. On screen the real font is used where the person's computer has
 * it (a school's Windows PC draws Times New Roman with its own licensed
 * copy), the twin elsewhere; because the widths match, every line breaks in
 * the same place. Hindi inside a document falls back to Noto Sans
 * Devanagari, then the Devanagari fonts Windows carries. Rahat's PDFs embed
 * the twin (the documents' core, pull request 5).
 */

export const DOCUMENT_FONTS = {
  tinos: { name: "Tinos", looksLike: "Times New Roman", family: '"Times New Roman", Tinos, "Liberation Serif"', generic: "serif" },
  carlito: { name: "Carlito", looksLike: "Calibri", family: "Calibri, Carlito", generic: "sans-serif" },
  arimo: { name: "Arimo", looksLike: "Arial", family: 'Arial, Arimo, "Liberation Sans"', generic: "sans-serif" },
  caladea: { name: "Caladea", looksLike: "Cambria", family: "Cambria, Caladea, Tinos", generic: "serif" },
} as const;

export type DocumentFont = keyof typeof DOCUMENT_FONTS;

export const DEFAULT_DOCUMENT_FONT: DocumentFont = "tinos";

const DEVANAGARI = '"Noto Sans Devanagari", "Nirmala UI", Mangal';

export function isDocumentFont(value: unknown): value is DocumentFont {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(DOCUMENT_FONTS, value);
}

/** The CSS font-family of a document page in this font. */
export function fontStack(font: DocumentFont): string {
  const f = DOCUMENT_FONTS[font];
  return `${f.family}, ${DEVANAGARI}, ${f.generic}`;
}
