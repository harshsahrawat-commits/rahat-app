import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_MODEL, EXAMPLE_CARD_EFFORT } from "@/lib/ai-models";
import { checkDocumentBody } from "./editor/schema";
import { EXAMPLE_FIXTURES } from "./example-fixtures";
import { layoutFromReading } from "./example-layout";
import { cardBlocks, readExampleCard, SYSTEM_PROMPT, type ExampleInput } from "./example-reader";
import { unknownFields } from "./fields";
import { closePrinter, printPdf } from "./print/pdf";

/**
 * Rahat reading made-up school cards for real ("Show Rahat your card", pull
 * request 8), for the browser check and the owner's report: each card in
 * ./example-fixtures.ts is printed to a PDF, and one to a photo-like picture
 * (a little turned, on off-white paper, as a phone would take it), and Rahat
 * reads each kind once with the model and effort lib/ai-models.ts names.
 *
 * It writes, to one folder: the files it made (the browser check uploads the
 * same files), and report.json with everything sent and answered for each
 * card (the exact instructions and words sent, the model's whole answer, the
 * layout made from it, what was left for the admin, which records a careful
 * reading places and which it missed, any detail of the invented child that
 * reached the layout, the tokens and the cost). The owner asked for that
 * full report after every paid test (1 November 2026).
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key, which need the
 * owner's budget first. Run it by hand, with ANTHROPIC_API_KEY in .env.local:
 *
 *   npm run cards:read
 *
 * EXAMPLE_CARDS_OUT names the folder (default: the system's temporary folder).
 * It asserts only that every card was answered with a page Rahat can keep;
 * the rest is for the owner to judge.
 */

if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_CARD_READING !== "0" || !process.env.ANTHROPIC_API_KEY;
const OUT = process.env.EXAMPLE_CARDS_OUT || join(tmpdir(), "rahat-example-cards");
// Claude Sonnet 5.5's price per token (Anthropic's pricing, read through the claude-api skill on 2 November 2026): US$2 per million in, US$10 per million out.
const DOLLARS_IN = 2 / 1_000_000;
const DOLLARS_OUT = 10 / 1_000_000;

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/** The first page of a card as a picture, drawn by the same Chrome the PDFs print with. */
async function firstPagePicture(html: string): Promise<Buffer> {
  const { default: puppeteer } = await import("puppeteer-core");
  const own = process.env.RAHAT_CHROME_PATH || (process.platform === "darwin" && existsSync(MAC_CHROME) ? MAC_CHROME : "");
  const browser = own
    ? await puppeteer.launch({ executablePath: own, headless: true })
    : await (async () => {
        const { default: chromium } = await import("@sparticuz/chromium");
        return puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: "shell" });
      })();
  try {
    const page = await browser.newPage();
    // An A4 page at about 150 dots to the inch.
    await page.setViewport({ width: 1240, height: 1754, deviceScaleFactor: 1 });
    await page.setContent(html.replace("@page { size: A4; margin: 14mm; }", "body { margin: 70px; }"), { waitUntil: "load" });
    return Buffer.from(await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 1240, height: 1754 } }));
  } finally {
    await browser.close();
  }
}

/** A picture made to look like a phone's photo of the printed page: turned a little, on off-white paper, softened. */
async function asPhoto(picture: Buffer): Promise<Buffer> {
  return sharp(picture).rotate(1.8, { background: "#efeadf" }).modulate({ brightness: 0.96 }).blur(0.6).jpeg({ quality: 82 }).toBuffer();
}

type Report = {
  model: string;
  effort: string;
  instructions: string;
  cards: unknown[];
  totals: { inputTokens: number; outputTokens: number; dollars: number };
};

describe.skipIf(SKIP)("Rahat reading made-up school cards (live, costs a little)", () => {
  const report: Report = { model: DEFAULT_MODEL, effort: EXAMPLE_CARD_EFFORT, instructions: SYSTEM_PROMPT, cards: [], totals: { inputTokens: 0, outputTokens: 0, dollars: 0 } };

  afterAll(async () => {
    await closePrinter();
    writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
    console.info(`[cards] report and files in ${OUT}: ${report.cards.length} readings, US$${report.totals.dollars.toFixed(4)}`);
  });

  it("prints each card, reads it once as a PDF (and one as a photo), and reports what came back", async () => {
    mkdirSync(OUT, { recursive: true });
    const runs: { slug: string; kind: "pdf" | "photo"; file: string; input: ExampleInput; fixture: (typeof EXAMPLE_FIXTURES)[number] }[] = [];
    for (const fixture of EXAMPLE_FIXTURES) {
      const pdf = Buffer.from(await printPdf(fixture.html));
      const pdfFile = `${fixture.slug}.pdf`;
      writeFileSync(join(OUT, pdfFile), pdf);
      runs.push({ slug: fixture.slug, kind: "pdf", file: pdfFile, input: { kind: "pdf", data: pdf }, fixture });
    }
    // One photo: the blank card, the shape a school is most likely to photograph.
    const blank = EXAMPLE_FIXTURES.find((f) => f.slug === "sunrise-blank")!;
    const photo = await asPhoto(await firstPagePicture(blank.html));
    writeFileSync(join(OUT, `${blank.slug}-photo.jpg`), photo);
    runs.push({ slug: blank.slug, kind: "photo", file: `${blank.slug}-photo.jpg`, input: { kind: "image", data: photo }, fixture: blank });

    for (const run of runs) {
      const started = Date.now();
      const read = await readExampleCard(run.input);
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      expect(read.ok, `${run.file}: ${read.ok ? "" : read.reason}`).toBe(true);
      if (!read.ok) continue;
      const made = layoutFromReading(read.reading);
      const checked = checkDocumentBody(made.body);
      expect(checked.ok, run.file).toBe(true);
      expect(unknownFields(made.body), run.file).toEqual([]);

      const keys = new Set<string>();
      const walk = (node: unknown) => {
        const n = node as { type?: string; attrs?: { key?: string }; content?: unknown[] };
        if (n.type === "field" && n.attrs?.key) keys.add(n.attrs.key);
        n.content?.forEach(walk);
      };
      walk(made.body);
      const text = JSON.stringify(made.body).toLowerCase();
      const left = made.unplaced.map((u) => u.label.toLowerCase());
      const dollars = read.usage.inputTokens * DOLLARS_IN + read.usage.outputTokens * DOLLARS_OUT;
      report.totals.inputTokens += read.usage.inputTokens;
      report.totals.outputTokens += read.usage.outputTokens;
      report.totals.dollars += dollars;
      const sent = (await cardBlocks(run.input)).map((b) => (b.type === "text" ? { type: "text", text: b.text } : { type: b.type, file: run.file }));
      report.cards.push({
        card: run.fixture.about,
        file: run.file,
        kind: run.kind,
        bytes: run.input.kind === "html" ? run.input.html.length : run.input.data.byteLength,
        sent,
        seconds,
        usage: read.usage,
        dollars: Math.round(dollars * 10000) / 10000,
        answer: read.reading,
        layout: made.body,
        leftForAdmin: made.unplaced,
        placed: made.placed,
        check: {
          recordsPlaced: run.fixture.expect.records.filter((k) => keys.has(k)),
          recordsMissed: run.fixture.expect.records.filter((k) => !keys.has(k)),
          otherRecordsPlaced: [...keys].filter((k) => !run.fixture.expect.records.includes(k)),
          leftAsExpected: run.fixture.expect.leftForAdmin.filter((l) => left.some((x) => x.includes(l.toLowerCase()))),
          notLeft: run.fixture.expect.leftForAdmin.filter((l) => !left.some((x) => x.includes(l.toLowerCase()))),
          childDetailsCopied: run.fixture.expect.neverCopied.filter((w) => text.includes(w.toLowerCase())),
        },
      });
    }
  }, 900_000);
});
