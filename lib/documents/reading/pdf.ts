/**
 * An uploaded PDF read into Rahat's own blocks (audit F-271, Harsh on 5 Dec
 * 2026: "Offer an internal tool which allows people to edit pdfs as well"):
 * what "Make document" saves for a PDF, with the PDF kept beside it unchanged.
 *
 * It runs in the browser of the person who pressed the button, with the PDF.js
 * that already shows them the file, so the PDF goes to no outside service and
 * no model, and a long file costs Rahat's server nothing. The answer is only
 * a proposal: makeDocumentFromPdf (app/actions/documents.ts) checks it against
 * the document's own rules, as it checks every page the editor saves.
 *
 * A page that cannot be read as words (a scan, or Hindi whose letters read out
 * scrambled) comes across as a picture and is named in the answer. A PDF with
 * no page of words at all makes no document.
 */

import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { PICTURE_MAX_CHARS, PICTURE_MAX_WIDTH } from "@/components/documents/editor/picture";
import { checkDocumentBody } from "@/lib/documents/editor/schema";
import { BODY_MAX_BYTES, storedBytes } from "@/lib/documents/rules";
import { PDF_PAGES_SHOWN } from "./kinds";
import { layoutOf, type Block, type PdfPage, type PictureToCut } from "./pdf-layout";
import { piecesOf, type MakeCanvas, type PdfSteps } from "./pdf-pages";

/** The longest PDF read into one document: as many pages as Rahat shows of one. */
export const PDF_PAGES_READ = PDF_PAGES_SHOWN;
/** The pictures of one document together, so its words always have room beside them (a document holds 2 MB). */
const PICTURES_MAX_CHARS = 1_500_000;

export type PdfReport = {
  /** Pages with no words in them, kept as pictures. */
  scans: number[];
  /** Pages whose letters don't read out right, kept as pictures. */
  scrambled: number[];
  /** Pages whose words a scanner read, which may have mistakes. */
  scannerWords: number[];
  /** Pages with a few words typed over a picture of the whole page, kept both as words and as a picture. */
  overPicture: number[];
  /** Pages like those whose picture could not be drawn or had no room: only their few words came. */
  overPictureLost: number[];
  /** Pages where some words are not as they are printed: struck out, slanted, or a sign with no name. */
  partly: number[];
  /** Pages that should have come as a picture, which could not be drawn or had no room. */
  pagesLeftOut: number[];
  picturesLeftOut: number;
};
export type PdfProblem = "locked" | "unreadable" | "too_long" | "scan" | "scrambled" | "empty" | "too_large" | "unreachable" | "stopped";
export type PdfReading = { ok: true; body: { type: "doc"; content: Block[] }; report: PdfReport } | { ok: false; problem: PdfProblem };

export type PdfTools = {
  OPS: PdfSteps;
  /** A canvas of this size, to draw a page on. */
  canvas: MakeCanvas;
  /** Called as each page is read, for the page to show. */
  onPage?: (page: number, pages: number) => void;
  signal?: AbortSignal;
};

const stopped: PdfReading = { ok: false, problem: "stopped" };

/** Waits for a piece of work, or for Stop: PDF.js never answers for a page it was still reading when its file is put away. */
type OrStop = <T>(work: Promise<T>) => Promise<T>;
function orStop(signal: AbortSignal | undefined): OrStop {
  if (!signal) return (work) => work;
  const stop = new Promise<never>((_, refuse) => signal.addEventListener("abort", () => refuse(new Error("stopped")), { once: true }));
  // Stopped with nothing being waited for: the next step sees it by itself.
  stop.catch(() => {});
  return (work) => Promise.race([work, stop]);
}

/** Nothing drawn: the picture could not be decoded, and an empty page must not pass for it. */
function empty(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < data.length; i += 4) if (data[i]! < 250 || data[i + 1]! < 250 || data[i + 2]! < 250) return false;
  return true;
}

/** The part of a drawn page a picture stands on, small enough to keep inside a document, or null. */
function cut(from: HTMLCanvasElement, scale: number, p: PictureToCut, room: number, tools: PdfTools): string | null {
  const [x, y] = [Math.round(p.spot.x * scale), Math.round(p.spot.y * scale)];
  const [w, h] = [Math.max(1, Math.round(p.spot.w * scale)), Math.max(1, Math.round(p.spot.h * scale))];
  for (const [width, quality] of [
    [PICTURE_MAX_WIDTH, 0.82],
    [900, 0.7],
  ] as const) {
    const to = Math.min(1, width / w);
    const small = tools.canvas(Math.max(1, Math.round(w * to)), Math.max(1, Math.round(h * to)));
    const ctx = small.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, small.width, small.height);
    ctx.drawImage(from, x, y, w, h, 0, 0, small.width, small.height);
    if (empty(ctx, small.width, small.height)) return null;
    // A small logo stays sharp as a PNG; anything larger is a JPEG.
    const png = small.width * small.height <= 160_000 ? small.toDataURL("image/png") : "";
    if (png && png.length <= Math.min(room, 80_000)) return png;
    const jpeg = small.toDataURL("image/jpeg", quality);
    if (jpeg.length <= Math.min(room, PICTURE_MAX_CHARS)) return jpeg;
  }
  return null;
}

/** Fills each picture's block with its picture, and answers those that could not be kept. */
async function fillPictures(doc: PDFDocumentProxy, pictures: PictureToCut[], tools: PdfTools, wait: OrStop): Promise<PictureToCut[]> {
  const lost: PictureToCut[] = [];
  let room = PICTURES_MAX_CHARS;
  for (const number of new Set(pictures.map((p) => p.page))) {
    if (tools.signal?.aborted) return lost;
    const own = pictures.filter((p) => p.page === number);
    try {
      const page = await wait(doc.getPage(number));
      const natural = page.getViewport({ scale: 1 });
      const scale = Math.min(2, 2400 / Math.max(natural.width, natural.height));
      const viewport = page.getViewport({ scale });
      const canvas = tools.canvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await wait(page.render({ canvas, viewport, background: "#ffffff" }).promise);
      for (const p of own) {
        const src = cut(canvas, scale, p, room, tools);
        if (!src) {
          lost.push(p);
          continue;
        }
        room -= src.length;
        p.block.attrs = { ...p.block.attrs, src };
      }
      page.cleanup();
    } catch {
      lost.push(...own.filter((p) => !p.block.attrs?.src));
    }
  }
  return lost;
}

/** The blocks without the pictures that hold none; a table's cell or list item always keeps a paragraph. */
function withoutEmptyPictures(blocks: Block[]): Block[] {
  return blocks.flatMap((b): Block[] => {
    if (b.type === "image") return b.attrs?.src ? [b] : [];
    if (!b.content || b.type === "paragraph" || b.type === "heading") return [b];
    const content = withoutEmptyPictures(b.content);
    return [{ ...b, content: content.length === 0 && b.type === "tableCell" ? [{ type: "paragraph" }] : content }];
  });
}

/** How large the document is as Rahat stores it: with every attribute its rules fill in, which short paragraphs gain most from. */
function sizeOf(body: unknown): number {
  const stored = checkDocumentBody(body);
  return storedBytes(stored.ok ? stored.body : body);
}

export async function readPdf(task: PDFDocumentLoadingTask, tools: PdfTools): Promise<PdfReading> {
  // Stopping ends the reading at once, whichever page it is on.
  const stop = () => void task.destroy();
  tools.signal?.addEventListener("abort", stop, { once: true });
  const wait = orStop(tools.signal);
  try {
    if (tools.signal?.aborted) return stopped;
    const doc = await wait(task.promise).catch((e: { name?: string }) => {
      // The file did not arrive: it is not damaged, and pressing again may do.
      if (e?.name === "ResponseException" || e?.name === "UnknownErrorException") return null;
      throw e;
    });
    if (!doc) return tools.signal?.aborted ? stopped : { ok: false, problem: "unreachable" };
    if (doc.numPages > PDF_PAGES_READ) return { ok: false, problem: "too_long" };
    const pages: PdfPage[] = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      tools.onPage?.(n, doc.numPages);
      const page = await wait(doc.getPage(n));
      pages.push(await wait(piecesOf(page, tools.OPS, tools.canvas)));
      page.cleanup();
      if (tools.signal?.aborted) return stopped;
    }

    const read = layoutOf(pages);
    const asPictures = read.scans.length + read.scrambled.length;
    if (read.blocks.every((b) => b.type === "image" || (b.type === "paragraph" && !b.content?.length)) && read.scannerWords.length === 0) {
      if (asPictures === 0) return { ok: false, problem: "empty" };
      return { ok: false, problem: read.scrambled.length > read.scans.length ? "scrambled" : "scan" };
    }

    const lost = await fillPictures(doc, read.pictures, tools, wait);
    if (tools.signal?.aborted) return stopped;
    let body = { type: "doc" as const, content: withoutEmptyPictures(read.blocks) };
    // The words come before the pictures: what does not fit is left in the PDF, from the end, and named.
    for (let over = sizeOf(body) - BODY_MAX_BYTES; over > 0; over = sizeOf(body) - BODY_MAX_BYTES) {
      const kept = read.pictures.filter((p) => p.block.attrs?.src);
      if (kept.length === 0) break;
      while (over > 0 && kept.length > 0) {
        const p = kept.pop()!;
        over -= String(p.block.attrs!.src).length;
        p.block.attrs = { ...p.block.attrs, src: undefined };
        lost.push(p);
      }
      body = { type: "doc", content: withoutEmptyPictures(read.blocks) };
    }
    // A page whose few words came across is not lost, but its picture may hold the rest of it, so it is named by itself.
    const wholeLost = lost.filter((p) => p.whole).map((p) => p.page).sort((a, b) => a - b);
    const report: PdfReport = {
      scans: read.scans,
      scrambled: read.scrambled,
      scannerWords: read.scannerWords,
      overPicture: read.overPicture.filter((n) => !wholeLost.includes(n)),
      overPictureLost: read.overPicture.filter((n) => wholeLost.includes(n)),
      partly: read.partly,
      pagesLeftOut: wholeLost.filter((n) => !read.overPicture.includes(n)),
      picturesLeftOut: read.picturesLeftOut + lost.filter((p) => !p.whole).length,
    };
    return sizeOf(body) <= BODY_MAX_BYTES ? { ok: true, body, report } : { ok: false, problem: "too_large" };
  } catch (e) {
    if (tools.signal?.aborted) return stopped;
    return { ok: false, problem: (e as { name?: string } | null)?.name === "PasswordException" ? "locked" : "unreadable" };
  } finally {
    tools.signal?.removeEventListener("abort", stop);
    void task.destroy();
  }
}
