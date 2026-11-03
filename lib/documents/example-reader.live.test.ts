import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { EXAMPLE_CARD_CANDIDATES, EXAMPLE_CARD_EFFORT, EXAMPLE_CARD_MODEL, MODEL_PRICES } from "@/lib/ai-models";
import { checkDocumentBody } from "./editor/schema";
import { EXAMPLE_FIXTURES, type ExampleFixture } from "./example-fixtures";
import { layoutFromReading } from "./example-layout";
import { cardBlocks, readExampleCard, SYSTEM_PROMPT, type CardEffort, type ExampleInput } from "./example-reader";
import { exampleUpload } from "./example-uploads";
import { unknownFields } from "./fields";
import { closePrinter } from "./print/pdf";

/**
 * Rahat reading made-up school cards for real ("Show Rahat your card", pull
 * request 8), for the browser check and the owner's report: each card in
 * ./example-fixtures.ts is made into the file a school would upload (a PDF,
 * a photo-like picture, a little turned on off-white paper as a phone would
 * take it, or a Word file; example-uploads.ts), the blank Sunrise card a
 * photo as well, and each is read once by the card's model
 * (EXAMPLE_CARD_MODEL in lib/ai-models.ts, at EXAMPLE_CARD_EFFORT) or by each
 * model the owner compares (EXAMPLE_CARD_CANDIDATES), so the owner can
 * judge what each got right, how long it took and what it cost (the owner,
 * 3 November 2026: "test in reality how each model would play out and then
 * decide"; Opus 5.5 at low was chosen that way). NEXTGEN_CARDS adds the
 * NextGen school's own cards, which live only on the owner's Mac (the
 * owner's answer 3a of 3 November 2026: NextGen's four cards beside four
 * made-up ones).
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
 * CARD_READING_MODELS, a comma-separated list of the compared models, reads
 * with those instead of the card's model. CARD_READING_FILES, a
 * comma-separated list of the files it makes (such as
 * sunrise-blank-photo.jpg), reads only those (default: every file).
 * NEXTGEN_CARDS, a comma-separated list of PDF files, reads those cards too,
 * for which the report lists what was placed and left without a careful
 * reading to compare with. CARD_READING_BUDGET (US$, default 1.00) stops
 * before the next reading once the run has spent that much, so the owner's
 * budget holds with at most one reading over it.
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
  : [EXAMPLE_CARD_MODEL];
const EFFORTS: readonly CardEffort[] = ["low", "medium", "high"];
const EFFORT = (process.env.CARD_READING_EFFORT || EXAMPLE_CARD_EFFORT) as CardEffort;
if (!EFFORTS.includes(EFFORT)) throw new Error(`CARD_READING_EFFORT is ${EFFORT}; it can be ${EFFORTS.join(", ")}.`);
const FILES: string[] | null = process.env.CARD_READING_FILES
  ? process.env.CARD_READING_FILES.split(",").map((f) => f.trim()).filter(Boolean)
  : null;
const NEXTGEN: string[] = (process.env.NEXTGEN_CARDS ?? "").split(",").map((f) => f.trim()).filter(Boolean);
const BUDGET = Number(process.env.CARD_READING_BUDGET || "1.00");
if (!(BUDGET > 0)) throw new Error(`CARD_READING_BUDGET is ${process.env.CARD_READING_BUDGET}; it is a number of US dollars above 0.`);
const unknownModel = MODELS.find((m) => !(EXAMPLE_CARD_CANDIDATES as readonly string[]).includes(m));
if (unknownModel) throw new Error(`CARD_READING_MODELS names ${unknownModel}, which is not one of ${EXAMPLE_CARD_CANDIDATES.join(", ")} (lib/ai-models.ts).`);
const dollarsFor = (model: string, usage: { inputTokens: number; outputTokens: number }) =>
  (usage.inputTokens * MODEL_PRICES[model]!.in + usage.outputTokens * MODEL_PRICES[model]!.out) / 1_000_000;

type Totals = { readings: number; seconds: number; inputTokens: number; outputTokens: number; dollars: number };
type Report = {
  models: string[];
  effort: string;
  budget: number;
  instructions: string;
  cards: unknown[];
  notRead: string[];
  totals: Record<string, Totals>;
};

describe.skipIf(SKIP)("Rahat reading made-up school cards (live, costs a little)", () => {
  const report: Report = {
    models: MODELS,
    effort: EFFORT,
    budget: BUDGET,
    instructions: SYSTEM_PROMPT,
    cards: [],
    notRead: [],
    totals: Object.fromEntries(MODELS.map((m) => [m, { readings: 0, seconds: 0, inputTokens: 0, outputTokens: 0, dollars: 0 }])),
  };

  const save = () => writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));

  afterAll(async () => {
    await closePrinter();
    save();
    const spent = Object.values(report.totals).reduce((sum, t) => sum + t.dollars, 0);
    console.info(`[cards] report and files in ${OUT}: ${report.cards.length} readings by ${MODELS.join(", ")} at ${EFFORT}, US$${spent.toFixed(4)}`);
  });

  it("makes each card into the file a school would upload, has each model read it once, and reports what came back", async () => {
    mkdirSync(OUT, { recursive: true });
    const runs: { kind: "pdf" | "photo" | "word"; file: string; input: ExampleInput; about: string; fixture: ExampleFixture | null }[] = [];
    for (const fixture of EXAMPLE_FIXTURES) {
      const as = fixture.as ?? "pdf";
      const made = await exampleUpload(fixture.slug, fixture.html, as);
      writeFileSync(join(OUT, made.file), made.bytes);
      runs.push({ kind: as, file: made.file, input: made.input, about: fixture.about, fixture });
    }
    // The blank card as a photo too, the shape a school is most likely to photograph.
    const blank = EXAMPLE_FIXTURES.find((f) => f.slug === "sunrise-blank")!;
    const photo = await exampleUpload(blank.slug, blank.html, "photo");
    writeFileSync(join(OUT, photo.file), photo.bytes);
    runs.push({ kind: "photo", file: photo.file, input: photo.input, about: blank.about, fixture: blank });
    // NextGen's own cards, as the PDFs its package holds.
    for (const path of NEXTGEN) {
      const data = readFileSync(path);
      expect(data.subarray(0, 5).toString(), `${path} should be a PDF`).toBe("%PDF-");
      runs.push({ kind: "pdf", file: basename(path), input: { kind: "pdf", data }, about: `NextGen Public School's own card, ${basename(path)}`, fixture: null });
    }

    const unknownFile = FILES?.find((f) => !runs.some((r) => r.file === f));
    expect(unknownFile, `CARD_READING_FILES names a file this run does not make: ${runs.map((r) => r.file).join(", ")}`).toBeUndefined();
    const toRead = FILES ? runs.filter((r) => FILES.includes(r.file)) : runs;

    for (const run of toRead) for (const model of MODELS) {
      const spent = Object.values(report.totals).reduce((sum, t) => sum + t.dollars, 0);
      if (spent >= BUDGET) {
        report.notRead.push(`${run.file} by ${model}: the run had spent US$${spent.toFixed(4)} of its US$${BUDGET.toFixed(2)}`);
        save();
        continue;
      }
      const started = Date.now();
      const read = await readExampleCard(run.input, model, EFFORT);
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      expect.soft(read.ok, `${run.file} by ${model}: ${read.ok ? "" : read.reason}`).toBe(true);
      if (!read.ok) {
        report.cards.push({ card: run.about, file: run.file, kind: run.kind, model, seconds, failed: read.reason });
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
      const expected = run.fixture?.expect;
      report.cards.push({
        card: run.about,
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
        check: expected
          ? {
              recordsPlaced: expected.records.filter((k) => keys.has(k)),
              recordsMissed: expected.records.filter((k) => !keys.has(k)),
              otherRecordsPlaced: [...keys].filter((k) => !expected.records.includes(k)),
              leftAsExpected: expected.leftForAdmin.filter((l) => left.some((x) => x.includes(l.toLowerCase()))),
              notLeft: expected.leftForAdmin.filter((l) => !left.some((x) => x.includes(l.toLowerCase()))),
              childDetailsCopied: expected.neverCopied.filter((w) => text.includes(w.toLowerCase())),
            }
          : { recordsPlaced: [...keys], note: "NextGen's own card: no careful reading to compare with; the owner compares the layout with the card." },
      });
      save();
    }
  }, 3_600_000);
});
