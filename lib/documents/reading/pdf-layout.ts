/**
 * What is printed on a PDF's pages, put back into paragraphs, headings,
 * lists, tables and pictures, as Rahat's own blocks (audit F-271, Harsh on
 * 5 Dec 2026: staff can edit a PDF inside Rahat, by turning it into a
 * document they can edit).
 *
 * A PDF keeps no paragraphs or tables: only pieces of text, lines and
 * pictures, each at its place on the page. This file works out the rest from
 * those places, and nothing else: no model is called, and no PDF library or
 * browser is needed here, so every rule is tested on plain numbers. The
 * pieces come from lib/documents/reading/pdf.ts.
 *
 * It is careful in one direction: a page it cannot read well is never turned
 * into wrong words. A scan has no words, and some Hindi files keep letters
 * that read out scrambled; such a page comes across as a picture of itself,
 * and is named so the page can tell the person.
 *
 * All places are in points from the page's top left corner.
 */

export type TextPiece = {
  str: string;
  x: number;
  /** The line the letters stand on. */
  y: number;
  w: number;
  size: number;
  bold: boolean;
  italic: boolean;
  /** Set here when a line is drawn right under the words. */
  underline?: boolean;
  /** Typed into the file later: a form's answer, or a note put on the page. */
  typed?: boolean;
};
/** A straight line, level or upright. */
export type Rule = { x1: number; y1: number; x2: number; y2: number };
/** `faint` on a picture: drawn thinly, so the page shows through it (a watermark), or "masked", through a mask that leaves parts of it as strong as print or that Rahat could not look into, so it may hold the page's own words. */
export type Spot = { x: number; y: number; w: number; h: number; faint?: "thin" | "masked" };
export type PdfPage = {
  number: number;
  width: number;
  height: number;
  text: TextPiece[];
  rules: Rule[];
  pictures: Spot[];
  /** Small round or square marks, which a bullet is often drawn as rather than typed. */
  dots: Spot[];
  /** How many shapes are drawn on it: words drawn as shapes leave no text. */
  shapes: number;
  /** Whether its words are the hidden ones a scanner adds behind its picture of a page, or of a part of it. */
  hiddenWords: "all" | "some" | "none";
  /** Words that don't run level: a column's heading printed upright, or a stamp across the page. */
  upright: { str: string; size: number; spot: Spot }[];
  /** A font on it is an old Hindi one (Kruti Dev and others) whose letters read out as Latin ones. */
  oldHindiFont: boolean;
};

export type Block = { type: string; attrs?: Record<string, unknown>; content?: Block[]; text?: string; marks?: { type: string }[] };

/** A picture still to be cut out of its page; its block is filled in later (pdf.ts). */
export type PictureToCut = { page: number; spot: Spot; whole: boolean; block: Block };

export type PdfLayout = {
  blocks: Block[];
  pictures: PictureToCut[];
  /** Pages that are a photo or a scan, with no words in them. */
  scans: number[];
  /** Pages whose letters don't read out right. */
  scrambled: number[];
  /** Pages whose words a scanner read. */
  scannerWords: number[];
  /** Pages with a few words over a picture of the whole page, kept both as words and as a picture. */
  overPicture: number[];
  /** Pages where some words are not as they are printed: struck out, slanted, or a sign with no name. */
  partly: number[];
  /** Pictures behind the words, which stay in the file. */
  picturesLeftOut: number;
};

const LETTERS = /[\p{L}\p{N}]/gu;
/** Word's Symbol and Wingdings fonts keep their signs in Unicode's private places: bullets, boxes, and the signs a worksheet uses. */
const SIGNS: Record<string, string> = {
  "\uF0B7": "•", "\uF0A7": "▪", "\uF0D8": "➢", "\uF0FC": "✓", "\uF076": "❖", "\uF0A8": "☐", "\uF06F": "☐", "\uF071": "☐", "\uF0FE": "☑", "\uF02D": "-",
  "\uF0B0": "°", "\uF0B4": "×", "\uF0B8": "÷", "\uF0B1": "±", "\uF0A3": "≤", "\uF0B3": "≥", "\uF0B9": "≠", "\uF0BB": "≈", "\uF0D6": "√", "\uF0A5": "∞", "\uF02B": "+", "\uF03D": "=",
  "\uF061": "α", "\uF062": "β", "\uF070": "π", "\uF044": "Δ", "\uF0AE": "→", "\uF0AC": "←", "\uF0AD": "↑", "\uF0AF": "↓", "\uF0E0": "→", "\uF0DF": "←", "\uF0E8": "➔", "\uF0F0": "⇨",
  "\uF0FB": "✗", "\uF0FD": "☒", "\uF06E": "■", "\uF06C": "●", "\uF0A1": "○", "\uF028": "☎", "\uF02A": "✉",
};
const NOT_WRITING = /[\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069\uE000-\uF8FF]/g;
const BULLET = /^[•●▪◦‣∙·■➢✓❖*–-]\s+(?=\S)/;
const BULLET_ALONE = /^[•●▪◦‣∙·■➢✓❖*–-]$/;
const NUMBERED = /^(\d{1,3})[.)]\s+(?=\S)/;
const NUMBER_ALONE = /^\d{1,3}[.)]$/;
const TICK = /^[xX✓✔✗✘√☑]$/;
const PAGE_NUMBER = /^[-–\s]*(page\s*)?(\d{1,4})(\s*(of|\/)\s*\d{1,4})?[-–\s]*$/i;
/** The width of a Rahat page's text, in the editor's pixels (docs/documents.md: "card tables 636 px"). */
const PAGE_PIXELS = 636;

const lettersIn = (s: string) => s.match(LETTERS)?.length ?? 0;
const right = (t: { x: number; w: number }) => t.x + t.w;
const inside = (s: Spot, x: number, y: number) => x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h;
const level = (r: Rule) => Math.abs(r.y2 - r.y1) < Math.abs(r.x2 - r.x1);

function plain(str: string): string {
  return str.replace(/[\uE000-\uF8FF]/g, (c) => SIGNS[c] ?? c).replace(/\u00AD/g, "").replace(/[\u00A0\t]/g, " ");
}

/** The signs a file gives for a drawn letter it cannot name. */
const LOST = "\\u0000-\\u0008\\u000B-\\u001F\\uFFFD\\uE000-\\uF8FF";
const INDIAN = "\\u0900-\\u0DFF";
/** One lost letter inside an Indian word is enough: "दिवस" would read "दवस", and nobody would see why. */
const LOST_IN_INDIAN = new RegExp(`[${INDIAN}][${LOST}]|[${LOST}][${INDIAN}]`);
const LOST_ANYWHERE = new RegExp(`[${LOST}]`, "g");

/** Letters that will not read out right, however well the page looks. */
function scrambledText(text: TextPiece[]): boolean {
  const all = text.map((t) => t.str).join("");
  const letters = lettersIn(all);
  if (letters === 0) return false;
  if (LOST_IN_INDIAN.test(all)) return true;
  const lost = all.match(LOST_ANYWHERE)?.length ?? 0;
  if (lost >= 3 && lost / letters > 0.01) return true;
  // A sign that joins a letter, standing before one, as it is drawn: no word of an Indian script starts so ("\u093F\u0926\u0935\u0938" for "दिवस"). An emoji's own joining signs are not among them.
  const strayed = all.match(/(?:^|[^\p{L}\p{M}\u200C\u200D])(?=[\u0900-\u0DFF])\p{M}/gu)?.length ?? 0;
  if (strayed >= 2) return true;
  // An old Hindi font without its name reads out as Latin letters around odd signs: "fo|ky;" for "विद्यालय". A sum's own signs ("x+y=12") are not among them.
  const words = all.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  if (words.filter((w) => /[A-Za-z][;|{}[\]`~][A-Za-z]/.test(w)).length > Math.max(4, words.length * 0.08)) return true;
  // Urdu runs from the right, which these rules do not read.
  return (all.match(/[\u0590-\u08FF\uFB50-\uFDFF\uFE70-\uFEFC]/g)?.length ?? 0) >= 20;
}

/** Not in the strip along the top or bottom, where a footer is. */
const inBody = (p: PdfPage, t: TextPiece) => t.y > p.height * 0.1 && t.y < p.height * 0.9;

/** Whether the words printed on a page make lines of writing of their own, and not only a footer, a stamp or the answers on a form. */
function holdsWriting(p: PdfPage): boolean {
  const lines: { y: number; size: number; letters: number }[] = [];
  for (const t of p.text.filter((x) => !x.typed && inBody(p, x)).sort((a, b) => a.y - b.y)) {
    const last = lines[lines.length - 1];
    if (last && t.y - last.y < 3) last.letters += lettersIn(t.str);
    else lines.push({ y: t.y, size: t.size, letters: lettersIn(t.str) });
  }
  // Two long lines or more, one close under the other: a stamp's lines are short, and a form's answers stand apart.
  let together = 0;
  return lines.filter((l) => l.letters > 0).some((l, i, all) => {
    const above = all[i - 1];
    const close = above !== undefined && l.y - above.y <= 3 * l.size;
    together = l.letters < 25 ? 0 : close ? together + l.letters : l.letters;
    return close && together >= 120;
  });
}

type Kind = "words" | "both" | "scan" | "scrambled" | "scanner" | "blank";

/** How much of the page its pictures take up, leaving out those the page shows through. */
const covered = (p: PdfPage, counts: (s: Spot) => boolean) => p.pictures.reduce((sum, s) => sum + (counts(s) ? s.w * s.h : 0), 0) / (p.width * p.height);

function kindOf(p: PdfPage): Kind {
  const letters = lettersIn(p.text.map((t) => t.str).join(""));
  const solid = covered(p, (s) => !s.faint) > 0.6;
  // A scanning app prints its own name under the photo ("Scanned with CamScanner"), so a few words do not make a page of words.
  if (solid && letters < 60) return "scan";
  // A map or a figure drawn with lines has no words to edit either.
  if (letters === 0) return p.pictures.length + p.rules.length + p.dots.length + p.shapes === 0 ? "blank" : "scan";
  if (p.oldHindiFont || scrambledText(p.text)) return "scrambled";
  if (covered(p, () => true) > 0.6 && p.hiddenWords === "all") return "scanner";
  if (covered(p, (s) => s.faint !== "thin") <= 0.6 || holdsWriting(p)) return "words";
  // The page's own words may be in its picture. A footer, a stamp or a form's typed answers do not stand for them.
  if (solid && lettersIn(p.text.filter((t) => !t.typed && inBody(p, t)).map((t) => t.str).join("")) < 60) return "scan";
  // A short circular on a printed design, or answers typed over a scanned form: nothing here tells them apart, so nothing is left out.
  return "both";
}

// ── Lines and tables ──────────────────────────────────────────────────────

/** Lines that lie along each other made one: a table's border is drawn cell by cell, a dotted line dot by dot. */
function joinRules(rules: Rule[], flat: boolean): Rule[] {
  const at = (r: Rule) => (flat ? r.y1 : r.x1);
  const from = (r: Rule) => (flat ? Math.min(r.x1, r.x2) : Math.min(r.y1, r.y2));
  const to = (r: Rule) => (flat ? Math.max(r.x1, r.x2) : Math.max(r.y1, r.y2));
  const rows: { at: number; spans: [number, number][] }[] = [];
  for (const r of rules.filter((x) => level(x) === flat).sort((a, b) => at(a) - at(b))) {
    const row = rows[rows.length - 1];
    if (row && at(r) - row.at <= 1.6) row.spans.push([from(r), to(r)]);
    else rows.push({ at: at(r), spans: [[from(r), to(r)]] });
  }
  const made: Rule[] = [];
  for (const row of rows) {
    let open: [number, number] | null = null;
    const close = () => {
      if (open && open[1] - open[0] >= 6) made.push(flat ? { x1: open[0], x2: open[1], y1: row.at, y2: row.at } : { x1: row.at, x2: row.at, y1: open[0], y2: open[1] });
    };
    for (const [a, b] of row.spans.sort((p, q) => p[0] - q[0])) {
      if (open && a - open[1] <= 3) open[1] = Math.max(open[1], b);
      else {
        close();
        open = [a, b];
      }
    }
    close();
  }
  return made;
}

type Cell = { row: number; col: number; rows: number; cols: number; spot: Spot };
type Grid = Spot & { xs: number[]; ys: number[]; cells: Cell[] };

function near(values: number[], gap: number): number[] {
  const kept: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) if (kept.length === 0 || v - kept[kept.length - 1]! > gap) kept.push(v);
  return kept;
}

/** The tables drawn with lines: lines that touch, crossing into at least two cells, with merged cells found by the borders that are missing. */
function gridsOf(flat: Rule[], upright: Rule[], pageArea: number): { grids: Grid[]; boxes: Spot[]; loose: Rule[] } {
  const group = flat.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
  const touches = (h: Rule, v: Rule) => v.x1 >= h.x1 - 3 && v.x1 <= h.x2 + 3 && h.y1 >= v.y1 - 3 && h.y1 <= v.y2 + 3;
  const ofUpright = upright.map((v) => {
    const met = flat.flatMap((h, i) => (touches(h, v) ? [i] : []));
    for (const i of met) group[root(i)] = root(met[0]!);
    return met[0] ?? -1;
  });
  const grids: Grid[] = [];
  const boxes: Spot[] = [];
  const used = new Set<number>();
  for (const id of new Set(flat.map((_, i) => root(i)))) {
    const hs = flat.filter((_, i) => root(i) === id);
    const vs = upright.filter((_, i) => ofUpright[i]! >= 0 && root(ofUpright[i]!) === id);
    const ys = near(hs.map((h) => h.y1), 4);
    const xs = near(vs.map((v) => v.x1), 4);
    const [m, n] = [ys.length - 1, xs.length - 1];
    if (m < 1 || n < 1 || m > 400 || n > 40) continue;
    const covered = (rules: Rule[], place: number, a: number, b: number, isFlat: boolean) =>
      rules.some((r) => Math.abs((isFlat ? r.y1 : r.x1) - place) <= 4.1 && Math.min(b, isFlat ? r.x2 : r.y2) - Math.max(a, isFlat ? r.x1 : r.y1) >= (b - a) * 0.6);
    // Each square belongs to the cell of the square it is not divided from.
    const cellOf = Array.from({ length: m }, (_, r) => Array.from({ length: n }, (_, c) => r * n + c));
    const merge = (a: number, b: number) => cellOf.forEach((row) => row.forEach((v, c) => (row[c] = v === b ? a : v)));
    for (let r = 0; r < m; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (c + 1 < n && !covered(vs, xs[c + 1]!, ys[r]!, ys[r + 1]!, false)) merge(cellOf[r]![c]!, cellOf[r]![c + 1]!);
        if (r + 1 < m && !covered(hs, ys[r + 1]!, xs[c]!, xs[c + 1]!, true)) merge(cellOf[r]![c]!, cellOf[r + 1]![c]!);
      }
    }
    // A merged cell is a rectangle: one that is not grows until it is.
    const reach = (v: number) => {
      const found = cellOf.flatMap((row, r) => row.flatMap((x, c) => (x === v ? [[r, c] as const] : [])));
      const [rs, cs] = [found.map((f) => f[0]), found.map((f) => f[1])];
      return { r1: Math.min(...rs), r2: Math.max(...rs), c1: Math.min(...cs), c2: Math.max(...cs) };
    };
    for (let changed = true; changed; ) {
      changed = false;
      for (const v of new Set(cellOf.flat())) {
        if (!cellOf.some((row) => row.includes(v))) continue;
        const b = reach(v);
        for (let r = b.r1; r <= b.r2; r += 1) {
          for (let c = b.c1; c <= b.c2; c += 1) {
            if (cellOf[r]![c] !== v) {
              merge(v, cellOf[r]![c]!);
              changed = true;
            }
          }
        }
      }
    }
    const cells = [...new Set(cellOf.flat())].map((v): Cell => {
      const b = reach(v);
      return {
        row: b.r1, col: b.c1, rows: b.r2 - b.r1 + 1, cols: b.c2 - b.c1 + 1,
        spot: { x: xs[b.c1]!, y: ys[b.r1]!, w: xs[b.c2 + 1]! - xs[b.c1]!, h: ys[b.r2 + 1]! - ys[b.r1]! },
      };
    });
    // A border round the page, crossed only by lines under a heading, is a page and not a table: those lines divide it.
    const border = n === 1 && (xs[n]! - xs[0]!) * (ys[m]! - ys[0]!) > pageArea * 0.5;
    flat.forEach((h, i) => root(i) === id && !(border && h.y1 > ys[0]! + 4 && h.y1 < ys[m]! - 4) && used.add(i));
    if (border) continue;
    // One cell is a box to tick when it is small; otherwise a box around words, or the page's border, whose words are read as words.
    const only = cells.length === 1 ? cells[0]!.spot : null;
    if (only && only.w <= 18 && only.h <= 18 && Math.abs(only.w - only.h) <= 4) boxes.push(only);
    if (cells.length > 1) grids.push({ x: xs[0]!, y: ys[0]!, w: xs[n]! - xs[0]!, h: ys[m]! - ys[0]!, xs, ys, cells });
  }
  return { grids, boxes, loose: flat.filter((_, i) => !used.has(i)) };
}

/** A piece that runs across a table's border, cut at the space nearest to it, so each word goes to its own cell. */
function cutAt(t: TextPiece, xs: number[]): TextPiece[] {
  for (const x of xs) {
    if (t.x < x - 2 && right(t) > x + 2 && t.str.includes(" ")) {
      const per = t.w / t.str.length;
      const spaces = [...t.str].flatMap((c, i) => (c === " " ? [i] : []));
      const at = spaces.reduce((best, i) => (Math.abs(t.x + i * per - x) < Math.abs(t.x + best * per - x) ? i : best));
      if (Math.abs(t.x + at * per - x) > t.size * 2) continue;
      const first = { ...t, str: t.str.slice(0, at), w: x - 1 - t.x };
      const rest = { ...t, str: t.str.slice(at + 1), x: x + 1, w: right(t) - x - 1 };
      return [first, ...cutAt(rest, xs)].filter((p) => p.str.trim() !== "");
    }
  }
  return [t];
}

// ── Words into lines ──────────────────────────────────────────────────────

/** Words side by side with no wide gap between them. */
type Segment = { x: number; right: number; y: number; size: number; runs: TextPiece[] };
type Row = { y: number; size: number; segments: Segment[] };

const segmentText = (s: Segment) => s.runs.map((r) => r.str).join("");

function rowsOf(text: TextPiece[]): Row[] {
  const rows: { y: number; size: number; pieces: TextPiece[] }[] = [];
  for (const t of [...text].sort((a, b) => a.y - b.y || a.x - b.x)) {
    // A raised "th" stands above its line, so a line is found by the nearest one within half a letter's height.
    const row = [...rows].reverse().find((r) => Math.abs(r.y - t.y) <= 0.45 * Math.max(r.size, t.size));
    if (row) {
      row.pieces.push(t);
      if (t.size > row.size) Object.assign(row, { size: t.size, y: t.y });
    } else rows.push({ y: t.y, size: t.size, pieces: [t] });
  }
  return rows
    .sort((a, b) => a.y - b.y)
    .map((r) => {
      const segments: Segment[] = [];
      for (const t of r.pieces.sort((a, b) => a.x - b.x)) {
        const last = segments[segments.length - 1];
        const gap = last ? t.x - last.right : 0;
        const said = last ? segmentText(last).trim() : "";
        const marker = segments.length === 1 && (BULLET_ALONE.test(said) || NUMBER_ALONE.test(said));
        if (last && (gap <= 2.2 * r.size || (marker && gap <= 6 * r.size))) {
          // Hindi's joining sign has no width of its own, so the letter it joins looks further off than it is ("बच्" "चे").
          const space = gap > 0.12 * r.size && !/[\s\u094D]$/.test(segmentText(last)) && !/^\s/.test(t.str);
          last.runs.push(space ? { ...t, str: ` ${t.str}` } : t);
          last.right = Math.max(last.right, right(t));
        } else segments.push({ x: t.x, right: right(t), y: r.y, size: t.size, runs: [t] });
      }
      for (const s of segments) s.size = commonSize(s.runs);
      return { y: r.y, size: r.size, segments };
    });
}

/** The size most of the letters have. */
function commonSize(text: { str: string; size: number }[]): number {
  const count = new Map<number, number>();
  for (const t of text) {
    const size = Math.round(t.size * 2) / 2;
    count.set(size, (count.get(size) ?? 0) + lettersIn(t.str) + 0.01);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;
}

// ── Lines into paragraphs ─────────────────────────────────────────────────

type Paragraph = {
  kind: "paragraph";
  runs: TextPiece[];
  x: number;
  /** Where its words start, after a bullet or number. */
  wordsX: number;
  size: number;
  align: "center" | "right" | null;
  marker: { bullet: true } | { bullet: false; number: number } | null;
  last: Segment;
  /** Its last line reaches the right edge, so its next line may be on the next page. */
  full: boolean;
};
type Piece = Paragraph | { kind: "block"; block: Block };
type Element = { top: number; bottom: number; blocks: Piece[] };

/** Takes the first `n` characters off the runs. */
function withoutStart(runs: TextPiece[], n: number): TextPiece[] {
  let left = n;
  return runs.flatMap((r) => {
    const cut = Math.min(left, r.str.length);
    left -= cut;
    return cut === r.str.length ? [] : [{ ...r, str: r.str.slice(cut) }];
  });
}

function paragraphsOf(lines: Segment[], area: { x: number; right: number }): Paragraph[] {
  const made: Paragraph[] = [];
  const steps = lines.slice(1).flatMap((l, i) => (l.y > lines[i]!.y ? [Math.round(l.y - lines[i]!.y)] : []));
  const usual = [...new Set(steps)].sort((a, b) => steps.filter((s) => s === b).length - steps.filter((s) => s === a).length || a - b)[0] ?? 0;
  const wide = area.right - area.x;
  // Where lines turn: the longest line's end, because a page's right margin is often wider than its left.
  const longest = Math.max(...lines.map((l) => l.right));
  const edge = longest > area.x + wide * 0.6 ? Math.min(longest, area.right) : area.right;
  for (const line of lines) {
    const words = segmentText(line);
    const start = words.length - words.trimStart().length;
    const body = words.trimStart();
    const above = made[made.length - 1];
    // A dash that happens to start a line belongs to the sentence when the line above is full and stops mid-sentence.
    const midSentence = /^[–-]\s/.test(body) && above !== undefined && !above.marker && above.last.right > edge - line.size * 4 && line.y - above.last.y <= line.size * 2 && Math.abs(line.x - above.last.x) < 3 && !/[.:!?।]\s*$/.test(segmentText(above.last));
    const bullet = midSentence ? null : BULLET.exec(body);
    const numbered = bullet ? null : NUMBERED.exec(body);
    const mark = (bullet ?? numbered)?.[0].length ?? 0;
    const [before, after] = [line.x - area.x, area.right - line.right];
    const align = mark > 0 ? null : before > wide * 0.06 && Math.abs(before - after) < wide * 0.04 + 4 ? "center" : before > wide * 0.35 && after < wide * 0.04 + 4 ? "right" : null;

    const p = made[made.length - 1];
    if (p && mark === 0) {
      const gap = line.y - p.last.y;
      const firstWord = /^\S+/.exec(body)?.[0].length ?? 1;
      const wordWidth = ((line.right - line.x) / Math.max(1, words.length)) * firstWord;
      const follows =
        gap > 0 &&
        gap <= Math.max(usual * 1.3, line.size * 1.3) &&
        gap <= line.size * 2.6 &&
        Math.abs(line.size - p.size) <= p.size * 0.1 &&
        // The line before was full: this line's first word would not have fitted on it.
        (p.align === "center" ? align === "center" && p.last.right - p.last.x > wide * 0.75 : p.last.right + wordWidth + line.size * 0.3 > edge - line.size * 0.5) &&
        (p.align === "center" || (line.x <= p.wordsX + line.size * 0.7 && line.x >= p.x - line.size * 4));
      if (follows) {
        const so = p.runs.map((r) => r.str).join("");
        const space = /\s$/.test(so) || /^\s/.test(words) || (/\p{L}-$/u.test(so) && /^\p{Ll}/u.test(words)) ? "" : " ";
        p.runs.push(...line.runs.map((r, i) => (i === 0 ? { ...r, str: space + r.str } : r)));
        p.last = line;
        p.full = line.right > edge - line.size * 4;
        continue;
      }
    }
    const runs = withoutStart(line.runs, start + mark);
    made.push({
      kind: "paragraph",
      runs,
      x: line.x,
      // The mark may be one piece with its words ("2. Each child"), so where they start is worked out.
      wordsX: mark > 0 ? Math.max(runs[0]?.x ?? line.x, line.x + ((line.right - line.x) / Math.max(1, words.length)) * mark) : line.x,
      size: line.size,
      align,
      marker: bullet ? { bullet: true } : numbered ? { bullet: false, number: Number(numbered[1]) } : null,
      last: line,
      full: line.right > edge - line.size * 4,
    });
  }
  return made;
}

/** Rows whose words stand under each other in the same columns: the columns, or null. */
function columnsOf(rows: Row[]): [number, number][] | null {
  const spans = rows.flatMap((r) => r.segments.map((s): [number, number] => [s.x, s.right])).sort((a, b) => a[0] - b[0]);
  const columns: [number, number][] = [];
  for (const [a, b] of spans) {
    const last = columns[columns.length - 1];
    if (last && a <= last[1] + 4) last[1] = Math.max(last[1], b);
    else columns.push([a, b]);
  }
  return columns.length >= 2 ? columns : null;
}

/**
 * Two columns of an article whose lines do not stand level with each other:
 * where the clear strip between them is, and the row after the last one beside
 * it. Null when there is none, or when the words on one side are not lines of
 * prose, as in a table.
 */
function gutterFrom(rows: Row[], from: number, area: { x: number; right: number }, parted: (a: Row, b: Row) => boolean): { x: number; end: number } | null {
  const wide = area.right - area.x;
  const first = rows[from]!.segments[0]!;
  // The strip starts right of the first line's end, so only places near one of the first lines' ends can be it.
  for (const x of near(rows.slice(from, from + 6).flatMap((r) => r.segments.map((s) => s.right + 4)), 3)) {
    if (x < area.x + wide * 0.35 || x > area.x + wide * 0.65 || first.x > x) continue;
    let end = from;
    const [left, rest]: [Segment[], Segment[]] = [[], []];
    while (end < rows.length && (end === from || !parted(rows[end - 1]!, rows[end]!)) && rows[end]!.segments.every((s) => s.right <= x || s.x >= x + 4)) {
      for (const s of rows[end]!.segments) (s.right <= x ? left : rest).push(s);
      end += 1;
    }
    if (left.length < 3 || rest.length < 3) continue;
    const beside = Math.min(left[left.length - 1]!.y, rest[rest.length - 1]!.y) - Math.max(left[0]!.y, rest[0]!.y);
    const shorter = Math.min(left[left.length - 1]!.y - left[0]!.y, rest[rest.length - 1]!.y - rest[0]!.y);
    const prose = (lines: Segment[]) => {
      const [a, b] = [Math.min(...lines.map((s) => s.x)), Math.max(...lines.map((s) => s.right))];
      return b - a > wide * 0.3 && lines.filter((s) => s.right - s.x > (b - a) * 0.7).length >= lines.length * 0.6;
    };
    if (beside >= shorter * 0.6 && prose(left) && prose(rest)) return { x, end };
  }
  return null;
}

/** The words of one part of a page (the page itself, or a table's cell), top to bottom. */
function flow(text: TextPiece[], area: { x: number; right: number }, others: Element[]): Piece[] {
  const elements: Element[] = [...others];
  const rows = rowsOf(text);
  let plainRows: Row[] = [];
  const flush = () => {
    if (plainRows.length === 0) return;
    const lines = plainRows.flatMap((r) =>
      r.segments.length <= 2
        ? r.segments
        : // Three or more on one line alone keep to one line, with the gaps between them.
          [{ ...r.segments[0]!, right: r.segments[r.segments.length - 1]!.right, runs: r.segments.flatMap((s, i) => (i === 0 ? s.runs : s.runs.map((x, k) => (k === 0 ? { ...x, str: `\u00A0\u00A0\u00A0 ${x.str}` } : x)))) }],
    );
    const found = paragraphsOf(lines, area);
    elements.push(...found.map((p) => ({ top: (lines.find((l) => l.runs.some((r) => r.y === p.runs[0]?.y)) ?? p.last).y - p.size, bottom: p.last.y, blocks: [p] })));
    plainRows = [];
  };
  const breaks = others.map((o) => o.top);
  const parted = (a: Row, b: Row) => breaks.some((y) => y > a.y - 2 && y < b.y + 2) || b.y - a.y > 4 * b.size;
  /** The rest of a cell's words, on a line of their own under it: it starts where one of the cells above does, and stands close. */
  const wraps = (n: number, start: number) => {
    const [row, above] = [rows[n]!, rows[n - 1]!];
    const s = row.segments[0]!;
    const tops = rows.slice(start, n).find((r) => r.segments.length >= 2)?.segments ?? [];
    const next = rows[n + 1];
    return (
      row.segments.length === 1 && row.y - above.y <= row.size * 1.6 && tops.slice(1).some((c) => Math.abs(c.x - s.x) <= 3) && !BULLET.test(segmentText(s)) &&
      // The table goes on under it, or it is still one of the cell's lines at the table's foot.
      (!next || next.y - row.y >= row.y - above.y - 1)
    );
  };
  for (let i = 0; i < rows.length; ) {
    const gutter = gutterFrom(rows, i, area, parted);
    if (gutter) {
      flush();
      const side = (isLeft: boolean) => rows.slice(i, gutter.end).flatMap((r) => r.segments.filter((s) => s.right <= gutter.x === isLeft));
      const blocks = [side(true), side(false)].flatMap((lines) => paragraphsOf(lines, { x: Math.min(...lines.map((s) => s.x)), right: Math.max(...lines.map((s) => s.right)) }));
      elements.push({ top: rows[i]!.y - rows[i]!.size, bottom: rows[gutter.end - 1]!.y, blocks });
      i = gutter.end;
      continue;
    }
    let end = i;
    while (end < rows.length && (end === i || !parted(rows[end - 1]!, rows[end]!)) && (rows[end]!.segments.length >= 2 || (end > i && wraps(end, i)))) end += 1;
    const columns = rows.slice(i, end).filter((r) => r.segments.length >= 2).length >= 2 ? columnsOf(rows.slice(i, end)) : null;
    if (!columns) {
      plainRows.push(rows[i]!);
      i += 1;
      continue;
    }
    const columnAt = (s: Segment) => columns.findIndex(([a, b]) => s.x >= a - 2 && s.right <= b + 2);
    const prose = columns.length === 2 && end - i >= 5 && columns.every(([a, b], c) => {
      const held = rows.slice(i, end).flatMap((r) => r.segments.filter((s) => columnAt(s) === c));
      return b - a > (area.right - area.x) * 0.3 && held.filter((s) => s.right - s.x > (b - a) * 0.7).length >= held.length * 0.6;
    });
    if (prose) {
      while (end < rows.length && rows[end]!.segments.every((s) => columnAt(s) >= 0) && !parted(rows[end - 1]!, rows[end]!)) end += 1;
      flush();
      const top = rows[i]!.y - rows[i]!.size;
      const blocks = columns.flatMap(([a, b], c) => paragraphsOf(rows.slice(i, end).flatMap((r) => r.segments.filter((s) => columnAt(s) === c)), { x: a, right: b }));
      elements.push({ top, bottom: rows[end - 1]!.y, blocks });
      i = end;
      continue;
    }
    flush();
    const held: Segment[][][] = [];
    for (const r of rows.slice(i, end)) {
      const own = columns.map((_, c) => r.segments.filter((s) => columnAt(s) === c));
      if (r.segments.length === 1) own.forEach((segments, c) => held[held.length - 1]![c]!.push(...segments));
      else held.push(own);
    }
    const cells = held.map((r) =>
      r.map((segments, c): Block => ({
        type: "tableCell",
        attrs: { colspan: 1, rowspan: 1, colwidth: null },
        content: toBlocks(paragraphsOf(segments, { x: columns[c]![0], right: columns[c]![1] }), 0),
      })),
    );
    elements.push({
      top: rows[i]!.y - rows[i]!.size,
      bottom: rows[end - 1]!.y,
      blocks: [{ kind: "block", block: { type: "table", content: cells.map((content) => ({ type: "tableRow", content })) } }],
    });
    i = end;
  }
  flush();
  return elements.sort((a, b) => a.top - b.top).flatMap((e) => e.blocks);
}

// ── Paragraphs into Rahat's blocks ────────────────────────────────────────

function inline(runs: TextPiece[], heading: boolean): Block[] {
  const made: Block[] = [];
  const all = runs.map((r) => ({ ...r, str: r.str.replace(/ {2,}/g, " ") }));
  if (all[0]) all[0].str = all[0].str.trimStart();
  if (all.length > 0) all[all.length - 1]!.str = all[all.length - 1]!.str.trimEnd();
  for (const r of all) {
    if (r.str === "") continue;
    const marks = [r.bold && !heading ? "bold" : null, r.italic ? "italic" : null, r.underline ? "underline" : null].flatMap((m) => (m ? [{ type: m }] : []));
    const last = made[made.length - 1];
    if (last && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += r.str;
    else made.push({ type: "text", text: r.str, ...(marks.length > 0 ? { marks } : {}) });
  }
  return made;
}

/** The blocks of the pieces, with lists nested by how far in they stand. `usualSize` 0 makes no headings (a table's cell). */
function toBlocks(pieces: Piece[], usualSize: number): Block[] {
  const made: Block[] = [];
  let open: { list: Block; x: number }[] = [];
  for (const p of pieces) {
    if (p.kind === "block") {
      open = [];
      made.push(p.block);
      continue;
    }
    const letters = p.runs.reduce((n, r) => n + r.str.length, 0);
    const times = usualSize > 0 && letters <= 200 ? p.size / usualSize : 1;
    const bold = p.runs.every((r) => r.bold || r.str.trim() === "");
    const heading = times >= 1.5 ? 1 : times >= 1.2 ? 2 : times >= 1.08 && bold ? 3 : 0;
    const attrs = p.align ? { textAlign: p.align } : {};
    if (heading > 0) {
      open = [];
      // Its number stays part of the heading's words.
      const number = p.marker && !p.marker.bullet && p.runs[0] ? [{ ...p.runs[0], str: `${p.marker.number}. ` }, ...p.runs] : p.runs;
      made.push({ type: "heading", attrs: { level: heading, ...attrs }, content: inline(number, true) });
      continue;
    }
    const paragraph: Block = { type: "paragraph", ...(p.align ? { attrs } : {}), content: inline(p.runs, false) };
    if (!p.marker) {
      open = [];
      made.push(paragraph);
      continue;
    }
    const type = p.marker.bullet ? "bulletList" : "orderedList";
    const start = p.marker.bullet ? null : p.marker.number;
    while (open.length > 0 && p.x < open[open.length - 1]!.x - 6) open.pop();
    const item: Block = { type: "listItem", content: [paragraph] };
    const top = open[open.length - 1];
    if (top && p.x <= top.x + 6) {
      const next = Number(top.list.attrs?.start ?? 1) + (top.list.content?.length ?? 0);
      if (top.list.type === type && (start === null || start === next)) {
        top.list.content!.push(item);
        continue;
      }
      open.pop();
    }
    const list: Block = { type, ...(start === null ? {} : { attrs: { start } }), content: [item] };
    const parent = open[open.length - 1];
    if (parent) parent.list.content![parent.list.content!.length - 1]!.content!.push(list);
    else made.push(list);
    open.push({ list, x: p.x });
  }
  return made.length > 0 ? made : [{ type: "paragraph" }];
}

// ── One page ──────────────────────────────────────────────────────────────

/** Whether a page prints these words at this place. Asked for each piece of the page beside it, so the answers are looked up, not searched. */
function printedOn(page: PdfPage): (t: TextPiece) => boolean {
  const places = new Map<string, TextPiece[]>();
  for (const t of page.text) places.set(t.str, [...(places.get(t.str) ?? []), t]);
  return (t) => places.get(t.str)?.some((o) => Math.abs(o.x - t.x) < 2 && Math.abs(o.y - t.y) < 2) ?? false;
}

/** Two pages of one form: a slip printed twice, or one receipt for each child. Their labels are the same and are kept on both. */
function sameForm(page: PdfPage, other: PdfPage, printed: (t: TextPiece) => boolean): boolean {
  const own = page.text.filter((t) => t.str.trim() !== "" && !PAGE_NUMBER.test(t.str.trim()));
  // Between the letterhead and the footer, where two pages of one letter differ.
  const differ = own.filter((t) => !printed(t)).map((t) => t.y);
  const body = own.filter((t) => t.y >= Math.min(...differ) - 2 && t.y <= Math.max(...differ) + 2);
  if (body.length === 0 || body.filter(printed).length > body.length * 0.6) return true;
  // "Name:" is the same and "Aarav" beside it is not, on two lines or more.
  const label = (str: string) => /^[^:]{2,40}:(?=\s*\S)/.exec(str.trim())?.[0];
  const labels = new Set(other.text.flatMap((t) => (label(t.str) ? [`${label(t.str)} ${Math.round(t.x)} ${Math.round(t.y)}`] : [])));
  const lines = new Map<number, { same: boolean; other: boolean }>();
  for (const t of own) {
    const line = lines.get(Math.round(t.y)) ?? { same: false, other: false };
    if (printed(t)) line.same = true;
    else line.other = true;
    if (label(t.str) && !printed(t) && labels.has(`${label(t.str)} ${Math.round(t.x)} ${Math.round(t.y)}`)) line.same = true;
    lines.set(Math.round(t.y), line);
  }
  return [...lines.values()].filter((l) => l.same && l.other).length >= 2;
}

/** The same words, picture or line at the same place on the page before: a letterhead or footer printed on every page. */
function repeated(page: PdfPage, before: PdfPage | null, after: PdfPage | null) {
  const beside = (other: PdfPage | null) => {
    if (!other) return null;
    const printed = printedOn(other);
    return sameForm(page, other, printed) ? null : { other, printed };
  };
  const [head, foot] = [page.height * 0.2, page.height * 0.88];
  const [first, last] = [beside(before), beside(after)];
  // The top is kept on the first page it stands on, the foot on the last.
  const from = (y: number) => (y < head ? first : y > foot ? last : null);
  return {
    words: (t: TextPiece) => from(t.y)?.printed(t) ?? false,
    other: (y: number, same: (other: PdfPage) => boolean) => {
      const found = from(y);
      return found !== null && same(found.other);
    },
  };
}

function pageOf(page: PdfPage, before: PdfPage | null, after: PdfPage | null, pictures: PictureToCut[]): { pieces: Piece[]; leftOut: number; partly: boolean; loose: TextPiece[] } {
  const again = repeated(page, before, after);
  let partly = false;
  const flat = joinRules(page.rules, true);
  const { grids, boxes, loose } = gridsOf(flat, joinRules(page.rules, false), page.width * page.height);
  const gridAt = (x: number, y: number) => grids.find((g) => inside(g, x, y));

  // A level line right under words underlines them; one beside words is a blank to write on; a long one alone divides.
  const text: TextPiece[] = [];
  const dividers: number[] = [];
  const blanks: TextPiece[] = [];
  const lined = new Map<TextPiece, Rule>();
  for (const r of loose) {
    const over = page.text.filter((t) => t.str.trim() && r.y1 - t.y >= -0.5 && r.y1 - t.y <= 0.35 * t.size && Math.min(right(t), r.x2) - Math.max(t.x, r.x1) > t.w * 0.6);
    const reach = over.length > 0 ? Math.max(...over.map(right)) - Math.min(...over.map((t) => t.x)) : 0;
    if (over.length > 0 && r.x2 - r.x1 <= reach * 1.1 + 6) {
      for (const t of over) lined.set(t, r);
      continue;
    }
    if (over.length > 0) continue;
    // A line through the middle of words strikes them out, which a Rahat document has no way to show.
    if (page.text.some((t) => t.str.trim() && t.y - r.y1 > 0.12 * t.size && t.y - r.y1 < 0.6 * t.size && Math.min(right(t), r.x2) - Math.max(t.x, r.x1) > Math.min(t.w, r.x2 - r.x1) * 0.5)) {
      partly = true;
      continue;
    }
    const beside = page.text.find((t) => t.str.trim() && Math.abs(r.y1 - t.y) <= 0.4 * t.size && !gridAt(t.x, t.y));
    if (beside) blanks.push({ ...beside, bold: false, italic: false, str: "_".repeat(Math.max(3, Math.round((r.x2 - r.x1) / (beside.size * 0.5)))), x: r.x1, w: r.x2 - r.x1 });
    // Lines of one length, one under the other, are a table's drawn without its sides.
    else if (r.x2 - r.x1 > page.width * 0.5 && loose.filter((o) => Math.abs(o.x1 - r.x1) < 3 && Math.abs(o.x2 - r.x2) < 3).length < 3) {
      if (!again.other(r.y1, (o) => o.rules.some((q) => level(q) && Math.abs(q.y1 - r.y1) < 2))) dividers.push(r.y1);
    }
  }
  const repeats = again.words;
  for (const t of page.text) {
    const words = t.str.trim();
    if (words === "") continue;
    const table = gridAt(t.x + Math.min(t.w, 4) / 2, t.y - t.size * 0.3);
    if (!table) {
      if ((t.y < page.height * 0.1 || t.y > page.height * 0.9) && isPageNumber(page, t, repeats, [before, after])) continue;
      if (repeats(t)) continue;
    }
    text.push({ ...t, ...(lined.has(t) ? { underline: true } : {}) });
  }
  text.push(...blanks);
  for (const b of boxes) {
    const middle = b.y + b.h / 2;
    const ticks = text.filter((t) => inside(b, t.x + t.w / 2, t.y - t.size * 0.3));
    if (ticks.some((t) => !TICK.test(t.str.trim()))) continue;
    const beside = text.filter((t) => !ticks.includes(t) && middle < t.y + 0.1 * t.size && middle > t.y - t.size).sort((p, q) => Math.abs(p.x - b.x) - Math.abs(q.x - b.x))[0];
    for (const t of ticks) text.splice(text.indexOf(t), 1);
    text.push({ str: ticks.length > 0 ? "☑" : "☐", x: b.x, w: b.w, y: beside?.y ?? b.y + b.h, size: beside?.size ?? b.h, bold: false, italic: false });
  }
  for (const d of page.dots) {
    const middle = d.y + d.h / 2;
    const line = text.filter((t) => middle < t.y + 0.05 * t.size && middle > t.y - 0.75 * t.size);
    const next = line.find((t) => t.x >= d.x + d.w - 1 && t.x - d.x - d.w < 2.5 * t.size);
    // With words before it, it is not a bullet.
    if (next && !line.some((t) => t.x < d.x && d.x - right(t) < 3 * t.size)) text.push({ ...next, str: "•", x: d.x, w: d.w, bold: false, italic: false, underline: false });
  }

  let leftOut = 0;
  const spots: Spot[] = [];
  for (const s of page.pictures) {
    const words = text.filter((t) => inside(s, t.x + t.w / 2, t.y - t.size * 0.3));
    // Words printed over a picture: it is a background, and stays in the file.
    if (words.some((t) => lettersIn(t.str) > 0)) leftOut += 1;
    else if (!again.other(s.y, (o) => o.pictures.some((q) => Math.abs(q.x - s.x) < 2 && Math.abs(q.y - s.y) < 2 && Math.abs(q.w - s.w) < 2))) spots.push(s);
  }
  const picture = (s: Spot): Piece => {
    const block: Block = { type: "image", attrs: { alt: "", width: Math.max(16, Math.min(PAGE_PIXELS, Math.round((s.w * 96) / 72))) } };
    pictures.push({ page: page.number, spot: s, whole: false, block });
    return { kind: "block", block };
  };

  const elements: Element[] = dividers.map((y) => ({ top: y, bottom: y, blocks: [{ kind: "block", block: { type: "horizontalRule" } }] }));
  const outside = text.filter((t) => !gridAt(t.x + Math.min(t.w, 4) / 2, t.y - t.size * 0.3));
  for (const s of spots.filter((x) => !gridAt(x.x + x.w / 2, x.y + x.h / 2))) {
    // A crest beside the school's name comes before the whole of it, never between its lines.
    const beside = outside.filter((t) => t.y > s.y && t.y - t.size < s.y + s.h).map((t) => t.y - t.size - 1);
    elements.push({ top: Math.min(s.y, ...beside), bottom: s.y + s.h, blocks: [picture(s)] });
  }
  for (const g of grids) {
    const own = text.filter((t) => gridAt(t.x + Math.min(t.w, 4) / 2, t.y - t.size * 0.3) === g).flatMap((t) => cutAt(t, cutsFor(g, t)));
    // Each piece goes to the cell its middle stands in; words that run out past the table's edge, to the one they start in.
    const cellFor = (t: TextPiece) => {
      const y = t.y - t.size * 0.3;
      return g.cells.find((c) => inside(c.spot, t.x + t.w / 2, y)) ?? g.cells.find((c) => inside(c.spot, t.x + Math.min(t.w, 4) / 2, y));
    };
    const heldBy = new Map<Cell | undefined, TextPiece[]>();
    for (const t of own) heldBy.set(cellFor(t), [...(heldBy.get(cellFor(t)) ?? []), t]);
    const pixels = (a: number, b: number) => Math.max(16, Math.round(((b - a) / g.w) * PAGE_PIXELS));
    const rows = g.ys.slice(1).map((_, r): Block => ({
      type: "tableRow",
      content: g.cells
        .filter((c) => c.row === r)
        .sort((a, b) => a.col - b.col)
        .map((c): Block => {
          const held = heldBy.get(c) ?? [];
          // A heading printed upright is laid level under what the cell already holds.
          const turned = page.upright.filter((u) => inside(c.spot, u.spot.x + u.spot.w / 2, u.spot.y + u.spot.h / 2)).sort((a, b) => a.spot.x - b.spot.x);
          if (turned.length > 0) {
            const { size } = turned[0]!;
            held.push({ str: turned.map((u) => u.str.trim()).join(" "), x: c.spot.x + 4, y: Math.max(c.spot.y, ...held.map((t) => t.y)) + size, w: c.spot.w - 8, size, bold: false, italic: false });
          }
          const seen = spots.filter((s) => inside(c.spot, s.x + s.w / 2, s.y + s.h / 2)).map((s): Element => ({ top: s.y, bottom: s.y + s.h, blocks: [picture(s)] }));
          const edge = { x: Math.min(c.spot.x + 4, ...held.map((t) => t.x)), right: Math.max(c.spot.x + c.spot.w - 4, ...held.map(right)) };
          return {
            type: "tableCell",
            attrs: { colspan: c.cols, rowspan: c.rows, colwidth: Array.from({ length: c.cols }, (_, k) => pixels(g.xs[c.col + k]!, g.xs[c.col + k + 1]!)) },
            content: toBlocks(flow(held, edge, seen), 0),
          };
        }),
    }));
    // A row every cell of which began above it holds none of its own, which a table cannot keep.
    const kept = rows.filter((r) => r.content!.length > 0);
    // A joined cell is as many rows shorter as it crossed of those.
    if (kept.length < rows.length) rows.forEach((r, n) => r.content!.forEach((c) => (c.attrs = { ...c.attrs, rowspan: rows.slice(n, n + Number(c.attrs!.rowspan)).filter((x) => x.content!.length > 0).length })));
    elements.push({ top: g.y, bottom: g.y + g.h, blocks: [{ kind: "block", block: { type: "table", content: kept } }] });
  }
  const left = Math.min(page.width * 0.25, ...outside.map((t) => t.x), ...grids.map((g) => g.x));
  const area = { x: left, right: Math.max(page.width - left, ...outside.map(right), ...grids.map((g) => g.x + g.w)) };
  if (page.upright.some((u) => !gridAt(u.spot.x + u.spot.w / 2, u.spot.y + u.spot.h / 2))) partly = true;
  return { pieces: flow(outside, area, elements), leftOut, partly, loose: outside };
}

/**
 * "Page 2" or "2 of 3", or a number with nothing beside it but what every page
 * repeats that goes up from page to page. Any other lone number (a total, a
 * year) is part of the text.
 */
function isPageNumber(page: PdfPage, t: TextPiece, repeats: (t: TextPiece) => boolean, others: (PdfPage | null)[]): boolean {
  const row = page.text.filter((o) => o.str.trim() !== "" && Math.abs(o.y - t.y) < 2).sort((a, b) => a.x - b.x);
  let [from, to] = [row.indexOf(t), row.indexOf(t)];
  while (from > 0 && row[from]!.x - right(row[from - 1]!) < 2 * t.size) from -= 1;
  while (to < row.length - 1 && row[to + 1]!.x - right(row[to]!) < 2 * t.size) to += 1;
  const own = row.slice(from, to + 1);
  const words = own.map((o) => o.str.trim()).join(" ");
  const found = PAGE_NUMBER.exec(words);
  if (!found) return false;
  if (/page/i.test(words)) return true;
  if (!row.every((o) => own.includes(o) || repeats(o))) return false;
  const number = Number(found[2]);
  const counts = (other: PdfPage | null) =>
    other?.text.some((o) => Math.abs(o.y - t.y) < 3 && Number(PAGE_NUMBER.exec(o.str.trim())?.[2] ?? NaN) - number === other.number - page.number) ?? false;
  return /of/i.test(words) || (number === 1 && page.number === 1) || others.some(counts);
}

/** The upright borders of the table at the height of this piece. */
const cutsFor = (g: Grid, t: TextPiece) =>
  g.cells.filter((c) => t.y - t.size * 0.3 >= c.spot.y && t.y - t.size * 0.3 <= c.spot.y + c.spot.h && c.col > 0).map((c) => c.spot.x).sort((a, b) => a - b);

// ── The whole file ────────────────────────────────────────────────────────

export function layoutOf(read: PdfPage[]): PdfLayout {
  const pages = read.map((p) => ({ ...p, text: p.text.map((t) => ({ ...t, str: plain(t.str) })) }));
  const kinds = pages.map(kindOf);
  const readable = (k: Kind) => k === "words" || k === "both" || k === "scanner";
  // Past this point a character that is not writing goes: the database keeps no empty character, and one that turns text round could make a line read as another.
  const partly = new Set(pages.flatMap((p) => (p.text.some((t) => /[\u0000-\u0008\uFFFD\uE000-\uF8FF]/.test(t.str)) ? [p.number] : [])));
  for (const p of pages) for (const t of p.text) t.str = t.str.replace(NOT_WRITING, "").toWellFormed();
  const loose: TextPiece[] = [];
  const pictures: PictureToCut[] = [];
  const pieces: Piece[] = [];
  let picturesLeftOut = 0;
  pages.forEach((page, i) => {
    const kind = kinds[i]!;
    if (kind === "blank") return;
    const wholePage = () => {
      const block: Block = { type: "image", attrs: { alt: `Page ${page.number} of the PDF`, width: PAGE_PIXELS } };
      pictures.push({ page: page.number, spot: { x: 0, y: 0, w: page.width, h: page.height }, whole: true, block });
      pieces.push({ kind: "block", block });
    };
    if (!readable(kind)) return wholePage();
    // A scanner's own picture of the page stays in the file; its words come across.
    const own = kind === "scanner" ? { ...page, pictures: [], rules: [] } : kind === "both" ? { ...page, pictures: [] } : page;
    // A scan between two pages of words does not make the letterhead new again.
    const before = pages.findLast((_, n) => n < i && readable(kinds[n]!)) ?? null;
    const after = pages.find((_, n) => n > i && readable(kinds[n]!)) ?? null;
    const made = pageOf(own, before, after, pictures);
    loose.push(...made.loose);
    if (made.partly) partly.add(page.number);
    picturesLeftOut += made.leftOut;
    const last = pieces[pieces.length - 1];
    const first = made.pieces[0];
    if (last?.kind === "paragraph" && first?.kind === "paragraph" && continues(last, first)) {
      last.runs.push(...first.runs.map((r, k) => (k === 0 ? { ...r, str: ` ${r.str}` } : r)));
      Object.assign(last, { last: first.last, full: first.full });
      made.pieces.shift();
    }
    if (last?.kind === "block" && first?.kind === "block" && carriesOn(last.block, first.block)) {
      // The heading rows printed again on the new page are kept once: one, or two when a heading stands over others.
      const [top, rows] = [last.block.content!, first.block.content!];
      const deep = Math.max(...top[0]!.content!.map((c) => Number(c.attrs?.rowspan ?? 1)));
      const again = JSON.stringify(rows.slice(0, deep)) === JSON.stringify(top.slice(0, deep));
      top.push(...(again ? rows.slice(deep) : rows));
      made.pieces.shift();
    }
    pieces.push(...made.pieces);
    if (kind === "both") wholePage();
  });
  // The size of the words themselves: a large table is often in smaller print, and must not make headings of ordinary words.
  const usualSize = commonSize(loose.reduce((n, t) => n + lettersIn(t.str), 0) >= 60 ? loose : pages.flatMap((p, i) => (readable(kinds[i]!) ? p.text : [])));
  const named = (kind: Kind) => pages.flatMap((p, i) => (kinds[i] === kind ? [p.number] : []));
  return { blocks: toBlocks(pieces, usualSize), pictures, scans: named("scan"), scrambled: named("scrambled"), overPicture: named("both"), scannerWords: pages.flatMap((p, i) => (readable(kinds[i]!) && p.hiddenWords !== "none" ? [p.number] : [])), partly: [...partly].filter((n) => readable(kinds[pages.findIndex((p) => p.number === n)]!)).sort((a, b) => a - b), picturesLeftOut };
}

/** A table that runs on over the page: the next page opens with one whose columns are as wide. */
function carriesOn(a: Block, b: Block): boolean {
  if (a.type !== "table" || b.type !== "table") return false;
  const widths = (t: Block) => (t.content ?? []).map((row) => (row.content ?? []).flatMap((c) => (c.attrs?.colwidth as number[] | null) ?? [])).sort((p, q) => q.length - p.length)[0] ?? [];
  const [one, two] = [widths(a), widths(b)];
  return one.length > 0 && one.length === two.length && one.every((w, i) => Math.abs(w - two[i]!) <= 6);
}

/** A paragraph that runs on over the page: its last line was full and stopped mid-sentence. */
function continues(a: Paragraph, b: Paragraph): boolean {
  return a.full && !b.marker && !a.align && !b.align && Math.abs(a.size - b.size) < 1 && !/[.:!?।]\s*$/.test(a.runs.map((r) => r.str).join("")) && /^\s*\p{Ll}/u.test(b.runs.map((r) => r.str).join(""));
}
