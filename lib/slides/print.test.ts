// A presentation's PDF (print.ts) on the fidelity fixture's PTM deck
// (fixtures.ts): the page it makes, held to the slide editor's own style
// sheet (components/documents/slides/slides.css), and, where Rahat can print
// (on Linux, as in CI, or a Mac with Google Chrome; the same rule as
// lib/documents/print/pdf.test.ts), the PDF Chromium makes of it: one page a
// shown slide at the slide's own size, every font a real embedded subset of
// Rahat's cuts, and every word of every shown slide in it.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { closePrinter, printPdf } from "@/lib/documents/print/pdf";
import { ptmDeck } from "./fixtures";
import { themeLook } from "./look";
import type { Deck, Slide, TableBox, TextBox } from "./model";
import { textBoxPoints, type DeckFileLook } from "./pptx";
import { pictureAddress, printableDeck, printedSlides, slideHtml, slidesCss, slideWordsHtml } from "./print";
import { textPlain } from "./text";

const LOGO_PNG = sharp({ create: { width: 400, height: 200, channels: 3, background: "#1F3A5F" } }).png().toBuffer();
const look = async (): Promise<DeckFileLook> => ({
  font: "carlito",
  headingColour: "#7A1F3D",
  brand: { name: "Dev Public School", logo: `data:image/png;base64,${(await LOGO_PNG).toString("base64")}` },
});
const slide = (deck: Deck, id: string): Slide => deck.slides.find((s) => s.id === id)!;
const SCHOOL = themeLook("school", "#7A1F3D");

describe("the page a presentation prints from", () => {
  it("prints the slides a show shows: the hidden one is left out", () => {
    const deck = ptmDeck();
    expect(printedSlides(deck).map((s) => s.id)).toEqual(["cover", "term", "steps", "columns", "marks", "fair", "attendance", "end"]);
  });

  it("draws a text box's words as the slide does: points, numbers, marks, alignment and line breaks", () => {
    const deck = ptmDeck();
    const term = slideWordsHtml((slide(deck, "term").boxes[1] as TextBox).text);
    expect(term).toMatch(/^<div class="rahat-slide-doc"><ul><li><p>Unit Test 2 results are in<\/p><ul><li><p>Class average 78 out of 100<\/p><\/li>/);
    const steps = slideWordsHtml((slide(deck, "steps").boxes[1] as TextBox).text);
    expect(steps).toContain('<ol start="1"><li><p>Collect the report card</p></li>');
    const end = slideWordsHtml((slide(deck, "end").boxes[2] as TextBox).text);
    expect(end).toContain("<strong>only to a parent</strong>");
    expect(end).toContain("<em>never sent home</em>");
    expect(end).toContain("<u>register</u>");
    expect(end).toContain('<p style="text-align:right">Sign the ');
    expect(end).toContain(" at the door.<br>Thank you.</p>");
  });

  it("keeps a blank line a line tall, and writes words as words, never as markup", () => {
    const doc = { type: "doc", content: [{ type: "paragraph" }, { type: "paragraph", content: [{ type: "text", text: `<script>alert("x")</script> & 'y'` }] }] };
    expect(slideWordsHtml(doc)).toBe('<div class="rahat-slide-doc"><p><br></p><p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;</p></div>');
    expect(slideWordsHtml(null)).toBe('<div class="rahat-slide-doc"></div>');
  });

  it("sets each box at its place, its words at their fitted size in the theme's colours", () => {
    const deck = ptmDeck();
    const cover = slide(deck, "cover");
    const html = slideHtml(cover, SCHOOL, null);
    expect(html.startsWith('<section class="slide" style="background:#FFFFFF">')).toBe(true);
    expect(html).toContain('<div class="box" style="left:8%;top:34%;width:84%;height:20%;">');
    const title = cover.boxes[0] as TextBox;
    expect(html).toContain(`font-size:${textBoxPoints(title)}pt;color:#7A1F3D;font-weight:700;justify-content:center`);
    expect(html).toContain("font-size:24pt;color:#7A1F3D;font-weight:400;justify-content:flex-start");
    const body = slideHtml(slide(deck, "term"), SCHOOL, null);
    expect(body).toContain("color:#1F2937;font-weight:400");
  });

  it("draws a table as a grid of equal columns, its heading row bold in the heading colour, its lines in the accent", () => {
    const deck = ptmDeck();
    const marks = slide(deck, "marks");
    const html = slideHtml(marks, SCHOOL, null);
    const table = marks.boxes[1] as TableBox;
    expect(html).toContain("grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(5,auto)");
    expect((html.match(/class="cell"/g) ?? []).length).toBe(table.cells.flat().length);
    expect(html).toContain('<div class="cell" style="outline-color:#7A1F3D;font-weight:700;color:#7A1F3D">Subject</div>');
    expect(html).toContain('<div class="cell" style="outline-color:#7A1F3D;font-weight:400">English</div>');
  });

  it("prints an empty place as nothing: a text box with no words, a picture or chart still to come", () => {
    const deck = ptmDeck();
    const end = slideHtml(slide(deck, "end"), SCHOOL, null);
    expect((end.match(/class="box"/g) ?? []).length).toBe(2);
    const fair = slideHtml(slide(deck, "fair"), SCHOOL, null);
    expect(fair).not.toContain("<img");
    expect((fair.match(/class="box"/g) ?? []).length).toBe(2);
  });

  it("draws a picture the person may see from inside the page, and leaves out one they may not", async () => {
    const deck = ptmDeck();
    const fair = slide(deck, "fair");
    fair.boxes[1] = { id: "p", kind: "picture", x: 5, y: 22, w: 43.5, h: 67, file: "11111111-1111-4111-8111-111111111111", alt: `Diya's "filter"` };
    const png = new Uint8Array(await sharp({ create: { width: 30, height: 20, channels: 3, background: "#2A78D6" } }).png().toBuffer());
    const address = pictureAddress({ bytes: png, type: "image/png" });
    expect(address?.startsWith("data:image/png;base64,")).toBe(true);
    const seen = slideHtml(fair, SCHOOL, null, new Map([["11111111-1111-4111-8111-111111111111", address!]]));
    expect(seen).toContain(`<img class="picture" alt="Diya&#39;s &quot;filter&quot;" src="${address}">`);
    expect(slideHtml(fair, SCHOOL, null)).not.toContain("<img");
    expect(pictureAddress({ bytes: new TextEncoder().encode("<svg></svg>"), type: "image/png" })).toBeNull();
  });

  it("puts the school's logo and name on the title slide and the logo small in a corner of the others", async () => {
    const deck = ptmDeck();
    const brand = (await look()).brand!;
    const cover = slideHtml(slide(deck, "cover"), SCHOOL, brand);
    expect(cover).toContain('class="box brand-logo"');
    expect(cover).toContain("object-position:center");
    expect(cover).toContain('<div class="box brand-name" style="left:8%;top:80%;width:84%;height:8%;color:#7A1F3D;">Dev Public School</div>');
    // The marks sit under the slide's boxes.
    expect(cover.indexOf("brand-logo")).toBeLessThan(cover.indexOf('class="box"'));
    const term = slideHtml(slide(deck, "term"), SCHOOL, brand);
    expect(term).toContain("left:91%;top:90.5%;width:7%;height:7.5%;object-position:right bottom;");
    expect(term).not.toContain("brand-name");
    // A logo that is not a PNG or JPEG inside the page is never drawn.
    const odd = slideHtml(slide(deck, "cover"), SCHOOL, { name: "Dev Public School", logo: "https://example.com/logo.png" });
    expect(odd).not.toContain("brand-logo");
    expect(odd).toContain("brand-name");
  });

  it("gives a deck in a plain theme no school marks, in the plain themes' font", async () => {
    // The school's documents are in Tinos; a plain theme is in Carlito all the same, as on screen.
    const html = await printableDeck(ptmDeck("night"), { ...(await look()), font: "tinos", title: "PTM" });
    expect(html).not.toContain('class="box brand-');
    expect(html).toContain('<section class="slide" style="background:#111827">');
    expect(html).toContain('font-family: "Rahat Doc Sans C"');
    expect(html).not.toContain("Rahat Doc Tinos");
  });

  it("makes the whole page: the slide's size with no margin, Rahat's fonts inside, the title written safely", async () => {
    const html = await printableDeck(ptmDeck(), { ...(await look()), font: "tinos", title: "PTM <4-A>" });
    expect(html).toContain("@page { size: 960pt 540pt; margin: 0; }");
    expect(html).toContain("<title>PTM &lt;4-A&gt;</title>");
    expect(html).toContain('@font-face{font-family:"Rahat Doc Tinos"');
    expect(html).toContain('@font-face{font-family:"Rahat Doc Devanagari"');
    expect((html.match(/<section class="slide"/g) ?? []).length).toBe(8);
    expect(html).not.toContain("Children on each bus");
    expect(html).not.toContain("Welcome the parents");
  });

  it("lays out a slide's words by the same rules as the slide editor's style sheet", () => {
    const rules = (css: string) =>
      [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
        selectors: m[1]!
          .split(",")
          .map((s) => s.trim().replace(/\s+/g, " "))
          .join(", "),
        declarations: m[2]!
          .split(";")
          .map((d) => d.trim().replace(/\s*:\s*/, ": "))
          .filter(Boolean),
      }));
    const screen = rules(readFileSync(path.join(process.cwd(), "components/documents/slides/slides.css"), "utf8")).filter((r) => r.selectors.startsWith(".rahat-slide-doc"));
    const print = rules(slidesCss("carlito"));
    expect(screen.length).toBeGreaterThan(5);
    for (const rule of screen) {
      const twin = print.find((r) => r.selectors === rule.selectors);
      expect(twin, rule.selectors).toBeDefined();
      // An editing box's focus ring is the screen's alone.
      for (const d of rule.declarations.filter((d) => d !== "outline: none")) expect(twin!.declarations, `${rule.selectors} { ${d} }`).toContain(d);
    }
  });
});

const canPrint =
  Boolean(process.env.RAHAT_CHROME_PATH) ||
  (process.platform === "linux" && process.arch === "x64") ||
  (process.platform === "darwin" && existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));

const hasPdftotext = (() => {
  try {
    execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const latin1 = (pdf: Uint8Array) => Buffer.from(pdf).toString("latin1");
const pages = (pdf: Uint8Array) => (latin1(pdf).match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
const fontNames = (pdf: Uint8Array) => [...latin1(pdf).matchAll(/\/BaseFont\s*\/([A-Za-z0-9+_-]+)/g)].map((m) => m[1]!);
/** A slide's words, as pdftotext gives them back: no spaces (it guesses them, and splits a Hindi word after a vowel sign drawn below its letter). */
const squash = (s: string) => s.replace(/\s+/g, "");
const pdfText = (pdf: Uint8Array) => {
  const dir = mkdtempSync(path.join(tmpdir(), "rahat-slides-"));
  writeFileSync(path.join(dir, "out.pdf"), pdf);
  return execFileSync("pdftotext", ["-enc", "UTF-8", path.join(dir, "out.pdf"), "-"], { encoding: "utf8" });
};

afterAll(async () => {
  await closePrinter();
});

describe.skipIf(!canPrint)("printing a presentation to PDF", () => {
  it("prints the PTM deck to 8 slide-sized pages in Rahat's own embedded fonts, with every shown word", { timeout: testLimit(60_000) }, async () => {
    const deck = ptmDeck();
    const pdf = await printPdf(await printableDeck(deck, { ...(await look()), title: "PTM" }));
    const raw = latin1(pdf);

    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(pages(pdf)).toBe(8);
    // 13.333 by 7.5 inches is 960 by 540 points; Chromium may round a hair either way.
    const boxes = [...raw.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
    expect(boxes.length).toBeGreaterThan(0);
    for (const [, w, h] of boxes) {
      expect(Math.abs(Number(w) - 960)).toBeLessThan(1);
      expect(Math.abs(Number(h) - 540)).toBeLessThan(1);
    }

    expect(raw).not.toMatch(/\/Subtype\s*\/Type3/);
    const names = fontNames(pdf);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).toMatch(/^[A-Z]{6}\+RahatDoc/);
    expect(names.some((n) => n.slice(7).startsWith("RahatDocDevanagari"))).toBe(true);
    // The school's logo is drawn.
    expect(raw).toMatch(/\/Subtype\s*\/Image/);

    if (hasPdftotext) {
      const printed = squash(pdfText(pdf));
      for (const s of printedSlides(deck)) {
        for (const box of s.boxes) {
          const words = box.kind === "text" ? textPlain(box.text) : box.kind === "table" ? box.cells.flat().join(" ") : "";
          for (const word of words.split(/\s+/).filter(Boolean)) expect(printed, `${s.id}: ${word}`).toContain(squash(word));
        }
      }
      expect(printed).toContain("DevPublicSchool");
      // The chart is drawn, with its title, its months and each bar's value as the sheet wrote it.
      for (const word of ["Attendancebymonth", "June", "October", "91%", "95%"]) expect(printed).toContain(word);
      expect(printed).not.toContain("Childrenoneachbus");
      expect(printed).not.toContain("Welcometheparents");
    }
  });

  it.skipIf(!hasPdftotext)("puts each slide on its own page, in order, the title slide's words where the slide puts them", { timeout: testLimit(60_000) }, async () => {
    const deck = ptmDeck("white");
    const pdf = await printPdf(await printableDeck(deck, { ...(await look()), title: "PTM" }));
    const dir = mkdtempSync(path.join(tmpdir(), "rahat-slides-"));
    writeFileSync(path.join(dir, "out.pdf"), pdf);
    const page = (n: number) => execFileSync("pdftotext", ["-f", String(n), "-l", String(n), "-enc", "UTF-8", path.join(dir, "out.pdf"), "-"], { encoding: "utf8" });
    expect(page(1)).toContain("Parent-teacher meeting");
    expect(page(2)).toContain("This term in 4-A");
    expect(page(5)).toContain("Unit Test 2, out of 25");
    expect(page(7)).toContain("Attendance this term");
    expect(page(8)).toContain("Questions?");
    // The title sits in the middle of its box (8% to 92% across, 34% to 54% down), centred.
    const bbox = execFileSync("pdftotext", ["-f", "1", "-l", "1", "-bbox", path.join(dir, "out.pdf"), "-"], { encoding: "utf8" });
    const m = bbox.match(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">Parent-teacher</);
    expect(m).toBeTruthy();
    const [xMin, yMin, , yMax] = m!.slice(1).map(Number);
    expect(yMin).toBeGreaterThan(540 * 0.34);
    expect(yMax).toBeLessThan(540 * 0.54);
    // Centred: the title's first word starts well in from the box's left edge.
    expect(xMin).toBeGreaterThan(960 * 0.08 + 40);
  });

  it("draws a picture from inside the page", { timeout: testLimit(60_000) }, async () => {
    const deck = ptmDeck("white");
    const fair = slide(deck, "fair");
    const id = "11111111-1111-4111-8111-111111111111";
    fair.boxes[1] = { id: "p", kind: "picture", x: 5, y: 22, w: 43.5, h: 67, file: id };
    const jpeg = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#2A78D6" } }).jpeg().toBuffer());
    const plain = await printPdf(await printableDeck(deck, { ...(await look()), title: "PTM" }));
    const withPicture = await printPdf(await printableDeck(deck, { ...(await look()), title: "PTM", pictures: new Map([[id, { bytes: jpeg, type: "image/jpeg" as const }]]) }));
    const images = (pdf: Uint8Array) => (latin1(pdf).match(/\/Subtype\s*\/Image/g) ?? []).length;
    expect(images(plain)).toBe(0);
    expect(images(withPicture)).toBe(1);
  });
});
