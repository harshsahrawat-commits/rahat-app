/**
 * What "Make document" takes from a PDF (audit F-271; the nine checks agreed
 * on 22 December 2026, and the coordinator's three additions). The PDFs are
 * written by lib/test-utils/pdf-file.ts and read by the same PDF.js the
 * browser uses, in its Node build.
 */

import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import { checkDocumentBody, documentText } from "@/lib/documents/editor/schema";
import { colour, pdfFile, prose, sportsDayCircular, type OnPage } from "@/lib/test-utils/pdf-file";
import { BODY_MAX_BYTES, storedBytes } from "@/lib/documents/rules";
import { testLimit } from "@/lib/test-time";
import { PDF_PAGES_READ, readPdf, type PdfReading, type PdfTools } from "./pdf";
import { layoutOf, type Block, type PdfPage } from "./pdf-layout";

// PDF.js draws with a canvas of its own in Node; a page drawn on another version's canvas ends the process.
const fromPdfjs = createRequire(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
const { createCanvas } = fromPdfjs("@napi-rs/canvas") as { createCanvas: (width: number, height: number) => unknown };

let pdfjs: typeof import("pdfjs-dist");
beforeAll(async () => {
  pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as typeof import("pdfjs-dist");
});

const read = (file: Uint8Array, tools: Partial<PdfTools> = {}): Promise<PdfReading> =>
  readPdf(pdfjs.getDocument({ data: file, verbosity: 0 }), {
    OPS: pdfjs.OPS as unknown as Record<string, number>,
    canvas: (w, h) => createCanvas(w, h) as HTMLCanvasElement,
    ...tools,
  });

async function made(file: Uint8Array) {
  const got = await read(file);
  if (!got.ok) throw new Error(`no document: ${got.problem}`);
  // Every answer must be one the server's own check takes.
  const checked = checkDocumentBody(got.body);
  expect(checked).toMatchObject({ ok: true });
  // And it fits as the database measures it, with every attribute the document's rules fill in.
  if (checked.ok) expect(storedBytes(checked.body)).toBeLessThanOrEqual(BODY_MAX_BYTES);
  return { blocks: got.body.content, report: got.report, text: documentText(got.body) };
}

const wordsOf = (b: Block): string => b.text ?? (b.content ?? []).map(wordsOf).join("");
const everyBlock = (blocks: Block[]): Block[] => blocks.flatMap((b) => [b, ...everyBlock(b.content ?? [])]);
const cellsOf = (table: Block) => table.content!.map((row) => row.content!.map(wordsOf));

const scanned: OnPage = { picture: colour(30, 42, [200, 200, 200]), pixels: [30, 42], x: 0, y: 0, w: 595, h: 842 };
// A speckled page, which a JPEG cannot make small.
const speckled = (): OnPage[] => {
  let seed = 7;
  const picture = new Uint8Array(Array.from({ length: 400 * 560 * 3 }, () => (seed = (seed * 1103515245 + 12345) % 2147483648) % 256));
  return [{ picture, pixels: [400, 560], x: 0, y: 0, w: 595, h: 842 }];
};
const letter = (y: number): OnPage[] => [{ text: "Dear Parents, the school picnic is on Friday.", x: 60, y }];

describe("Mrs Sharma (teacher; Class teacher of 3-A) makes a document from the Sports Day circular", () => {
  it("keeps the heading, whole paragraphs, bold words, the numbered list, the bullets and the logo", async () => {
    const { blocks, report } = await made(sportsDayCircular());
    expect(blocks.map((b) => b.type)).toEqual(["image", "heading", "paragraph", "horizontalRule", "heading", "paragraph", "paragraph", "orderedList", "bulletList", "table", "paragraph"]);
    expect(blocks[0]!.attrs!.src).toMatch(/^data:image\/png;base64,/);
    expect(blocks[1]).toMatchObject({ attrs: { level: 1 }, content: [{ text: "Sunrise Public School" }] });
    expect(blocks[4]).toMatchObject({ attrs: { level: 1, textAlign: "center" }, content: [{ text: "Annual Sports Day" }] });
    expect(wordsOf(blocks[6]!)).toBe(
      "The school will hold its Annual Sports Day on Saturday, 16 January 2027, on the school ground. Every child of Classes 3 to 8 takes part in at least one event, and we hope that you will come and cheer for them from the parents' stand.",
    );
    expect(blocks[6]!.content!.filter((t) => t.marks?.some((m) => m.type === "bold")).map((t) => t.text!.trim())).toEqual(["Annual Sports Day"]);
    expect(blocks[7]).toMatchObject({ attrs: { start: 1 } });
    expect(blocks[7]!.content!.map(wordsOf)).toEqual([
      "Children reach school by 7:45 AM.",
      "Each child carries a water bottle and a light snack, because the canteen stays closed on that day until the prize distribution.",
      "Buses leave at 1:30 PM.",
    ]);
    expect(blocks[8]!.content!.map(wordsOf)).toEqual(["House cap", "Water bottle"]);
    expect(cellsOf(blocks[9]!)).toEqual([
      ["Time", "Event"],
      ["8:15 AM", "March past"],
      ["9:00 AM", "100 metres race"],
    ]);
    expect(report).toEqual({ scans: [], scrambled: [], scannerWords: [], overPicture: [], overPictureLost: [], partly: [], pagesLeftOut: [], picturesLeftOut: 0 });
  });
});

describe("Mr Rao (office) makes a document from the medical form", () => {
  it("keeps the table as a table, with its joined cells, the boxes to tick and what was typed in", async () => {
    const { blocks } = await made(
      pdfFile([
        [
          { text: "Medical form", x: 60, y: 60, size: 20, bold: true },
          { box: [60, 100, 400, 90] },
          { line: [60, 130, 460, 130] },
          { line: [60, 160, 260, 160] },
          { line: [260, 100, 260, 190] },
          { line: [160, 130, 160, 190] },
          { text: "Child's details", x: 66, y: 120, bold: true },
          { text: "For office use", x: 266, y: 120, bold: true },
          { text: "Blood group", x: 66, y: 150 },
          { typed: "B positive", x: 162, y: 135, w: 90, h: 20 },
          { text: "Allergies", x: 66, y: 180 },
          { box: [60, 220, 10, 10] },
          { text: "The school may give first aid.", x: 78, y: 229 },
        ],
      ]),
    );
    const table = blocks.find((b) => b.type === "table")!;
    expect(table.content!.map((row) => row.content!.map((c) => [wordsOf(c), c.attrs!.colspan, c.attrs!.rowspan]))).toEqual([
      [["Child's details", 2, 1], ["For office use", 1, 1]],
      [["Blood group", 1, 1], ["B positive", 1, 1], ["", 1, 2]],
      [["Allergies", 1, 1], ["", 1, 1]],
    ]);
    expect(wordsOf(blocks[blocks.length - 1]!)).toBe("☐ The school may give first aid.");
  });

  it("keeps a table without lines as a table, and one that runs over two pages as one", async () => {
    const marks = await made(
      pdfFile([
        [["Name", "English", "Maths"], ["Aarav", "78", "91"], ["Diya", "84", "69"]].flatMap((row, r) => row.map((text, c): OnPage => ({ text, x: 60 + c * 150, y: 100 + r * 20 }))),
      ]),
    );
    expect(marks.blocks.map((b) => b.type)).toEqual(["table"]);
    expect(cellsOf(marks.blocks[0]!)).toEqual([["Name", "English", "Maths"], ["Aarav", "78", "91"], ["Diya", "84", "69"]]);

    const part = (rows: string[][]): OnPage[] => [
      ...rows.flatMap((row, r) => row.map((text, c): OnPage => ({ text, x: 66 + c * 200, y: 318 + r * 25 }))),
      ...[...rows, []].map((_, r): OnPage => ({ line: [60, 300 + r * 25, 460, 300 + r * 25] })),
      ...[60, 260, 460].map((x): OnPage => ({ line: [x, 300, x, 300 + rows.length * 25] })),
    ];
    const long = await made(pdfFile([part([["Stop", "Time"], ["Dwarka", "7:05"]]), part([["Stop", "Time"], ["Palam", "7:20"]])]));
    expect(long.blocks.map((b) => b.type)).toEqual(["table"]);
    expect(cellsOf(long.blocks[0]!)).toEqual([["Stop", "Time"], ["Dwarka", "7:05"], ["Palam", "7:20"]]);
  });
});

describe("pages that cannot be read as words", () => {
  it("makes no document from a PDF that is only a scan, also when the scanning app signs the page", async () => {
    expect(await read(pdfFile([[scanned]]))).toEqual({ ok: false, problem: "scan" });
    expect(await read(pdfFile([[scanned, { text: "Scanned with CamScanner", x: 420, y: 830, size: 8 }]]))).toEqual({ ok: false, problem: "scan" });
  });

  it("brings only page 2 across as a picture, and names page 2, when page 2 alone is a scan", async () => {
    const { blocks, report } = await made(pdfFile([letter(80), [scanned], letter(90)]));
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "image", "paragraph"]);
    expect(blocks[1]!.attrs).toMatchObject({ alt: "Page 2 of the PDF", width: 636 });
    expect(report).toMatchObject({ scans: [2], scrambled: [], pagesLeftOut: [] });
  });

  it("brings a Hindi page whose letters read out scrambled across as a picture, never as scrambled words", async () => {
    const { blocks, report, text } = await made(pdfFile([letter(80), [{ letters: "िप्रय अिभभावक, िवद्यालय िदनांक", x: 60, y: 80 }]]));
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "image"]);
    expect(report).toMatchObject({ scans: [], scrambled: [2] });
    expect(text).not.toMatch(/[\u0900-\u097F]/);
    expect(await read(pdfFile([[{ letters: "िप्रय अिभभावक, िवद्यालय िदनांक", x: 60, y: 80 }]]))).toEqual({ ok: false, problem: "scrambled" });
  });

  it("treats one lost letter in a Hindi line as scrambled, however much English is around it", async () => {
    const english = prose("The school will remain open on the day of the event, and children come in their house T-shirts with the school belt.", { x: 60, y: 80, width: 475 });
    const { report } = await made(pdfFile([letter(80), [...english, { letters: "खेल \u0000दवस शनिवार", x: 60, y: 160 }]]));
    expect(report.scrambled).toEqual([2]);
  });

  it("treats the letters of an old Hindi font as scrambled", async () => {
    const { report } = await made(pdfFile([letter(80), [{ text: "fo|ky; esa okf\"kZd [ksy fnol euk;k tk,xk] d`i;k vius cPpksa dks le; ij Hkstsa] fo|kFkhZ xf.kr dh iq=drd yk;sa", x: 60, y: 80, size: 9 }]]));
    expect(report.scrambled).toEqual([2]);
  });

  it("keeps Hindi that reads out right as words", async () => {
    const { text, report } = await made(pdfFile([[{ letters: "प्रिय अभिभावक, विद्यालय दिनांक", x: 60, y: 80 }]]));
    expect(text).toBe("प्रिय अभिभावक, विद्यालय दिनांक");
    expect(report.scrambled).toEqual([]);
  });

  it("takes the words a scanner read, and names the page so they are checked", async () => {
    const { text, report } = await made(pdfFile([[scanned, { text: "The school picnic is on Friday, and every child of Class 3 brings a hat and a bottle.", x: 60, y: 80, hidden: true }]]));
    expect(text).toContain("The school picnic is on Friday");
    expect(report).toMatchObject({ scannerWords: [1], scans: [] });
  });
});

describe("a letterhead, a footer and a page number printed on every page", () => {
  it("come across once, never again inside the text", async () => {
    const page = (n: number, words: OnPage[]): OnPage[] => [
      { picture: colour(8, 8, [20, 60, 125]), pixels: [8, 8], x: 60, y: 30, w: 40, h: 40 },
      { text: "Sunrise Public School", x: 110, y: 50, size: 16, bold: true },
      { line: [60, 80, 535, 80] },
      ...words,
      { text: "Sector 12, Dwarka", x: 60, y: 800, size: 9 },
      { text: `Page ${n} of 2`, x: 480, y: 800, size: 9 },
    ];
    // One paragraph whose third line falls on the second page.
    const words =
      "Every child of Classes 3 to 8 takes part in at least one event on the school ground, and we hope that parents come and cheer for them, because the children have practised for it with their teachers since early November, on every Saturday morning.";
    const lines = prose(words, { x: 60, y: 720, width: 475 }).flatMap((o) => ("text" in o ? [o] : []));
    const { blocks, text } = await made(
      pdfFile([page(1, lines.filter((l) => l.y < 752)), page(2, lines.filter((l) => l.y >= 752).map((l) => ({ ...l, y: l.y - 632 })))]),
    );
    expect(blocks.map((b) => b.type)).toEqual(["image", "heading", "horizontalRule", "paragraph", "paragraph"]);
    expect(wordsOf(blocks[3]!)).toBe(words);
    expect(wordsOf(blocks[4]!)).toBe("Sector 12, Dwarka");
    expect(text).not.toContain("Page 1");
  });
});

/** Rows of words at the same places across, each its own piece. */
const table = (rows: string[][], at: { xs: number[]; y: number; step?: number; size?: number }): OnPage[] =>
  rows.flatMap((row, r) => row.flatMap((text, c): OnPage[] => (text ? [{ text, x: at.xs[c]!, y: at.y + r * (at.step ?? 20), size: at.size ?? 11 }] : [])));
/** The borders of a table: every upright and level line. */
const borders = (xs: number[], ys: number[]): OnPage[] => [
  ...ys.map((y): OnPage => ({ line: [xs[0]!, y, xs[xs.length - 1]!, y] })),
  ...xs.map((x): OnPage => ({ line: [x, ys[0]!, x, ys[ys.length - 1]!] })),
];
const oneOf = async (page: OnPage[]) => made(pdfFile([page]));

describe("fee receipts, newsletters, worksheets, forms and tables as schools print them", () => {
  it("keeps the title and the labels of every fee receipt, one for each child", async () => {
    const receipt = (rows: string[][]) => [{ text: "Fee receipt", x: 60, y: 60, size: 18, bold: true } as OnPage, ...table(rows, { xs: [60, 200, 400], y: 90 })];
    const { text } = await made(
      pdfFile([
        receipt([["Name:", "Aarav Test", "No. 101"], ["Class:", "4-A", "12 June"], ["Amount:", "Rs 500", "Cash"]]),
        receipt([["Name:", "Diya Nair", "No. 102"], ["Class:", "4-B", "15 June"], ["Amount:", "Rs 700", "UPI"]]),
      ]),
    );
    for (const words of ["Fee receipt", "Name:", "Class:", "Amount:"]) expect(text.split(words)).toHaveLength(3);
  });

  it("prints a letterhead once, also when a scan stands between two pages of words", async () => {
    const head: OnPage = { text: "Sunrise Public School", x: 60, y: 50, size: 16, bold: true };
    const { text, report } = await made(pdfFile([[head, ...letter(200)], [scanned], [head, { text: "Buses leave at 1:30 PM.", x: 60, y: 200 }]]));
    expect(text.split("Sunrise Public School")).toHaveLength(2);
    expect(report.scans).toEqual([2]);
  });

  it("keeps words that run out past a table's edge in the cell they start in", async () => {
    const { blocks } = await oneOf([...borders([60, 160, 260], [100, 125, 150]), ...table([["Item", "Note"], ["Form", "Bring_the_signed_consent_form_and_two_photographs"]], { xs: [66, 166], y: 118, step: 25 })]);
    expect(cellsOf(blocks[0]!)).toEqual([["Item", "Note"], ["Form", "Bring_the_signed_consent_form_and_two_photographs"]]);
  });

  it("reads a maths worksheet as words, not as scrambled Hindi", async () => {
    const sums = ["Solve x+y=12 and x-y=4", "If a+b=7 find a^2", "If p=q and q=r, find p+r", "Show that a^b=c", "Find m+n when m=n", "Is k=l^m?"];
    const { text, report } = await oneOf(sums.map((s, i) => ({ text: s, x: 60, y: 100 + i * 40 })));
    expect(report.scrambled).toEqual([]);
    for (const s of sums) expect(text).toContain(s);
  });

  it("keeps the degree sign and arrows of Word's symbol fonts", async () => {
    const { text, report } = await oneOf([{ letters: "At 30\uF0B0 the water is warm \uF0E0 use it", x: 60, y: 80 }]);
    expect(text).toBe("At 30° the water is warm → use it");
    expect(report.partly).toEqual([]);
  });

  it("names a page with a sign no font names, rather than drop it quietly", async () => {
    const { report } = await oneOf([...letter(80), { letters: "Hall \uF099 opens at eight", x: 60, y: 120 }]);
    expect(report.partly).toEqual([1]);
  });

  it("keeps a heading of two rows once when the table runs over the page, and no row twice", async () => {
    const part = (rows: string[][]): OnPage[] => [
      { box: [60, 100, 300, 40 + rows.length * 20] },
      { line: [160, 120, 360, 120] },
      ...[140, ...rows.map((_, r) => 160 + r * 20)].map((y): OnPage => ({ line: [60, y, 360, y] })),
      { line: [160, 100, 160, 140 + rows.length * 20] },
      { line: [260, 120, 260, 140 + rows.length * 20] },
      ...table([["Name", "Marks", ""], ["", "Theory", "Oral"], ...rows], { xs: [66, 166, 266], y: 115 }),
    ];
    const { blocks } = await made(pdfFile([part([["Aarav", "78", "18"]]), part([["Diya", "84", "19"]])]));
    expect(cellsOf(blocks[0]!)).toEqual([["Name", "Marks"], ["Theory", "Oral"], ["Aarav", "78", "18"], ["Diya", "84", "19"]]);
    expect(blocks).toHaveLength(1);
  });

  it("reads each article of a newsletter to its end, when the two columns do not stand level", async () => {
    const [one, two] = [
      "The annual function was held on the school ground and every child of the primary wing took part in it, with songs, two plays and a long dance that the parents asked to see again before they went home.",
      "The science fair opened on Monday with forty models made by the children of the middle wing, and the judges gave the first prize to a small water filter that is built out of sand, stones and old bottles.",
    ];
    const { blocks } = await oneOf([...prose(one, { x: 60, y: 100, width: 225 }), ...prose(two, { x: 310, y: 107, width: 225 })]);
    expect(blocks.map(wordsOf)).toEqual([one, two]);
  });

  it("keeps ordinary words as paragraphs beside a large table in smaller print", async () => {
    const rows = Array.from({ length: 12 }, (_, r) => [`${r + 1} January`, "Mathematics and Science", "9 AM to 12 noon"]);
    const { blocks } = await oneOf([
      { text: "Dear Parents, the exam datesheet is given below.", x: 60, y: 80, size: 12 },
      ...borders([60, 200, 380, 520], Array.from({ length: 13 }, (_, i) => 100 + i * 20)),
      ...table(rows, { xs: [66, 206, 386], y: 114, size: 10 }),
      { text: "Children must carry their ID cards on every day of the exams.", x: 60, y: 400, size: 12 },
    ]);
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "table", "paragraph"]);
  });

  it("keeps a table's headings that are printed upright", async () => {
    const { blocks, report } = await oneOf([
      ...borders([60, 200, 240, 280], [100, 170, 195]),
      { text: "Name of the child", x: 66, y: 160 },
      { upright: "English", x: 224, y: 165 },
      { upright: "Maths", x: 264, y: 165 },
      ...table([["Aarav Test", "78", "91"]], { xs: [66, 206, 246], y: 188 }),
    ]);
    expect(cellsOf(blocks[0]!)).toEqual([["Name of the child", "English", "Maths"], ["Aarav Test", "78", "91"]]);
    expect(report.partly).toEqual([]);
  });

  it("names the page when words outside a table are printed upright", async () => {
    const { report } = await oneOf([...letter(80), { upright: "Office copy", x: 30, y: 400 }]);
    expect(report.partly).toEqual([1]);
  });

  it("keeps a table without lines whole when a cell's words turn onto a second line", async () => {
    const { blocks } = await oneOf(
      [["Date", "Subject", "Bring", 100], ["4 January", "English", "Pen, pencil and", 124], ["", "", "the reading book", 138], ["5 January", "Maths", "Geometry box", 162]].flatMap(([a, b, c, y]) =>
        table([[a, b, c] as string[]], { xs: [60, 200, 340], y: y as number }),
      ),
    );
    expect(blocks.map((b) => b.type)).toEqual(["table"]);
    expect(cellsOf(blocks[0]!)).toEqual([["Date", "Subject", "Bring"], ["4 January", "English", "Pen, pencil and the reading book"], ["5 January", "Maths", "Geometry box"]]);
  });

  it("asks for a check of words a scanner read, also when the scan fills only half the page", async () => {
    const { report } = await oneOf([{ ...scanned, h: 400 } as OnPage, { text: "The picnic is on Friday, and every child of Class 3 brings a hat and a bottle.", x: 60, y: 80, hidden: true }]);
    expect(report.scannerWords).toEqual([1]);
  });

  it("names the page when words are struck out, and adds no blank beside them", async () => {
    const { text, report } = await oneOf([{ text: "The fee is Rs 500 for the picnic.", x: 60, y: 100 }, { line: [60, 96.5, 222, 96.5] }]);
    expect(text).toBe("The fee is Rs 500 for the picnic.");
    expect(report.partly).toEqual([1]);
  });

  it("brings a page that is only a drawing across as a picture, and names it", async () => {
    const { blocks, report } = await made(pdfFile([letter(80), [{ line: [100, 100, 400, 100] }, { line: [400, 100, 250, 400] }, { line: [250, 400, 100, 100] }]]));
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "image"]);
    expect(report.scans).toEqual([2]);
  });

  it("keeps a box to tick that is filled in white", async () => {
    const { text } = await oneOf([{ box: [60, 220, 8, 8], white: true }, { text: "The school may give first aid.", x: 78, y: 228 }]);
    expect(text).toBe("☐ The school may give first aid.");
  });

  it("reads a letter inside a border as a letter, with its headings", async () => {
    const { blocks } = await oneOf([
      { box: [30, 30, 535, 780] },
      { text: "Sunrise Public School", x: 60, y: 60, size: 18, bold: true },
      { line: [30, 80, 565, 80] },
      { text: "Annual Day", x: 60, y: 120, size: 16, bold: true },
      ...prose("Every child of Classes 3 to 8 takes part, and we hope that you will come and cheer for them from the stand.", { x: 60, y: 160, width: 475 }),
    ]);
    expect(blocks.map((b) => b.type)).toEqual(["heading", "horizontalRule", "heading", "paragraph"]);
  });

  it("keeps a dash that starts a line inside its sentence", async () => {
    const { blocks } = await oneOf([
      { text: "The bus for the children of the primary wing waits at the back gate and leaves at two", x: 60, y: 100 },
      { text: "- except on Saturday, when it leaves at noon from the back gate.", x: 60, y: 116 },
    ]);
    expect(blocks.map(wordsOf)).toEqual(["The bus for the children of the primary wing waits at the back gate and leaves at two - except on Saturday, when it leaves at noon from the back gate."]);
  });

  it("never lets an empty page pass for a scan whose picture could not be drawn", async () => {
    const white: OnPage = { ...scanned, picture: colour(30, 42, [255, 255, 255]) } as OnPage;
    const { blocks, report } = await made(pdfFile([letter(80), [white]]));
    expect(blocks.map((b) => b.type)).toEqual(["paragraph"]);
    expect(report).toMatchObject({ scans: [2], pagesLeftOut: [2] });
  });

  it("reads a dense result sheet of many pages without holding the browser up", async () => {
    const page = (n: number): PdfPage => ({
      number: n, width: 595, height: 842, rules: [], pictures: [], dots: [], shapes: 0, hiddenWords: "none", upright: [], oldHindiFont: false,
      text: Array.from({ length: 1200 }, (_, i) => ({ str: `${(n * 31 + i * 17) % 100}`, x: 40 + (i % 20) * 26, y: 40 + Math.floor(i / 20) * 13, w: 12, size: 9, bold: false, italic: false })),
    });
    const from = performance.now();
    layoutOf(Array.from({ length: 20 }, (_, i) => page(i + 1)));
    // It took 47 seconds before each page's words were looked up instead of searched.
    expect(performance.now() - from).toBeLessThan(testLimit(5000));
  });
});

describe("a file someone else made", () => {
  it("never brings a script or a dangerous link across, only the words", async () => {
    const { blocks, text } = await made(
      pdfFile([[{ text: "Pay the picnic fee here <script>alert(1)</script>", x: 60, y: 80 }, { link: "javascript:alert(document.cookie)", x: 60, y: 70, w: 120, h: 14 }, { link: "https://example.com/pay", x: 60, y: 70, w: 120, h: 14 }]], {
        script: "app.alert('Hello')",
      }),
    );
    // Words that look like a tag stay plain words in one paragraph: nothing reads them as a page.
    expect(text).toBe("Pay the picnic fee here <script>alert(1)</script>");
    expect(everyBlock(blocks).map((b) => b.type)).toEqual(["paragraph", "text"]);
    expect(everyBlock(blocks).flatMap((b) => b.marks ?? [])).toEqual([]);
    expect(JSON.stringify(blocks)).not.toMatch(/javascript:|example\.com|app\.alert/);
  });

  it("is refused in plain terms when a password locks it, when it is damaged, and when it is empty", async () => {
    expect(await read(pdfFile([letter(80)], { password: "sunrise" }))).toEqual({ ok: false, problem: "locked" });
    expect(await read(new TextEncoder().encode("not a PDF"))).toEqual({ ok: false, problem: "unreadable" });
    expect(await read(pdfFile([[]]))).toEqual({ ok: false, problem: "empty" });
  });
});

describe("a long PDF", () => {
  it("says which page it is on, and stops when the person stops it", async () => {
    const pages = Array.from({ length: 5 }, () => letter(80));
    const seen: string[] = [];
    expect(await read(pdfFile(pages), { onPage: (n, of) => seen.push(`${n} of ${of}`) })).toMatchObject({ ok: true });
    expect(seen).toEqual(["1 of 5", "2 of 5", "3 of 5", "4 of 5", "5 of 5"]);

    const stop = new AbortController();
    const until: number[] = [];
    const got = await read(pdfFile(pages), {
      signal: stop.signal,
      onPage: (n) => {
        until.push(n);
        if (n === 2) stop.abort();
      },
    });
    expect(got).toEqual({ ok: false, problem: "stopped" });
    expect(until).toEqual([1, 2]);
  });

  it("is refused past 100 pages, before any page is read", async () => {
    const seen: number[] = [];
    expect(PDF_PAGES_READ).toBe(100);
    expect(await read(pdfFile(Array.from({ length: 101 }, () => letter(80))), { onPage: (n) => seen.push(n) })).toEqual({ ok: false, problem: "too_long" });
    expect(seen).toEqual([]);
  });

  it("keeps every word of a long handbook and leaves pictures in the PDF, when the two do not fit in one document", async () => {
    const line = "Every child of Classes 3 to 8 takes part in at least one event on the school ground, and we hope that parents come and cheer for them from the stand.";
    const words = Array.from({ length: 80 }, (_, p) => Array.from({ length: 60 }, (_, i): OnPage => ({ text: `${p}.${i} ${line}`, x: 40, y: 40 + i * 13, size: 7 })));
    const { report, text } = await made(pdfFile([...words, ...Array.from({ length: 5 }, speckled)]));
    expect(text).toContain("79.59 Every child");
    expect(report.pagesLeftOut.length).toBeGreaterThan(0);
  }, testLimit(20_000));

  it("says it could not be reached, not that the PDF is damaged, when the file does not arrive", async () => {
    const task = { promise: Promise.reject(Object.assign(new Error("Failed to fetch"), { name: "UnknownErrorException" })), destroy: async () => {} };
    expect(await readPdf(task as unknown as Parameters<typeof readPdf>[0], { OPS: {}, canvas: () => null as never })).toEqual({ ok: false, problem: "unreachable" });
  });

  it("names the scanned pages that had no room, rather than lose them quietly", async () => {
    const page = speckled();
    const { blocks, report } = await made(pdfFile([letter(80), ...Array.from({ length: 6 }, () => page)]));
    expect(report.scans).toEqual([2, 3, 4, 5, 6, 7]);
    expect(report.pagesLeftOut.length).toBeGreaterThan(0);
    expect(blocks.filter((b) => b.type === "image")).toHaveLength(6 - report.pagesLeftOut.length);
  });
});

describe("stopping midway, scans with typed words over them, watermarks, page numbers, emoji and a document that is too large", () => {
  it("stops at once while a page is still being read or drawn, and never leaves Stop waiting", async () => {
    // PDF.js never answers for a page it was still reading when the file is put away.
    const never = new Promise<never>(() => {});
    const stop = new AbortController();
    const doc = { numPages: 3, getPage: async () => ({ getViewport: () => ({ transform: [1, 0, 0, 1, 0, 0], width: 595, height: 842 }), getOperatorList: () => never, getTextContent: () => never, getAnnotations: () => never, cleanup: () => {} }) };
    const task = { promise: Promise.resolve(doc), destroy: async () => {} };
    const got = readPdf(task as unknown as Parameters<typeof readPdf>[0], { OPS: {}, canvas: () => null as never, signal: stop.signal, onPage: () => setTimeout(() => stop.abort(), 5) });
    expect(await Promise.race([got, new Promise((done) => setTimeout(done, testLimit(2000), "still waiting"))])).toEqual({ ok: false, problem: "stopped" });

    const drawing = new AbortController();
    const asked = pdfjs.getDocument({ data: pdfFile([letter(80), [scanned]]), verbosity: 0 });
    const real = await asked.promise;
    const second = await real.getPage(2);
    second.render = () => ({ promise: never }) as unknown as ReturnType<typeof second.render>;
    const drawn = readPdf(asked, { OPS: pdfjs.OPS as unknown as Record<string, number>, canvas: (w, h) => (setTimeout(() => drawing.abort(), 5), createCanvas(w, h) as HTMLCanvasElement), signal: drawing.signal });
    expect(await Promise.race([drawn, new Promise((done) => setTimeout(done, testLimit(2000), "still waiting"))])).toEqual({ ok: false, problem: "stopped" });
  });

  it("keeps a scanned page as a picture, and names it, when only its footer, a stamp or a form's answers are typed", async () => {
    const footer: OnPage = { text: "Printed by the office of Sunrise Public School, Sector 12, Dwarka, on 4 January 2027", x: 60, y: 825, size: 8 };
    const stamp: OnPage[] = [{ text: "RECEIVED at the front office", x: 380, y: 300 }, { text: "4 January 2027, 10:15 AM", x: 380, y: 316 }];
    const answers: OnPage[] = ["Aarav Test", "14 June 2018", "Class 3", "House 14, Pocket B, Sector 12, Dwarka, New Delhi", "Mr Rohan Test, father, and Mrs Kavya Test, mother of the child", "98100 00000 and 98100 00001, both on WhatsApp"].map((typed, i) => ({ typed, x: 200, y: 200 + i * 24, w: 340, h: 18 }));
    const { blocks, report } = await made(pdfFile([letter(80), [scanned, footer], [scanned, footer, ...stamp], [scanned, ...answers]]));
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "image", "image", "image"]);
    expect(report).toMatchObject({ scans: [2, 3, 4], pagesLeftOut: [] });
  });

  it("reads an office copier's black and white scan as a scan: its scanner's words are named, and a typed footer does not stand for it", async () => {
    const copied: OnPage = { picture: new Uint8Array(200).fill(0b10110010), pixels: [32, 50], x: 0, y: 0, w: 595, h: 842, stencil: true };
    const words = prose("Dear Parents, the school picnic is on Friday, 8 January 2027, and every child of Class 3 brings a hat and a bottle.", { x: 60, y: 200, width: 475 });
    const { blocks, report } = await made(pdfFile([[...words.map((w) => ({ ...w, hidden: true }) as OnPage), copied], [copied, { text: "Printed by the office of Sunrise Public School, Sector 12, Dwarka, on 4 January 2027", x: 60, y: 825, size: 8 }]]));
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "image"]);
    expect(report).toMatchObject({ scannerWords: [1], scans: [2], picturesLeftOut: 0, pagesLeftOut: [] });
  });

  it("still reads a letter printed over a picture of the school's letterhead as words", async () => {
    const { text, report } = await oneOf([scanned, ...prose("Dear Parents, the school picnic is on Friday, 8 January 2027. Children come in their house T-shirts with a hat and a bottle of water, and the buses leave from the back gate at 8:15 AM and are back at the school by 2 PM.", { x: 60, y: 200, width: 475 })]);
    expect(text).toContain("the buses leave from the back gate");
    expect(report).toMatchObject({ scans: [], picturesLeftOut: 1 });
  });

  it("keeps both the words and the picture of a short circular printed on a full-page design, and names the page", async () => {
    const circular: OnPage[] = ["Dear Parents,", "The school will be closed on Monday,", "26 January, for Republic Day.", "Principal"].map((text, i) => ({ text, x: 60, y: 200 + i * 20 }));
    const { blocks, report, text } = await oneOf([scanned, ...circular]);
    for (const line of ["Dear Parents,", "The school will be closed on Monday,", "26 January, for Republic Day.", "Principal"]) expect(text).toContain(line);
    expect(blocks.at(-1)).toMatchObject({ type: "image", attrs: { alt: "Page 1 of the PDF" } });
    expect(report).toMatchObject({ overPicture: [1], scans: [], picturesLeftOut: 0, pagesLeftOut: [] });
  });

  it("never loses a scan that carries a mask, when only an address or an app's name is typed over it", async () => {
    const page = (typed: string): OnPage[] => [{ ...scanned, faint: "clear" } as OnPage, { text: typed, x: 60, y: 400 }];
    const { blocks, report, text } = await made(pdfFile([letter(80), page("House 14, Pocket B, Sector 12, Dwarka, New Delhi 110078, near the metro station"), page("Scanned with CamScanner")]));
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "paragraph", "image", "image"]);
    expect(text).toContain("near the metro station");
    expect(report).toMatchObject({ overPicture: [2], scans: [3], picturesLeftOut: 0, pagesLeftOut: [] });
  });

  it("never loses a scan with see-through edges or a see-through paper, when only an app's name is typed over it", async () => {
    for (const faint of ["margins", "ink"] as const) {
      const { blocks, report } = await made(pdfFile([letter(80), [{ ...scanned, faint } as OnPage, { text: "Scanned with CamScanner", x: 60, y: 400 }]]));
      expect(blocks.map((b) => b.type), faint).toEqual(["paragraph", "paragraph", "image"]);
      expect(report, faint).toMatchObject({ overPicture: [2], scans: [], picturesLeftOut: 0, pagesLeftOut: [] });
    }
  });

  it("names the page when the words typed over a scanned form came across and the form had no room", async () => {
    const answers = ["Aarav Test, born on 14 June 2018", "House 14, Pocket B, Sector 12, Dwarka", "Mr Rohan Test, father"].map((text, i): OnPage => ({ text, x: 200, y: 200 + i * 90 }));
    const { text, report } = await made(pdfFile([...Array.from({ length: 6 }, speckled), [...speckled(), ...answers]]));
    expect(text).toContain("Aarav Test, born on 14 June 2018");
    expect(report.pagesLeftOut.length).toBeGreaterThan(0);
    expect(report).toMatchObject({ overPicture: [], overPictureLost: [7], picturesLeftOut: 0 });
  });

  it("reads a notice of a few words under a watermark as words", async () => {
    for (const faint of ["thin", "mask"] as const) {
      const { text, report } = await oneOf([{ text: "No school on Monday.", x: 60, y: 200 }, { ...scanned, faint } as OnPage]);
      expect(text).toBe("No school on Monday.");
      expect(report).toMatchObject({ scans: [], overPicture: [], picturesLeftOut: 1 });
    }
  });

  it("keeps each cell under its own heading when a border stops short lower down in the table", async () => {
    // "Monday" stands over 3-A and 4-B; the short line under "Hindi" ends nothing else.
    const xs = [60, 180, 300, 420];
    const { blocks } = await oneOf([
      ...[100, 130, 220].map((y): OnPage => ({ line: [60, y, 420, y] })),
      { line: [180, 160, 420, 160] },
      ...xs.map((x): OnPage => ({ line: [x, 100, x, 220] })),
      { line: [60, 190, 90, 190] },
      ...table([["Day", "Class", "Subject"], ["Monday", "3-A", "Maths"], ["", "4-B", "Hindi"]], { xs: [65, 185, 305], y: 120, step: 30 }),
    ]);
    const rows = blocks[0]!.content!;
    expect(cellsOf(blocks[0]!)).toEqual([["Day", "Class", "Subject"], ["Monday", "3-A", "Maths"], ["4-B", "Hindi"]]);
    expect(rows[1]!.content!.map((c) => c.attrs!.rowspan)).toEqual([2, 1, 1]);
  });

  it("keeps a lone number at the foot of a page, and drops only numbers that count the pages", async () => {
    const total = await made(pdfFile([[...letter(80), { text: "1250", x: 290, y: 790 }], [...letter(80), { text: "2027", x: 290, y: 60 }]]));
    expect(total.text).toContain("1250");
    expect(total.text).toContain("2027");
    const counted = await made(pdfFile([1, 2, 3].map((n) => [{ text: `Notice for Class ${n + 2}`, x: 60, y: 200 }, { text: `${n + 6}`, x: 290, y: 810 }])));
    expect(counted.text).toBe("Notice for Class 3\n\nNotice for Class 4\n\nNotice for Class 5");
    expect((await oneOf([...letter(80), { text: "1", x: 290, y: 810 }])).text).not.toMatch(/1/);
    expect((await oneOf([...letter(80), { text: "2 of 3", x: 290, y: 810 }])).text).not.toMatch(/2 of 3/);
  });

  it("reads an English notice with emoji in it as words", async () => {
    const { text, report } = await oneOf([{ letters: "Call us \u260E\uFE0F on Monday. Sports \u26BD\uFE0F day, step 1\uFE0F\u20E3 and 2\uFE0F\u20E3", x: 60, y: 80 }]);
    expect(text).toContain("on Monday. Sports");
    expect(report.scrambled).toEqual([]);
  });

  it("leaves pictures in the PDF, rather than refuse it, when the words grow as Rahat stores them", async () => {
    // Short paragraphs: each is stored with its alignment, which makes it more than half as long again.
    // With 75 lines a page it is too large as its words are typed; with 62, only as the database counts it.
    for (const lines of [75, 62]) {
      const words = Array.from({ length: 95 }, (_, p) => Array.from({ length: lines }, (_, i): OnPage => ({ text: `${p}.${i} Yes.`, x: 40, y: 45 + i * (750 / lines), size: 7 })));
      const { report, text } = await made(pdfFile([...words, ...Array.from({ length: 5 }, speckled)]));
      expect(text).toContain(`94.${lines - 1} Yes.`);
      expect(report.pagesLeftOut).toEqual([98, 99, 100]);
    }
  }, testLimit(20_000));

  it("reads a typed page under a watermark as typed words, never as a scanner's or as a picture", async () => {
    const words = prose("Dear Parents, the school picnic is on Friday, 8 January 2027, and every child of Class 3 brings a hat and a bottle.", { x: 60, y: 200, width: 475 });
    for (const faint of ["mask", "thin"] as const) {
      for (const page of [[...words, { ...scanned, faint } as OnPage], [{ ...scanned, faint } as OnPage, ...words]]) {
        const { text, report } = await oneOf(page);
        expect(text).toContain("the school picnic is on Friday");
        expect(report).toMatchObject({ scannerWords: [], scans: [], picturesLeftOut: 1 });
      }
    }
  });
});
