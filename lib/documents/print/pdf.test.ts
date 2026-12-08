// The PDF printer (pdf.ts) on the fidelity fixture (fixtures.ts): every
// fixture prints to its number of A4 pages, every font in it is a real
// embedded TrueType subset of Rahat's own cuts and never drawn shapes (Type
// 3, #334), and where poppler's pdftotext is installed, every word of the
// document's plain words are in the PDF. It runs Chromium, so it runs where
// Rahat can print: on Linux (CI, Vercel's own kind of computer) with the
// serverless build, on a Mac with Google Chrome, or wherever
// RAHAT_CHROME_PATH names a browser. On Linux it never skips.

import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { testLimit } from "@/lib/test-time";
import { CREST, FIXTURES } from "./fixtures";
import { printablePage } from "./page";
import { closePrinter, printPdf } from "./pdf";
import { documentText } from "../editor/schema";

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
// The words of a text, without list markers, which each reader writes its own
// way, and without hyphens: pdftotext joins a word broken at its hyphen across
// two lines ("T-" then "shirts") and drops the hyphen.
const words = (s: string) =>
  s
    .replace(/[[\]•]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/^\d+\.$/.test(w))
    .map((w) => w.replace(/-/g, ""));

afterAll(async () => {
  await closePrinter();
});

describe.skipIf(!canPrint)("printing a document to PDF", () => {
  for (const fixture of FIXTURES) {
    it(`prints ${fixture.name} to ${fixture.pages} A4 pages in Rahat's own embedded fonts`, { timeout: testLimit(60_000) }, async () => {
      const body = fixture.body();
      const pdf = await printPdf(await printablePage({ title: fixture.name, body, font: "tinos" }));
      const raw = latin1(pdf);

      expect(raw.startsWith("%PDF-")).toBe(true);
      expect(pages(pdf)).toBe(fixture.pages);
      // A4 is 595 by 842 points (Chromium writes 594.96 by 841.92).
      expect(raw).toMatch(/\/MediaBox\s*\[\s*0\s+0\s+59[45](?:\.\d+)?\s+84[12](?:\.\d+)?\s*\]/);

      expect(raw).not.toMatch(/\/Subtype\s*\/Type3/);
      const names = fontNames(pdf);
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) expect(name).toMatch(/^[A-Z]{6}\+RahatDoc/);
      expect((raw.match(/\/FontFile2/g) ?? []).length).toBe((raw.match(/\/Subtype\s*\/CIDFontType2/g) ?? []).length);

      if (hasPdftotext) {
        const dir = mkdtempSync(path.join(tmpdir(), "rahat-print-"));
        writeFileSync(path.join(dir, "out.pdf"), pdf);
        // Spaces are left out of the comparison: pdftotext guesses them from where
        // the letters sit, and puts one inside a Hindi word after a vowel sign drawn
        // below its letter ("कृ पया" for "कृपया"), though the letters are all there.
        const printed = words(execFileSync("pdftotext", ["-enc", "UTF-8", path.join(dir, "out.pdf"), "-"], { encoding: "utf8" })).join("");
        for (const word of words(documentText(body))) expect(printed).toContain(word);
      }
    });
  }

  it("prints Hindi and the rupee in the Devanagari cut, behind each of the four document fonts", { timeout: testLimit(60_000) }, async () => {
    const body = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "शुल्क ₹ 150, Fee ₹ 150" }] }],
    };
    for (const font of ["tinos", "carlito", "arimo", "caladea"] as const) {
      const pdf = await printPdf(await printablePage({ title: "Fee", body, font }));
      const names = fontNames(pdf).map((n) => n.slice(7));
      expect(names.some((n) => n.startsWith("RahatDocDevanagari"))).toBe(true);
      expect(latin1(pdf)).not.toMatch(/\/Subtype\s*\/Type3/);
      // Caladea has no rupee sign; Tinos stands behind it.
      if (font === "caladea") expect(names.some((n) => n.startsWith("RahatDocTinos"))).toBe(true);
    }
  });

  // Found in the browser check of pull request 5 (2 November 2026): an empty
  // table row printed as a sliver. A blank line and an empty row keep one
  // line's height, as on the editor's page; measured where each word sits.
  it.skipIf(!hasPdftotext)("keeps a blank line and an empty table row one line tall", { timeout: testLimit(60_000) }, async () => {
    const para = (text?: string) => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
    const row = (text?: string) => ({ type: "tableRow", content: [{ type: "tableCell", content: [para(text)] }] });
    /** How far down the page the word "Below" sits, in points. */
    const below = async (content: object[]) => {
      const pdf = await printPdf(await printablePage({ title: "Lines", body: { type: "doc", content }, font: "tinos" }));
      const dir = mkdtempSync(path.join(tmpdir(), "rahat-print-"));
      writeFileSync(path.join(dir, "out.pdf"), pdf);
      const html = execFileSync("pdftotext", ["-bbox", path.join(dir, "out.pdf"), "-"], { encoding: "utf8" });
      const y = html.match(/yMin="([\d.]+)"[^>]*>Below</)?.[1];
      expect(y).toBeDefined();
      return Number(y);
    };
    // 12 pt text at a line height of 1.4 is 16.8 points a line.
    const gap = (await below([para("Above"), para(), para("Below")])) - (await below([para("Above"), para("Below")]));
    expect(gap).toBeGreaterThan(16);
    const table = (middle?: string) => [{ type: "table", content: [row("Name"), row(middle), row("Fee")] }, para("Below")];
    expect(Math.abs((await below(table())) - (await below(table("Ravi"))))).toBeLessThan(1);
  });

  it.skipIf(!hasPdftotext)("prints the school's letterhead at the top, its logos beside the centred name in the two-logo layout", { timeout: testLimit(60_000) }, async () => {
    const body = { type: "doc", content: [{ type: "letterhead" }, { type: "paragraph", content: [{ type: "text", text: "Dear parents," }] }] };
    const letterhead = { preset: "two_logos" as const, name: "Dev Public School", lines: ["Sector 4, Rohini, Delhi"], logo: CREST, boardLogo: CREST };
    const pdf = await printPdf(await printablePage({ title: "Letter", body, font: "tinos", letterhead }));
    expect((latin1(pdf).match(/\/Subtype\s*\/Image/g) ?? []).length).toBeGreaterThanOrEqual(1);
    const dir = mkdtempSync(path.join(tmpdir(), "rahat-print-"));
    writeFileSync(path.join(dir, "out.pdf"), pdf);
    const html = execFileSync("pdftotext", ["-bbox", path.join(dir, "out.pdf"), "-"], { encoding: "utf8" });
    const at = (word: string) => {
      const m = html.match(new RegExp(`xMin="([\\d.]+)" yMin="([\\d.]+)" xMax="([\\d.]+)"[^>]*>${word}<`));
      expect(m, word).toBeTruthy();
      return { xMin: Number(m![1]), y: Number(m![2]), xMax: Number(m![3]) };
    };
    const name = at("Public");
    expect(name.y).toBeLessThan(at("Sector").y);
    expect(at("Sector").y).toBeLessThan(at("Dear").y);
    // The name sits in the middle of the A4 page's 595 points.
    expect(Math.abs((name.xMin + name.xMax) / 2 - 595 / 2)).toBeLessThan(40);
  });

  it("asks nothing of the network, even for a page that tries", { timeout: testLimit(60_000) }, async () => {
    let asked = 0;
    const server = createServer((_req, res) => {
      asked += 1;
      res.end("");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const pdf = await printPdf(
        `<!doctype html><html><head><link rel="stylesheet" href="${at}/a.css"><style>@font-face{font-family:X;src:url(${at}/f.woff2)}</style></head>` +
          `<body style="font-family:X"><img src="${at}/x.png"><iframe src="${at}/frame"></iframe><p>Hello</p></body></html>`,
      );
      expect(latin1(pdf).startsWith("%PDF-")).toBe(true);
      expect(asked).toBe(0);
    } finally {
      server.close();
    }
  });
});
