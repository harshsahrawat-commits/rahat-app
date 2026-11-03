import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { EXAMPLE_CARD_CANDIDATES, EXAMPLE_CARD_EFFORT, MODEL_PRICES } from "@/lib/ai-models";
import { checkDocumentBody } from "./editor/schema";
import { EXAMPLE_FIXTURES } from "./example-fixtures";
import { layoutFromReading } from "./example-layout";
import { cardBlocks, readExampleCard, SYSTEM_PROMPT, type CardEffort, type ExampleInput } from "./example-reader";
import { unknownFields } from "./fields";
import { closePrinter, printPdf } from "./print/pdf";

/**
 * Rahat reading made-up school cards for real ("Show Rahat your card", pull
 * request 8), for the browser check and the owner's report: each card in
 * ./example-fixtures.ts is printed to a PDF, and one to a photo-like picture
 * (a little turned, on off-white paper, as a phone would take it), and each
 * is read once by each model the owner compares (EXAMPLE_CARD_CANDIDATES in
 * lib/ai-models.ts, at EXAMPLE_CARD_EFFORT), so the owner can choose the
 * card's model from what each got right, how long it took and what it cost
 * (the owner, 3 November 2026: "test in reality how each model would play
 * out and then decide").
 *
 * It writes, to one folder: the files it made (the browser check uploads the
 * same files), and report.json with everything sent and answered for each
 * card and model (the exact instructions and words sent, the model's whole
 * answer, the layout made from it, what was left for the admin, which records a careful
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
 * CARD_READING_MODELS, a comma-separated list, reads with only some of the
 * compared models (default: all of them). CARD_READING_FILES, a
 * comma-separated list of the files it makes (such as
 * sunrise-blank-photo.jpg), reads only those (default: every file).
 * report.json is written again after each reading, so a run cut short keeps
 * the readings already paid for. CARD_READING_EFFORT (low, medium or high)
 * tries another effort than EXAMPLE_CARD_EFFORT, to choose the card's effort
 * the same way its model was chosen.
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
const MODELS: string[] = process.env.CARD_READING_MODELS
  ? process.env.CARD_READING_MODELS.split(",").map((m) => m.trim()).filter(Boolean)
  : [...EXAMPLE_CARD_CANDIDATES];
const EFFORTS: readonly CardEffort[] = ["low", "medium", "high"];
const EFFORT = (process.env.CARD_READING_EFFORT || EXAMPLE_CARD_EFFORT) as CardEffort;
if (!EFFORTS.includes(EFFORT)) throw new Error(`CARD_READING_EFFORT is ${EFFORT}; it can be ${EFFORTS.join(", ")}.`);
const FILES: string[] | null = process.env.CARD_READING_FILES
  ? process.env.CARD_READING_FILES.split(",").map((f) => f.trim()).filter(Boolean)
  : null;
const unknownModel = MODELS.find((m) => !(EXAMPLE_CARD_CANDIDATES as readonly string[]).includes(m));
if (unknownModel) throw new Error(`CARD_READING_MODELS names ${unknownModel}, which is not one of ${EXAMPLE_CARD_CANDIDATES.join(", ")} (lib/ai-models.ts).`);
const dollarsFor = (model: string, usage: { inputTokens: number; outputTokens: number }) =>
  (usage.inputTokens * MODEL_PRICES[model]!.in + usage.outputTokens * MODEL_PRICES[model]!.out) / 1_000_000;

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
    // The cards set no background of their own. On the owner's Mac, Chrome drew the page dark (17 out of 255 in
    // the middle of the paper, 3 November 2026), and every model was handed a photo it could not read, so the
    // page says it is white paper, in light colours.
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
    await page.setContent(
      html.replace("@page { size: A4; margin: 14mm; }", "html { background: #ffffff; color-scheme: light; } body { margin: 70px; }"),
      { waitUntil: "load" },
    );
    return Buffer.from(await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 1240, height: 1754 } }));
  } finally {
    await browser.close();
  }
}

/**
 * A picture made to look like a phone's photo of the printed page: turned a
 * little, on off-white paper, softened. Anything see-through in the
 * screenshot is laid on white first, because JPEG has no see-through and
 * would make it black.
 */
async function asPhoto(picture: Buffer): Promise<Buffer> {
  return sharp(picture)
    .flatten({ background: "#ffffff" })
    .rotate(1.8, { background: "#efeadf" })
    .modulate({ brightness: 0.96 })
    .blur(0.6)
    .jpeg({ quality: 82 })
    .toBuffer();
}

type Totals = { readings: number; seconds: number; inputTokens: number; outputTokens: number; dollars: number };
type Report = {
  models: string[];
  effort: string;
  instructions: string;
  cards: unknown[];
  totals: Record<string, Totals>;
};

describe.skipIf(SKIP)("Rahat reading made-up school cards (live, costs a little)", () => {
  const report: Report = {
    models: MODELS,
    effort: EFFORT,
    instructions: SYSTEM_PROMPT,
    cards: [],
    totals: Object.fromEntries(MODELS.map((m) => [m, { readings: 0, seconds: 0, inputTokens: 0, outputTokens: 0, dollars: 0 }])),
  };

  const save = () => writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));

  afterAll(async () => {
    await closePrinter();
    save();
    const spent = Object.values(report.totals).reduce((sum, t) => sum + t.dollars, 0);
    console.info(`[cards] report and files in ${OUT}: ${report.cards.length} readings by ${MODELS.join(", ")} at ${EFFORT}, US$${spent.toFixed(4)}`);
  });

  it("prints each card, has each model read it once as a PDF (and one as a photo), and reports what came back", async () => {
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
    // A photo of a white page is mostly light. Stop before any paid call if it is not.
    const light = (await sharp(photo).stats()).channels.slice(0, 3).map((c) => c.mean);
    expect(Math.min(...light), `${blank.slug}-photo.jpg should be mostly white paper`).toBeGreaterThan(180);
    runs.push({ slug: blank.slug, kind: "photo", file: `${blank.slug}-photo.jpg`, input: { kind: "image", data: photo }, fixture: blank });

    const unknownFile = FILES?.find((f) => !runs.some((r) => r.file === f));
    expect(unknownFile, `CARD_READING_FILES names a file this run does not make: ${runs.map((r) => r.file).join(", ")}`).toBeUndefined();
    const toRead = FILES ? runs.filter((r) => FILES.includes(r.file)) : runs;

    for (const run of toRead) for (const model of MODELS) {
      const started = Date.now();
      const read = await readExampleCard(run.input, model, EFFORT);
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      expect.soft(read.ok, `${run.file} by ${model}: ${read.ok ? "" : read.reason}`).toBe(true);
      if (!read.ok) {
        report.cards.push({ card: run.fixture.about, file: run.file, kind: run.kind, model, seconds, failed: read.reason });
        save();
        continue;
      }
      const made = layoutFromReading(read.reading);
      const checked = checkDocumentBody(made.body);
      expect.soft(checked.ok, `${run.file} by ${model}`).toBe(true);
      expect.soft(unknownFields(made.body), `${run.file} by ${model}`).toEqual([]);

      const keys = new Set<string>();
      const walk = (node: unknown) => {
        const n = node as { type?: string; attrs?: { key?: string }; content?: unknown[] };
        if (n.type === "field" && n.attrs?.key) keys.add(n.attrs.key);
        n.content?.forEach(walk);
      };
      walk(made.body);
      const text = JSON.stringify(made.body).toLowerCase();
      const left = made.unplaced.map((u) => u.label.toLowerCase());
      const dollars = dollarsFor(model, read.usage);
      const totals = report.totals[model]!;
      totals.readings += 1;
      totals.seconds += seconds;
      totals.inputTokens += read.usage.inputTokens;
      totals.outputTokens += read.usage.outputTokens;
      totals.dollars += dollars;
      const sent = (await cardBlocks(run.input)).map((b) => (b.type === "text" ? { type: "text", text: b.text } : { type: b.type, file: run.file }));
      report.cards.push({
        card: run.fixture.about,
        file: run.file,
        kind: run.kind,
        model,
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
      save();
    }
  }, 3_600_000);
});
