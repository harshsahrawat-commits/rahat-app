/**
 * An uploaded Word file (.docx) read into Rahat's own blocks (the documents'
 * core, pull request 6; docs/documents-plan.md, decision 2 and "Reading
 * files"): what the Workspace shows when the file is opened, and what "Make
 * a Rahat document" saves, with the original kept beside it.
 *
 * Mammoth reads the file into plain HTML: headings by Word's heading styles
 * (a fourth to sixth level becomes the third, the deepest Rahat has), bold,
 * italic and underline, bulleted and numbered lists with their nesting,
 * tables with merged cells, pictures, page breaks. The editor's own schema
 * then keeps only Rahat's blocks (lib/documents/editor/import-html.ts): a
 * link keeps its words and loses its address, a colour or a font is left
 * behind. Each picture is made small enough to keep inside the document, as
 * the editor does with a picture put in by hand (at most 1,400 pixels wide,
 * 600 KB); one that cannot be (a Windows drawing, or still too large) is left
 * out and counted, so the page can say so.
 *
 * Mammoth never opens files outside the document (its externalFileAccess
 * stays off), and the file is unpacked within limits first
 * (lib/documents/reading/zip.ts). Server only.
 */

import mammoth from "mammoth";
import sharp from "sharp";
import { PICTURE_MAX_CHARS, PICTURE_MAX_WIDTH } from "@/components/documents/editor/picture";
import { bodyFromHtml } from "@/lib/documents/editor/import-html";
import { BODY_MAX_BYTES } from "@/lib/documents/rules";
import type { PreviewProblem } from "./kinds";
import { zipWithinLimits } from "./zip";

export type WordReading = { ok: true; body: Record<string, unknown>; picturesLeftOut: number } | { ok: false; problem: PreviewProblem };

// Word's own style names, matched as Word writes them; the rest of Word's
// headings (1 to 3), lists and tables follow Mammoth's own style map.
const STYLE_MAP = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='heading 4'] => h3:fresh",
  "p[style-name='heading 5'] => h3:fresh",
  "p[style-name='heading 6'] => h3:fresh",
  // Mammoth leaves underline out unless asked.
  "u => u",
  // A page break, marked so it can become Rahat's own below.
  "br[type='page'] => hr.rahat-page-break",
];

/** The picture made small enough to keep inside a document, as a data address, or null. */
async function keepablePicture(bytes: Buffer): Promise<string | null> {
  for (const [width, quality] of [
    [PICTURE_MAX_WIDTH, 85],
    [900, 70],
  ] as const) {
    const image = sharp(bytes, { limitInputPixels: 60_000_000 }).rotate().resize({ width, withoutEnlargement: true });
    const { hasAlpha } = await image.metadata();
    // A see-through picture (a logo, a stamp) stays a PNG when that is small enough; anything else is a JPEG on white.
    if (hasAlpha) {
      const png = `data:image/png;base64,${(await image.clone().png().toBuffer()).toString("base64")}`;
      if (png.length <= PICTURE_MAX_CHARS / 2) return png;
    }
    const jpeg = `data:image/jpeg;base64,${(await image.flatten({ background: "#ffffff" }).jpeg({ quality }).toBuffer()).toString("base64")}`;
    if (jpeg.length <= PICTURE_MAX_CHARS) return jpeg;
  }
  return null;
}

/**
 * Mammoth's HTML, made ready for the schema: a picture alone in its paragraph
 * becomes a block of its own (Rahat's pictures are blocks), and a page break
 * becomes Rahat's.
 */
function forTheSchema(html: string): string {
  return html
    .replace(/<p>((?:<img [^>]*\/>)+)<\/p>/g, "$1")
    .replace(/<p><hr class="rahat-page-break" \/><\/p>/g, "<div data-page-break></div>")
    .replace(/<hr class="rahat-page-break" \/>/g, "<div data-page-break></div>");
}

const sizeOf = (body: unknown) => Buffer.byteLength(JSON.stringify(body), "utf8");

export async function readWord(file: Uint8Array): Promise<WordReading> {
  const zip = zipWithinLimits(file);
  if (!zip) return { ok: false, problem: "unreadable" };

  let pictures = 0;
  let kept = 0;
  let html: string;
  try {
    const result = await mammoth.convertToHtml(
      { buffer: Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength) },
      {
        styleMap: STYLE_MAP,
        externalFileAccess: false,
        includeEmbeddedStyleMap: false,
        convertImage: mammoth.images.imgElement(async (image) => {
          pictures += 1;
          const src = await keepablePicture(await image.readAsBuffer()).catch(() => null);
          if (src) kept += 1;
          // An empty address is left out by the schema, which keeps only pictures held inside the document.
          return { src: src ?? "" };
        }),
      },
    );
    html = forTheSchema(result.value);
  } catch {
    return { ok: false, problem: "unreadable" };
  }

  const read = bodyFromHtml(html);
  if (!read.ok) return { ok: false, problem: "unreadable" };
  if (sizeOf(read.body) <= BODY_MAX_BYTES) return { ok: true, body: read.body, picturesLeftOut: pictures - kept };

  // Too large with its pictures: the words, without them.
  const words = bodyFromHtml(html.replace(/<img [^>]*\/>/g, ""));
  if (!words.ok || sizeOf(words.body) > BODY_MAX_BYTES) return { ok: false, problem: "too_large" };
  return { ok: true, body: words.body, picturesLeftOut: pictures };
}
