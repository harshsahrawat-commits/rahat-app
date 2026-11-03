import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { EXAMPLE_DOCUMENT_CANDIDATES, MODEL_PRICES } from "@/lib/ai-models";
import { DOCUMENT_FIXTURES, type DocumentFixture } from "./document-fixtures";
import { checkDocumentBody } from "./editor/schema";
import { layoutFromReading } from "./example-layout";
import { documentBlocks, documentPrompt, readExampleDocument, type CardEffort } from "./example-reader";
import { exampleUpload, type ExampleUpload } from "./example-uploads";
import { layoutNeeds, unknownFields } from "./fields";
import { closePrinter } from "./print/pdf";
import { SCHOOL_DOCUMENT_KINDS } from "./school-documents";

/**
 * Rahat reading made-up school documents for real ("Show Rahat your
 * document"), for the owner's report: each document in ./document-fixtures.ts
 * (a bonafide certificate, a character certificate, a transfer certificate,
 * a letter to parents, a consent form and a circular) is made into the file a
 * school would upload (a PDF, a phone's photo or a Word file;
 * example-uploads.ts) and read once by each model the owner compares, each
 * at its own effort (EXAMPLE_DOCUMENT_CANDIDATES in lib/ai-models.ts: Opus
 * 5.5 at low and Sonnet 5.5 at medium), with the kind the admin would choose.
 * The owner chooses the documents' model from what each got right, how long
 * it took and what it cost (the owner's answer 3a of 3 November 2026).
 *
 * It writes, to one folder: the files it made (the browser check can upload
 * the same files), and report.json with everything sent and answered for
 * each document and model (the exact instructions for the kind, the words
 * sent, the model's whole answer, the layout made from it, what was left for
 * the admin, which records a careful reading places and which it missed,
 * whether the page then asks for a child and a term as a careful reading
 * would, any detail of the invented child that reached the layout, the
 * tokens and the cost). The owner asked for that full report after every
 * paid test (1 November 2026).
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key, which need the
 * owner's budget first. Run it by hand, with ANTHROPIC_API_KEY in .env.local:
 *
 *   npm run documents:read
 *
 * EXAMPLE_DOCUMENTS_OUT names the folder (default: the system's temporary
 * folder). DOCUMENT_READING_MODELS, a comma-separated list, reads with only
 * some of the compared models (default: all of them). DOCUMENT_READING_FILES,
 * a comma-separated list of the files it makes (such as consent-form.pdf),
 * reads only those (default: every file). DOCUMENT_READING_BUDGET (US$,
 * default 0.75) stops before the next reading once the run has spent that
 * much, so the owner's budget holds with at most one reading over it.
 * report.json is written again after each reading, so a run cut short keeps
 * the readings already paid for.
 * It asserts only that every document was answered with a page Rahat can
 * keep; the rest is for the owner to judge.
 */

if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_DOCUMENT_READING !== "0" || !process.env.ANTHROPIC_API_KEY;
const OUT = process.env.EXAMPLE_DOCUMENTS_OUT || join(tmpdir(), "rahat-example-documents");
const ALL = EXAMPLE_DOCUMENT_CANDIDATES.map((c) => ({ model: c.model as string, effort: c.effort as CardEffort }));
const NAMED: string[] | null = process.env.DOCUMENT_READING_MODELS
  ? process.env.DOCUMENT_READING_MODELS.split(",").map((m) => m.trim()).filter(Boolean)
  : null;
const unknownModel = NAMED?.find((m) => !ALL.some((c) => c.model === m));
if (unknownModel) throw new Error(`DOCUMENT_READING_MODELS names ${unknownModel}, which is not one of ${ALL.map((c) => c.model).join(", ")} (lib/ai-models.ts).`);
const MODELS = NAMED ? ALL.filter((c) => NAMED.includes(c.model)) : ALL;
const FILES: string[] | null = process.env.DOCUMENT_READING_FILES
  ? process.env.DOCUMENT_READING_FILES.split(",").map((f) => f.trim()).filter(Boolean)
  : null;
const BUDGET = Number(process.env.DOCUMENT_READING_BUDGET || "0.75");
if (!(BUDGET > 0)) throw new Error(`DOCUMENT_READING_BUDGET is ${process.env.DOCUMENT_READING_BUDGET}; it is a number of US dollars above 0.`);
const dollarsFor = (model: string, usage: { inputTokens: number; outputTokens: number }) =>
  (usage.inputTokens * MODEL_PRICES[model]!.in + usage.outputTokens * MODEL_PRICES[model]!.out) / 1_000_000;

type Totals = { readings: number; seconds: number; inputTokens: number; outputTokens: number; dollars: number };
type Report = {
  models: { model: string; effort: string }[];
  budget: number;
  instructions: Record<string, string>;
  documents: unknown[];
  notRead: string[];
  totals: Record<string, Totals>;
};

/** Every record's key in a layout. */
function recordsIn(body: unknown): Set<string> {
  const keys = new Set<string>();
  const walk = (node: unknown) => {
    const n = node as { type?: string; attrs?: { key?: string }; content?: unknown[] };
    if (n.type === "field" && n.attrs?.key) keys.add(n.attrs.key);
    n.content?.forEach(walk);
  };
  walk(body);
  return keys;
}

describe.skipIf(SKIP)("Rahat reading made-up school documents (live, costs a little)", () => {
  const report: Report = {
    models: MODELS,
    budget: BUDGET,
    // The instructions differ only by the kind's own words, so each kind's are kept whole.
    instructions: Object.fromEntries(SCHOOL_DOCUMENT_KINDS.map((k) => [k, documentPrompt(k)])),
    documents: [],
    notRead: [],
    totals: Object.fromEntries(MODELS.map((c) => [c.model, { readings: 0, seconds: 0, inputTokens: 0, outputTokens: 0, dollars: 0 }])),
  };

  const save = () => writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));

  afterAll(async () => {
    await closePrinter();
    save();
    const spent = Object.values(report.totals).reduce((sum, t) => sum + t.dollars, 0);
    console.info(`[documents] report and files in ${OUT}: ${report.documents.length} readings by ${MODELS.map((c) => `${c.model} at ${c.effort}`).join(", ")}, US$${spent.toFixed(4)}`);
  });

  it("makes each document into the file a school would upload, has each model read it once, and reports what came back", async () => {
    mkdirSync(OUT, { recursive: true });
    const runs: { fixture: DocumentFixture; made: ExampleUpload }[] = [];
    for (const fixture of DOCUMENT_FIXTURES) {
      const made = await exampleUpload(fixture.slug, fixture.html, fixture.as);
      writeFileSync(join(OUT, made.file), made.bytes);
      runs.push({ fixture, made });
    }
    const unknownFile = FILES?.find((f) => !runs.some((r) => r.made.file === f));
    expect(unknownFile, `DOCUMENT_READING_FILES names a file this run does not make: ${runs.map((r) => r.made.file).join(", ")}`).toBeUndefined();
    const toRead = FILES ? runs.filter((r) => FILES.includes(r.made.file)) : runs;

    for (const { fixture, made } of toRead) for (const { model, effort } of MODELS) {
      const spent = Object.values(report.totals).reduce((sum, t) => sum + t.dollars, 0);
      if (spent >= BUDGET) {
        report.notRead.push(`${made.file} by ${model}: the run had spent US$${spent.toFixed(4)} of its US$${BUDGET.toFixed(2)}`);
        save();
        continue;
      }
      const started = Date.now();
      const read = await readExampleDocument(made.input, fixture.kind, model, effort);
      const seconds = Math.round((Date.now() - started) / 100) / 10;
      expect.soft(read.ok, `${made.file} by ${model}: ${read.ok ? "" : read.reason}`).toBe(true);
      if (!read.ok) {
        report.documents.push({ document: fixture.about, kind: fixture.kind, file: made.file, as: fixture.as, model, effort, seconds, failed: read.reason });
        save();
        continue;
      }
      const totals = report.totals[model]!;
      const dollars = dollarsFor(model, read.usage);
      totals.readings += 1;
      totals.seconds += seconds;
      totals.inputTokens += read.usage.inputTokens;
      totals.outputTokens += read.usage.outputTokens;
      totals.dollars += dollars;
      const sent = (await documentBlocks(made.input)).map((b) => (b.type === "text" ? { type: "text", text: b.text } : { type: b.type, file: made.file }));
      if (!read.reading.is_document) {
        // Every page here is a school document: saying otherwise is a wrong answer, kept whole for the report.
        expect.soft(read.reading.is_document, `${made.file} by ${model} said it is not a school document`).toBe(true);
        report.documents.push({ document: fixture.about, kind: fixture.kind, file: made.file, as: fixture.as, model, effort, sent, seconds, usage: read.usage, dollars, answer: read.reading, saidNotADocument: true });
        save();
        continue;
      }

      const layout = layoutFromReading(read.reading);
      expect.soft(checkDocumentBody(layout.body).ok, `${made.file} by ${model}`).toBe(true);
      expect.soft(unknownFields(layout.body), `${made.file} by ${model}`).toEqual([]);
      const keys = recordsIn(layout.body);
      const text = JSON.stringify(layout.body).toLowerCase();
      const left = layout.unplaced.map((u) => u.label.toLowerCase());
      const needs = layoutNeeds(layout.body);
      const expected = fixture.expect;
      report.documents.push({
        document: fixture.about,
        kind: fixture.kind,
        file: made.file,
        as: fixture.as,
        model,
        effort,
        bytes: made.bytes.byteLength,
        sent,
        seconds,
        usage: read.usage,
        dollars: Math.round(dollars * 10000) / 10000,
        answer: read.reading,
        layout: layout.body,
        leftForAdmin: layout.unplaced,
        placed: layout.placed,
        check: {
          recordsPlaced: expected.records.filter((k) => keys.has(k)),
          recordsMissed: expected.records.filter((k) => !keys.has(k)),
          otherRecordsPlaced: [...keys].filter((k) => !expected.records.includes(k)),
          leftAsExpected: expected.leftForAdmin.filter((l) => left.some((x) => x.includes(l.toLowerCase()))),
          notLeft: expected.leftForAdmin.filter((l) => !left.some((x) => x.includes(l.toLowerCase()))),
          childDetailsCopied: expected.neverCopied.filter((w) => text.includes(w.toLowerCase())),
          needs,
          needsAsExpected: needs.child === expected.needs.child && needs.term === expected.needs.term,
        },
      });
      save();
    }
  }, 3_600_000);
});
