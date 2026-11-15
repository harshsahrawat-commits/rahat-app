/**
 * A Rahat document as a Word file, for the ".docx" download (the documents'
 * core, pull request 5; docs/documents-plan.md, "Making files"), written with
 * the MIT `docx` package, pinned in package.json. Read straight from Rahat's
 * own JSON, so it needs nothing of the editor.
 *
 * What survives: headings (as Word's own Heading 1 to 3, so Word's outline
 * and contents work), paragraphs with their alignment, bold, italic and
 * underline, line breaks, bulleted and numbered lists with their nesting
 * (each numbered list counting from its own start), tables with merged cells,
 * column widths and shaded header cells, pictures at their size, dividers and
 * page breaks. A field chip is its label in square brackets, as the PDF
 * prints it. The letterhead is the school's (pull request 7;
 * lib/documents/look.ts), laid out as on the page: centred lines, or a
 * borderless table with the logos beside the words, with the rule beneath.
 * The issue footer's place leaves nothing until pull request 10. A signature
 * place is an empty place the size of a stamp with its dotted line, aligned
 * as on the page, so the letter is signed there in ink.
 *
 * The page is A4 with 20 mm margins and the text 12 pt, as on screen. Fonts
 * are named, not embedded: the real font the twin resembles (Times New Roman
 * for Tinos), so the file opens in it on a school's PC, and Mangal for Hindi
 * (decision 12).
 */

import sharp from "sharp";
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  LineRuleType,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableBorders,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type ILevelsOptions,
  type IRunOptions,
  type ParagraphChild,
} from "docx";
import { DOCUMENT_FONTS, WORD_DEVANAGARI, type DocumentFont } from "../fonts";
import { LETTERHEAD_SIZES, type LetterheadView } from "../look";
import { SIGNATURES_PAGE } from "../signing/sizes";
import { PAGE } from "./page";

type Node = { type?: unknown; text?: unknown; attrs?: Record<string, unknown>; content?: unknown; marks?: { type?: unknown }[] };
type Block = Paragraph | Table;

const kids = (n: Node): Node[] => (Array.isArray(n.content) ? (n.content as Node[]) : []);

// Word measures in twentieths of a point ("twips"); a CSS pixel is 15 of them.
const TWIPS_PER_PX = 15;
const MM = 56.7;
const A4 = { width: 11906, height: 16838 };
const MARGIN = Math.round(20 * MM);
const TEXT_WIDTH = A4.width - 2 * MARGIN;
const TEXT_WIDTH_PX = Math.floor(TEXT_WIDTH / TWIPS_PER_PX);
// Sizes in half-points.
const pt = (v: string) => Math.round(parseFloat(v) * 2);

const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED } as const;
const HEADING = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3 } as const;
const BULLETS = ["•", "◦", "▪"];
const LIST_INDENT = 400;
const LIST_HANG = 280;
const THIN = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
// 0.8 em of 12 pt, in twips.
const TABLE_GAP = Math.round(parseFloat(PAGE.fontSize) * 0.8 * 20);

/** What one conversion has seen: the numbered lists' starts, and a counter to tell lists apart; and the school's letterhead. */
type Work = { starts: Set<number>; lists: number; letterhead: LetterheadView | null };

function align(n: Node) {
  const a = n.attrs?.textAlign;
  return typeof a === "string" && a in ALIGN ? ALIGN[a as keyof typeof ALIGN] : undefined;
}

function runs(n: Node, extra: Partial<IRunOptions> = {}): ParagraphChild[] {
  return kids(n).map((k) => {
    const marks = new Set((k.marks ?? []).map((m) => m.type));
    const style: IRunOptions = {
      ...extra,
      ...(marks.has("bold") ? { bold: true } : {}),
      ...(marks.has("italic") ? { italics: true } : {}),
      ...(marks.has("underline") ? { underline: {} } : {}),
    };
    if (k.type === "hardBreak") return new TextRun({ ...style, break: 1 });
    if (k.type === "field") return new TextRun({ ...style, text: `[${String(k.attrs?.label || k.attrs?.key || "")}]` });
    return new TextRun({ ...style, text: typeof k.text === "string" ? k.text : "" });
  });
}

async function picture(n: Node): Promise<Paragraph | null> {
  const src = typeof n.attrs?.src === "string" ? n.attrs.src : "";
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(src);
  if (!m) return null;
  let data: Buffer = Buffer.from(m[2]!, "base64");
  const type: "png" | "jpg" = m[1] === "jpeg" ? "jpg" : "png";
  // Word reads no WebP, so a WebP picture goes in as a PNG.
  if (m[1] === "webp") data = await sharp(data).png().toBuffer();
  const meta = await sharp(data).metadata();
  if (!meta.width || !meta.height) return null;
  const asked = Number.isInteger(n.attrs?.width) ? (n.attrs!.width as number) : meta.width;
  const width = Math.min(asked, TEXT_WIDTH_PX);
  const height = Math.round((meta.height * width) / meta.width);
  const alt = typeof n.attrs?.alt === "string" ? n.attrs.alt : "";
  return new Paragraph({
    spacing: { before: 96, after: 96 },
    children: [new ImageRun({ type, data, transformation: { width, height }, altText: { name: alt || "Picture", description: alt, title: alt } })],
  });
}

// A millimetre in CSS pixels, which Word's pictures are measured in here.
const MM_PX = 96 / 25.4;

/** A logo as a picture in the letterhead, no larger than the page draws it (LETTERHEAD_CSS). */
async function logoRun(src: string | null, box: { width: number; height: number }, alt: string): Promise<ImageRun | null> {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(src ?? "");
  if (!m) return null;
  let data: Buffer = Buffer.from(m[2]!, "base64");
  if (m[1] === "webp") data = await sharp(data).png().toBuffer();
  const meta = await sharp(data).metadata();
  if (!meta.width || !meta.height) return null;
  const scale = Math.min(box.width / meta.width, box.height / meta.height, 1);
  return new ImageRun({
    type: m[1] === "jpeg" ? "jpg" : "png",
    data,
    transformation: { width: Math.max(1, Math.round(meta.width * scale)), height: Math.max(1, Math.round(meta.height * scale)) },
    altText: { name: alt, description: alt, title: alt },
  });
}

/** The letterhead's name and lines, aligned as the layout has them. */
function letterheadWords(view: LetterheadView, alignment: (typeof AlignmentType)[keyof typeof AlignmentType]): Paragraph[] {
  return [
    new Paragraph({ alignment, spacing: { before: 0, after: 0 }, children: [new TextRun({ text: view.name, bold: true, size: pt(LETTERHEAD_SIZES.name) })] }),
    ...view.lines.map(
      (line) => new Paragraph({ alignment, spacing: { before: Math.round(MM), after: 0 }, children: [new TextRun({ text: line, size: pt(LETTERHEAD_SIZES.line) })] }),
    ),
  ];
}

/** The school's letterhead, as the page lays it out, with its rule beneath. */
async function letterhead(view: LetterheadView | null): Promise<Block[]> {
  if (!view) return [];
  const side = { width: LETTERHEAD_SIZES.sideLogoWidthMm * MM_PX, height: LETTERHEAD_SIZES.logoHeightMm * MM_PX };
  const rule = new Paragraph({
    border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: "000000", space: 4 } },
    spacing: { before: 0, after: Math.round(6 * MM), line: 40, lineRule: LineRuleType.EXACT },
  });
  if (view.preset === "centred") {
    const logo = await logoRun(view.logo, { width: LETTERHEAD_SIZES.centredLogoWidthMm * MM_PX, height: side.height }, "The school's logo");
    return [
      ...(logo ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: Math.round(2 * MM) }, children: [logo] })] : []),
      ...letterheadWords(view, AlignmentType.CENTER),
      rule,
    ];
  }
  const sideWidth = Math.round(LETTERHEAD_SIZES.sideLogoWidthMm * MM);
  const logoCell = async (src: string | null, alt: string) => {
    const run = await logoRun(src, side, alt);
    return new TableCell({
      width: { size: sideWidth, type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 }, children: run ? [run] : [] })],
    });
  };
  const two = view.preset === "two_logos";
  if (!two && !view.logo) return [...letterheadWords(view, AlignmentType.LEFT), rule];
  const middle = TEXT_WIDTH - (two ? 2 : 1) * sideWidth;
  const words = new TableCell({
    width: { size: middle, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    margins: { left: 120, right: 120 },
    children: letterheadWords(view, two ? AlignmentType.CENTER : AlignmentType.LEFT),
  });
  const cells = two
    ? [await logoCell(view.boardLogo, "The board's logo"), words, await logoCell(view.logo, "The school's logo")]
    : [await logoCell(view.logo, "The school's logo"), words];
  return [
    new Table({
      rows: [new TableRow({ children: cells, cantSplit: true })],
      columnWidths: two ? [sideWidth, middle, sideWidth] : [sideWidth, middle],
      width: { size: TEXT_WIDTH, type: WidthType.DXA },
      // Fixed, so a viewer that sizes columns by their content (Apple's Quick
      // Look) keeps an empty logo cell's width rather than squeezing the row.
      layout: TableLayoutType.FIXED,
      borders: TableBorders.NONE,
    }),
    rule,
  ];
}

async function list(n: Node, level: number, w: Work, extra: Partial<IRunOptions>): Promise<Block[]> {
  const ordered = n.type === "orderedList";
  const start = Number.isInteger(n.attrs?.start) ? (n.attrs!.start as number) : 1;
  if (ordered) w.starts.add(start);
  const reference = ordered ? `numbered-${start}` : "bullets";
  const instance = ++w.lists;
  const out: Block[] = [];
  for (const item of kids(n)) {
    let first = true;
    for (const b of kids(item)) {
      if (b.type === "bulletList" || b.type === "orderedList") {
        out.push(...(await list(b, level + 1, w, extra)));
        continue;
      }
      if (b.type === "paragraph" || b.type === "heading") {
        out.push(
          new Paragraph({
            children: runs(b, extra),
            alignment: align(b),
            spacing: { after: 48 },
            ...(first
              ? { numbering: { reference, level, instance } }
              : { indent: { left: LIST_INDENT * (level + 1), hanging: 0 } }),
          }),
        );
        first = false;
        continue;
      }
      out.push(...(await block(b, w, extra)));
    }
  }
  return out;
}

async function table(n: Node, w: Work): Promise<Table> {
  const rows = kids(n);
  const firstRow = rows[0] ? kids(rows[0]) : [];
  // The table's columns: the first row's cells, a merged cell counting for each column it spans.
  const widths: (number | null)[] = [];
  for (const c of firstRow) {
    const span = Number.isInteger(c.attrs?.colspan) ? (c.attrs!.colspan as number) : 1;
    const cw = Array.isArray(c.attrs?.colwidth) ? (c.attrs!.colwidth as (number | null)[]) : [];
    for (let i = 0; i < span; i++) widths.push(typeof cw[i] === "number" ? (cw[i] as number) * TWIPS_PER_PX : null);
  }
  const fixed = widths.reduce<number>((s, v) => s + (v ?? 0), 0);
  const open = widths.filter((v) => v === null).length;
  const share = open ? Math.max(Math.floor((TEXT_WIDTH - fixed) / open), 300) : 0;
  const columnWidths = widths.map((v) => v ?? share);

  const out: TableRow[] = [];
  // The table's leading rows of header cells are marked as Word's header rows: Word repeats them on
  // each page, and a reader of the file (Rahat's own, on upload) knows them as headers again.
  let leading = true;
  for (const row of rows) {
    const cells: TableCell[] = [];
    const allHeader = kids(row).length > 0 && kids(row).every((c) => c.type === "tableHeader");
    leading = leading && allHeader;
    for (const c of kids(row)) {
      const header = c.type === "tableHeader";
      const children: Block[] = [];
      for (const b of kids(c)) children.push(...(await block(b, w, header ? { bold: true } : {}, { cell: true })));
      cells.push(
        new TableCell({
          children: children.length ? children : [new Paragraph("")],
          columnSpan: Number.isInteger(c.attrs?.colspan) ? (c.attrs!.colspan as number) : 1,
          rowSpan: Number.isInteger(c.attrs?.rowspan) ? (c.attrs!.rowspan as number) : 1,
          margins: { top: 60, bottom: 60, left: 90, right: 90 },
          borders: { top: THIN, bottom: THIN, left: THIN, right: THIN },
          ...(header ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: PAGE.headerCell.slice(1) } } : {}),
        }),
      );
    }
    out.push(new TableRow({ children: cells, cantSplit: true, ...(leading ? { tableHeader: true } : {}) }));
  }
  return new Table({ rows: out, columnWidths, width: { size: TEXT_WIDTH, type: WidthType.DXA } });
}

async function block(n: Node, w: Work, extra: Partial<IRunOptions> = {}, where: { cell?: boolean } = {}): Promise<Block[]> {
  switch (n.type) {
    case "paragraph":
      return [new Paragraph({ children: runs(n, extra), alignment: align(n), ...(where.cell ? { spacing: { after: 0 } } : {}) })];
    case "heading": {
      const level = n.attrs?.level === 1 || n.attrs?.level === 2 || n.attrs?.level === 3 ? n.attrs.level : 2;
      return [new Paragraph({ children: runs(n, extra), alignment: align(n), heading: HEADING[level] })];
    }
    case "bulletList":
    case "orderedList":
      return list(n, 0, w, extra);
    case "table":
      // A table has no space below it in Word; a short empty line gives it the
      // 0.8 em the page leaves under a table.
      return [await table(n, w), new Paragraph({ spacing: { before: 0, after: 0, line: TABLE_GAP, lineRule: LineRuleType.EXACT } })];
    case "image": {
      const p = await picture(n);
      return p ? [p] : [];
    }
    case "horizontalRule":
      return [new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "000000", space: 1 } }, spacing: { before: 240, after: 240 } })];
    case "pageBreak":
      return [new Paragraph({ children: [new PageBreak()] })];
    case "letterhead":
      return letterhead(w.letterhead);
    case "signaturePlace":
      return [signaturePlace(n, where.cell === true)];
    default:
      return [];
  }
}

/**
 * A signature place: an empty paragraph as wide as a stamp (indented in from
 * the side away from its alignment) and as tall as a stamp's mark, with the
 * dotted line under it, and the rest of a stamp's height left below. In a
 * table cell, narrower than a stamp, it takes the cell's width, as on the page.
 */
function signaturePlace(n: Node, inCell: boolean): Paragraph {
  const s = SIGNATURES_PAGE;
  const spare = TEXT_WIDTH - s.stampWidth * 20;
  const a = n.attrs?.textAlign;
  const indent = inCell ? {} : a === "right" ? { left: spare } : a === "center" ? { left: spare / 2, right: spare / 2 } : { right: spare };
  return new Paragraph({
    indent,
    spacing: { before: 120, after: (s.stampHeight - s.stampRule) * 20, line: s.stampRule * 20, lineRule: LineRuleType.EXACT },
    border: { bottom: { style: BorderStyle.DOTTED, size: 4, color: "999999", space: 0 } },
    keepLines: true,
  });
}

function bulletLevels(): ILevelsOptions[] {
  return Array.from({ length: 9 }, (_, level) => ({
    level,
    format: LevelFormat.BULLET,
    text: BULLETS[level % BULLETS.length]!,
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: LIST_INDENT * (level + 1), hanging: LIST_HANG } } },
  }));
}

function numberLevels(start: number): ILevelsOptions[] {
  return Array.from({ length: 9 }, (_, level) => ({
    level,
    format: LevelFormat.DECIMAL,
    text: `%${level + 1}.`,
    start: level === 0 ? start : 1,
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: LIST_INDENT * (level + 1), hanging: LIST_HANG } } },
  }));
}

/** The document as a Word file, with the school's letterhead where the document places it. */
export async function documentWord(d: { title: string; body: unknown; font: DocumentFont; letterhead?: LetterheadView | null }): Promise<Buffer> {
  const w: Work = { starts: new Set([1]), lists: 0, letterhead: d.letterhead ?? null };
  const children: Block[] = [];
  if (typeof d.body === "object" && d.body !== null && (d.body as Node).type === "doc") {
    for (const b of kids(d.body as Node)) children.push(...(await block(b, w)));
  }
  const name = DOCUMENT_FONTS[d.font].looksLike;
  const font = { ascii: name, hAnsi: name, eastAsia: name, cs: WORD_DEVANAGARI };
  const heading = (id: string, label: string, size: string) => ({
    id,
    name: label,
    basedOn: "Normal",
    next: "Normal",
    quickFormat: true,
    run: { font, size: pt(size), bold: true, color: "000000" },
    paragraph: { spacing: { before: Math.round(parseFloat(size) * 0.9 * 20), after: Math.round(parseFloat(size) * 0.4 * 20) }, keepNext: true },
  });
  const doc = new Document({
    title: d.title,
    creator: "Rahat",
    styles: {
      default: {
        document: {
          run: { font, size: pt(PAGE.fontSize), color: "000000" },
          paragraph: {
            spacing: { after: Math.round(parseFloat(PAGE.fontSize) * 0.6 * 20), line: Math.round(parseFloat(PAGE.lineHeight) * 240), lineRule: LineRuleType.AUTO },
          },
        },
      },
      paragraphStyles: [heading("Heading1", "Heading 1", PAGE.h1), heading("Heading2", "Heading 2", PAGE.h2), heading("Heading3", "Heading 3", PAGE.h3)],
    },
    numbering: {
      config: [
        { reference: "bullets", levels: bulletLevels() },
        ...[...w.starts].map((start) => ({ reference: `numbered-${start}`, levels: numberLevels(start) })),
      ],
    },
    sections: [
      {
        properties: { page: { size: A4, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN } } },
        children: children.length ? children : [new Paragraph("")],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
