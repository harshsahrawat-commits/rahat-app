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
import { PDF_PAGES_READ, readPdf, type PdfReading, type PdfTools } from "./pdf";
import type { Block } from "./pdf-layout";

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
  expect(checkDocumentBody(got.body)).toMatchObject({ ok: true });
  return { blocks: got.body.content, report: got.report, text: documentText(got.body) };
}

const wordsOf = (b: Block): string => b.text ?? (b.content ?? []).map(wordsOf).join("");
const everyBlock = (blocks: Block[]): Block[] => blocks.flatMap((b) => [b, ...everyBlock(b.content ?? [])]);
const cellsOf = (table: Block) => table.content!.map((row) => row.content!.map(wordsOf));

const scanned: OnPage = { picture: colour(30, 42, [200, 200, 200]), pixels: [30, 42], x: 0, y: 0, w: 595, h: 842 };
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
    expect(report).toEqual({ scans: [], scrambled: [], scannerWords: [], pagesLeftOut: [], picturesLeftOut: 0 });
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

  it("names the scanned pages that had no room, rather than lose them quietly", async () => {
    // Speckled pages, which a JPEG cannot make small.
    let seed = 7;
    const speckled = new Uint8Array(Array.from({ length: 400 * 560 * 3 }, () => (seed = (seed * 1103515245 + 12345) % 2147483648) % 256));
    const page: OnPage[] = [{ picture: speckled, pixels: [400, 560], x: 0, y: 0, w: 595, h: 842 }];
    const { blocks, report } = await made(pdfFile([letter(80), ...Array.from({ length: 6 }, () => page)]));
    expect(report.scans).toEqual([2, 3, 4, 5, 6, 7]);
    expect(report.pagesLeftOut.length).toBeGreaterThan(0);
    expect(blocks.filter((b) => b.type === "image")).toHaveLength(6 - report.pagesLeftOut.length);
  });
});
