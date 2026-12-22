/**
 * One page of a PDF as its pieces: each run of words, line and picture at its
 * place, read with PDF.js (the version the Workspace's viewer already uses).
 * lib/documents/reading/pdf-layout.ts makes paragraphs and tables of them.
 *
 * Only what is printed is taken: the words, what was typed into the boxes of
 * a form, straight lines, and where pictures stand. A link's address, a
 * script, a hidden attachment or a font never leaves the file, because
 * nothing here asks for one (audit F-271).
 *
 * PDF.js is handed in rather than imported, so the page loads it only when a
 * PDF is read, and the tests use its Node build.
 */

import type { PDFPageProxy } from "pdfjs-dist";
import type { PdfPage, Rule, Spot, TextPiece } from "./pdf-layout";

/** PDF.js's names for a page's drawing steps (its OPS). */
export type PdfSteps = Record<string, number>;
/** A canvas of this size. */
export type MakeCanvas = (width: number, height: number) => HTMLCanvasElement;

type Matrix = [number, number, number, number, number, number];

const times = (m: Matrix, n: ArrayLike<number>): Matrix => [
  m[0] * n[0]! + m[2] * n[1]!,
  m[1] * n[0]! + m[3] * n[1]!,
  m[0] * n[2]! + m[2] * n[3]!,
  m[1] * n[2]! + m[3] * n[3]!,
  m[0] * n[4]! + m[2] * n[5]! + m[4],
  m[1] * n[4]! + m[3] * n[5]! + m[5],
];
const at = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** The old Hindi fonts whose letters are stored as Latin ones, so "विद्यालय" reads out as "fo|ky;". */
const OLD_HINDI_FONT = /kruti\s*-?dev|devlys|chanakya|shusha|walkman|shivaji|dv-?tt|aps-?dv|krutipad|agra\b/i;

/** A line no thicker than this is a border or an underline; anything thicker is a shape. */
const LINE_THICKNESS = 2.5;

/** The corners of each piece of a path PDF.js built: its codes are 0 move, 1 line, 2 curve, 3 short curve, 4 close. */
function outlines(path: ArrayLike<number>): { points: [number, number][]; curved: boolean; closed: boolean }[] {
  const made: { points: [number, number][]; curved: boolean; closed: boolean }[] = [];
  for (let i = 0; i < path.length; ) {
    const code = path[i]!;
    const now = made[made.length - 1];
    if (code === 0) made.push({ points: [[path[i + 1]!, path[i + 2]!]], curved: false, closed: false });
    else if (code === 1) now?.points.push([path[i + 1]!, path[i + 2]!]);
    else if (code === 2 || code === 3) {
      // A curve's guiding points too: only how far it reaches is used.
      for (let k = i + 1; k < i + (code === 2 ? 7 : 5); k += 2) now?.points.push([path[k]!, path[k + 1]!]);
      if (now) now.curved = true;
    } else if (now) now.closed = true;
    i += code === 2 ? 7 : code === 3 ? 5 : code === 4 ? 1 : 3;
  }
  return made;
}

type Drawn = { rules: Rule[]; pictures: Spot[]; dots: Spot[]; shapes: number; hiddenWords: "all" | "some" | "none"; fonts: Set<string> };

type MaskLook = "thin" | "solid" | "masked";

/** The picture drawn next, when it has a mask of its own: PDF.js puts any other mask aside right before it. */
function maskedPicture(steps: { fnArray: number[]; argsArray: unknown[] }, OPS: PdfSteps, i: number): string | null {
  const set = steps.argsArray[i] as [[string, unknown][]] | undefined;
  if (steps.fnArray[i] !== OPS.setGState || set?.[0].length !== 1 || set[0][0]![0] !== "SMask" || set[0][0]![1]) return null;
  const at = steps.fnArray[i + 1] === OPS.beginMarkedContentProps ? i + 2 : i + 1;
  return steps.fnArray[at] === OPS.paintImageXObject ? ((steps.argsArray[at] as unknown[])[0] as string) : null;
}

/**
 * How a masked picture looks on the page: "solid" when its mask hides nothing,
 * as some scanners add; "thin" when all of it is faint, as a watermark is;
 * "masked" when parts of it are as strong as print, so it may hold the page's
 * own words (a scan with see-through edges, or its ink alone). Null when it
 * cannot be told.
 */
async function throughMask(page: PDFPageProxy, id: string, canvas: MakeCanvas): Promise<MaskLook | null> {
  const objs = id.startsWith("g_") ? page.commonObjs : page.objs;
  const image = await new Promise<{ bitmap?: ImageBitmap; data?: ArrayLike<number>; width: number; height: number } | null>((done) => {
    const late = setTimeout(done, 3000, null);
    objs.get(id, (got: never) => {
      clearTimeout(late);
      done(got);
    });
  });
  let data = image?.data;
  if (image?.bitmap) {
    const small = canvas(256, 256).getContext("2d");
    // Dots of the picture as they are, never blended: fine ink on a see-through paper would blend into nothing.
    if (small) small.imageSmoothingEnabled = false;
    small?.drawImage(image.bitmap, 0, 0, 256, 256);
    data = small?.getImageData(0, 0, 256, 256).data;
  } else if (image && data?.length !== image.width * image.height * 4) return null;
  if (!data) return null;
  let hides = 0;
  let strong = 0;
  for (let k = 3; k < data.length; k += 4) {
    if (data[k]! > 200) hides += 1;
    if (data[k]! > 128) strong += 1;
  }
  const dots = data.length / 4;
  return hides >= dots * 0.9 ? "solid" : strong > dots * 0.002 ? "masked" : "thin";
}

/** The lines and pictures of a page, from the steps PDF.js would draw it with. */
function drawnOn(steps: { fnArray: number[]; argsArray: unknown[] }, OPS: PdfSteps, start: Matrix, width: number, height: number, masks: Map<string, MaskLook>): Drawn {
  const rules: Rule[] = [];
  const pictures: Spot[] = [];
  const dots: Spot[] = [];
  let shapes = 0;
  let matrix = start;
  let mode = 0;
  // Whether what is drawn now lets the page show through it, as a watermark does.
  let look: { thin: boolean; blended: boolean; masked: Spot["faint"] } = { thin: false, blended: false, masked: undefined };
  const kept: { matrix: Matrix; mode: number; look: typeof look }[] = [];
  let inNote = false;
  let words = 0;
  let hidden = 0;
  const fonts = new Set<string>();

  const picture = (m: Matrix, stencil = false) => {
    const faint: Spot["faint"] = look.thin || look.blended ? "thin" : look.masked;
    const corners = [at(m, 0, 0), at(m, 1, 0), at(m, 0, 1), at(m, 1, 1)];
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    const [x, y] = [Math.max(0, Math.min(...xs)), Math.max(0, Math.min(...ys))];
    const spot = { x, y, w: Math.min(width, Math.max(...xs)) - x, h: Math.min(height, Math.max(...ys)) - y, ...(faint ? { faint } : {}) };
    // Smaller is a dot, a bullet or a line drawn as a picture.
    if (spot.w < 8 || spot.h < 8) return;
    pictures.push(spot);
    // Words drawn before a picture that covers the page lie under it, unseen: a scanner's reading. A watermark stamped over a typed page hides nothing, nor does a stencil, which draws only its marks.
    if (!faint && !stencil && spot.w * spot.h > width * height * 0.6) hidden = words;
  };
  const line = (a: [number, number], b: [number, number]) => {
    const [dx, dy] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
    if (dy <= 0.7 && dx > 0.7) rules.push({ x1: Math.min(a[0], b[0]), x2: Math.max(a[0], b[0]), y1: a[1], y2: a[1] });
    else if (dx <= 0.7 && dy > 0.7) rules.push({ x1: a[0], x2: a[0], y1: Math.min(a[1], b[1]), y2: Math.max(a[1], b[1]) });
  };

  steps.fnArray.forEach((fn, i) => {
    const args = (steps.argsArray[i] ?? []) as unknown[];
    if (fn === OPS.beginAnnotation) inNote = true;
    if (fn === OPS.endAnnotation) inNote = false;
    // A form's own boxes: what was typed in them is read by itself (typedIn).
    if (inNote) return;
    if (fn === OPS.save || fn === OPS.beginGroup) kept.push({ matrix, mode, look });
    else if (fn === OPS.restore || fn === OPS.endGroup || fn === OPS.paintFormXObjectEnd) {
      const last = kept.pop();
      if (last) ({ matrix, mode, look } = last);
    } else if (fn === OPS.transform) matrix = times(matrix, args as number[]);
    else if (fn === OPS.paintFormXObjectBegin) {
      kept.push({ matrix, mode, look });
      if (args[0]) matrix = times(matrix, args[0] as number[]);
    } else if (fn === OPS.setTextRenderingMode) mode = args[0] as number;
    else if (fn === OPS.setFont) fonts.add(args[0] as string);
    else if (fn === OPS.setGState) {
      for (const [key, value] of args[0] as [string, unknown][]) {
        if (key === "ca") look = { ...look, thin: Number(value) < 1 };
        else if (key === "BM") look = { ...look, blended: value !== "source-over" };
        else if (key === "SMask") {
          const own = maskedPicture(steps, OPS, i);
          const seen = own === null ? undefined : masks.get(own);
          look = { ...look, masked: value || (own !== null && !seen) ? "masked" : seen === "solid" ? undefined : seen };
        }
      }
    } else if (fn === OPS.showText || fn === OPS.showSpacedText || fn === OPS.nextLineShowText || fn === OPS.nextLineSetSpacingShowText) {
      // A run of nothing but spaces is not words: some programs leave hidden ones behind.
      const letters = (args[args.length - 1] as unknown[]).some((g) => ((g as { unicode?: string } | null)?.unicode ?? "").trim() !== "");
      if (!letters) return;
      words += 1;
      if (mode === 3) hidden += 1;
    } else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) picture(matrix);
    else if (fn === OPS.paintImageMaskXObject) picture(matrix, true);
    else if (fn === OPS.paintImageXObjectRepeat) {
      const [, sx, sy, places] = args as [string, number, number, ArrayLike<number>];
      for (let k = 0; k + 1 < places.length; k += 2) picture(times(matrix, [sx, 0, 0, sy, places[k]!, places[k + 1]!]));
    } else if (fn === OPS.paintInlineImageXObjectGroup) {
      for (const entry of args[1] as { transform: number[] }[]) picture(times(matrix, entry.transform));
    } else if (fn === OPS.constructPath) {
      const [paint, data] = args as [number, unknown[]];
      const path = data?.[0];
      if (paint === OPS.endPath || !path || typeof (path as ArrayLike<number>).length !== "number") return;
      const stroked = paint === OPS.stroke || paint === OPS.closeStroke;
      const onlyFilled = paint === OPS.fill || paint === OPS.eoFill;
      for (const o of outlines(path as ArrayLike<number>)) {
        const points = o.points.map(([x, y]) => at(matrix, x, y));
        const xs = points.map((p) => p[0]);
        const ys = points.map((p) => p[1]);
        const [w, h] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
        const small = Math.min(w, h) >= 1.5 && Math.max(w, h) <= 9 && Math.abs(w - h) <= 1.5;
        // A small square with an edge is a box to tick, also when it is filled in white.
        if (small && (o.curved || onlyFilled)) {
          dots.push({ x: Math.min(...xs), y: Math.min(...ys), w, h });
          continue;
        }
        if (o.curved) {
          if (w > 1 || h > 1) shapes += 1;
          continue;
        }
        if (!stroked && Math.min(w, h) <= LINE_THICKNESS) {
          // A border is often drawn as a long, very thin box.
          const [mx, my] = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
          if (w >= h) line([mx - w / 2, my], [mx + w / 2, my]);
          else line([mx, my - h / 2], [mx, my + h / 2]);
          continue;
        }
        // A filled box is a colour behind words; only its drawn edge is a line.
        if (onlyFilled) {
          shapes += 1;
          continue;
        }
        points.slice(1).forEach((p, k) => line(points[k]!, p));
        if (points.length > 2 && (o.closed || paint === OPS.closeStroke)) line(points[points.length - 1]!, points[0]!);
      }
    }
  });
  return { rules, pictures: joined(pictures), dots, shapes, hiddenWords: hidden === 0 ? "none" : hidden >= words * 0.8 ? "all" : "some", fonts };
}

/** A font is ready a moment after the page's steps are, because the browser loads it first; one that never comes is not waited for long. */
const fontReady = (page: PDFPageProxy, font: string) =>
  page.commonObjs.has(font)
    ? Promise.resolve()
    : new Promise<void>((done) => {
        const late = setTimeout(done, 3000);
        page.commonObjs.get(font, () => {
          clearTimeout(late);
          done();
        });
      });

/** A picture kept in strips, as many scanners and Word save one, made whole again. */
function joined(pictures: Spot[]): Spot[] {
  const made: Spot[] = [];
  for (const p of pictures) {
    const next = made.find(
      (m) =>
        (Math.abs(m.x - p.x) < 1.5 && Math.abs(m.w - p.w) < 1.5 && p.y <= m.y + m.h + 1.5 && m.y <= p.y + p.h + 1.5) ||
        (Math.abs(m.y - p.y) < 1.5 && Math.abs(m.h - p.h) < 1.5 && p.x <= m.x + m.w + 1.5 && m.x <= p.x + p.w + 1.5),
    );
    if (!next) made.push({ ...p });
    else {
      if (!p.faint) delete next.faint;
      else if (next.faint && p.faint === "masked") next.faint = "masked";
      const [x, y] = [Math.min(next.x, p.x), Math.min(next.y, p.y)];
      Object.assign(next, { x, y, w: Math.max(next.x + next.w, p.x + p.w) - x, h: Math.max(next.y + next.h, p.y + p.h) - y });
    }
  }
  return made;
}

type Note = { subtype?: string; rect?: number[]; fieldType?: string; fieldValue?: unknown; checkBox?: boolean; radioButton?: boolean; buttonValue?: unknown; exportValue?: unknown; hidden?: boolean; password?: boolean; contentsObj?: { str?: string } };

/** What a person typed or ticked in the file: a form's boxes, and words put on the page with a PDF program. */
function typedIn(notes: Note[], turn: Matrix): TextPiece[] {
  return notes.flatMap((n) => {
    if (!n.rect || n.hidden || n.password) return [];
    const [x1, y1] = at(turn, n.rect[0]!, n.rect[1]!);
    const [x2, y2] = at(turn, n.rect[2]!, n.rect[3]!);
    const [x, top, w, h] = [Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)];
    let words = "";
    if (n.subtype === "FreeText") words = n.contentsObj?.str ?? "";
    else if (n.subtype === "Widget" && n.fieldType === "Btn" && (n.checkBox || n.radioButton)) {
      const own = n.checkBox ? n.exportValue : n.buttonValue;
      words = n.fieldValue && n.fieldValue !== "Off" && (own === undefined || own === null || n.fieldValue === own) ? "☑" : "☐";
    } else if (n.subtype === "Widget" && (n.fieldType === "Tx" || n.fieldType === "Ch")) {
      words = Array.isArray(n.fieldValue) ? n.fieldValue.join(", ") : typeof n.fieldValue === "string" ? n.fieldValue : "";
    }
    const lines = words.split(/\r\n?|\n/).filter((l) => l.trim() !== "");
    const size = Math.min(11, (h / Math.max(1, lines.length)) * 0.75);
    return lines.map((str, i) => ({ str, x: x + 1, y: top + (h * (i + 1)) / lines.length - size * 0.3, w: Math.min(Math.max(1, w - 2), str.length * size * 0.5), size, bold: false, italic: false, typed: true }));
  });
}

export async function piecesOf(page: PDFPageProxy, OPS: PdfSteps, canvas: MakeCanvas): Promise<PdfPage> {
  const view = page.getViewport({ scale: 1 });
  const turn = view.transform as Matrix;
  const [steps, content, notes] = await Promise.all([page.getOperatorList(), page.getTextContent(), page.getAnnotations({ intent: "display" })]);
  const masks = new Map<string, MaskLook>();
  for (const id of new Set(steps.fnArray.flatMap((_, i) => maskedPicture(steps, OPS, i) ?? []))) {
    const seen = await throughMask(page, id, canvas);
    if (seen) masks.set(id, seen);
  }
  const drawn = drawnOn(steps, OPS, turn, view.width, view.height, masks);
  await Promise.all([...drawn.fonts].map((font) => fontReady(page, font)));

  let oldHindiFont = false;
  const styles = new Map<string, { bold: boolean; italic: boolean }>();
  const styleOf = (font: string) => {
    const known = styles.get(font);
    if (known) return known;
    const read = page.commonObjs.has(font) ? (page.commonObjs.get(font) as { name?: string; bold?: boolean; black?: boolean; italic?: boolean } | null) : null;
    const name = (read?.name ?? "").replace(/^[A-Z]{6}\+/, "");
    if (OLD_HINDI_FONT.test(name)) oldHindiFont = true;
    const style = { bold: Boolean(read?.bold || read?.black) || /bold|black|heavy|semibold|demi/i.test(name), italic: Boolean(read?.italic) || /italic|oblique/i.test(name) };
    styles.set(font, style);
    return style;
  };

  const text: TextPiece[] = [];
  const upright: PdfPage["upright"] = [];
  let sideways = 0;
  for (const item of content.items) {
    if (!("str" in item) || item.str === "") continue;
    const m = times(turn, item.transform as number[]);
    const size = Math.hypot(m[2], m[3]);
    // Words that don't run level: a stamp across the page, or a label up its side.
    if (Math.abs(m[1]) > Math.abs(m[0]) * 0.05 || m[0] <= 0) {
      sideways += item.str.trim().length;
      const [run, rise] = [Math.hypot(m[0], m[1]) || 1, Math.hypot(m[2], m[3]) || 1];
      const ends = [at([m[0] / run, m[1] / run, m[2] / rise, m[3] / rise, m[4], m[5]], 0, 0), at([m[0] / run, m[1] / run, m[2] / rise, m[3] / rise, m[4], m[5]], item.width, size)];
      const [x, y] = [Math.min(ends[0]![0], ends[1]![0]), Math.min(ends[0]![1], ends[1]![1])];
      if (item.str.trim()) upright.push({ str: item.str, size, spot: { x, y, w: Math.abs(ends[1]![0] - ends[0]![0]), h: Math.abs(ends[1]![1] - ends[0]![1]) } });
      continue;
    }
    if (size < 1 || m[4] > view.width || m[4] + item.width < 0 || m[5] < 0 || m[5] - size > view.height) continue;
    text.push({ str: item.str, x: m[4], y: m[5], w: item.width, size, ...styleOf(item.fontName) });
  }
  text.push(...typedIn(notes as Note[], turn));
  // A page printed sideways cannot be read line by line, so it comes across as a picture, as a scan does.
  const turned = sideways > 40 && sideways > text.reduce((n, t) => n + t.str.trim().length, 0);
  return {
    number: page.pageNumber,
    width: view.width,
    height: view.height,
    text: turned ? [] : text,
    upright: turned ? [] : upright,
    rules: drawn.rules,
    pictures: drawn.pictures,
    dots: drawn.dots,
    shapes: turned ? sideways : drawn.shapes,
    hiddenWords: drawn.hiddenWords,
    oldHindiFont,
  };
}
