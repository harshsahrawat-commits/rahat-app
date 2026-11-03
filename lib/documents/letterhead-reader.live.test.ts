import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { LETTERHEAD_CANDIDATES, LETTERHEAD_EFFORT, MODEL_PRICES } from "@/lib/ai-models";
import type { CardEffort } from "./example-reader";
import type { DocumentFont } from "./fonts";
import { EXAMPLE_FIXTURES, LETTERHEAD_PAGES, type ExpectedLetterhead } from "./example-fixtures";
import { asPhoto, asScan, firstPagePicture, markLogos, overlap, paintedBoxes, withFontFaces, type Box } from "./example-pictures";
import { cutLogo, logoRegion } from "./letterhead-cut";
import { LETTERHEAD_PROMPT, letterheadBlocks, letterheadPicture, letterheadWords, readLetterhead, type LogoBoxReading } from "./letterhead-reader";

/**
 * Rahat reading made-up letterheads for real ("Read it from your paper", the
 * documents' core, pull request 8, part 2), so the owner can choose the
 * letterhead's model from what each got right, how long it took and what it
 * cost, as the card's model was chosen (the owner, 3 November 2026: "test in
 * reality how each model would play out and then decide").
 *
 * Each page is read once by each model in LETTERHEAD_CANDIDATES
 * (lib/ai-models.ts) at LETTERHEAD_EFFORT: the filled card's first page as
 * the admin's browser would draw a PDF's (centred, one logo), a phone-like
 * photo of the blank card (the logo on the left), a circular under a
 * letterhead with two logos, the board's on the left, and five harder pages
 * added after the first comparison found all three models right on those
 * three (LETTERHEAD_PAGES in example-fixtures.ts: a crowded letterhead with
 * a coloured crest, a poor scan, a coloured band, a Hindi name above the
 * English, a note with no letterhead). For each it checks whether a
 * letterhead was seen, the name, the layout, the font where the page sets
 * one, the words the lines must carry and must not (the page's title, a
 * date, a child), and how well each logo's box sits on the logo: the page is
 * drawn again with its logos painted one colour, and the box is measured
 * against the paint (1 is the same box, 0 no overlap). The logos cut from
 * each box are saved beside the report.
 *
 * It writes report.json to one folder with everything sent and answered for
 * each page and model (the exact instructions and words, the picture's size,
 * the model's whole answer, the form as it would be filled, the logo boxes
 * and their overlap, the tokens and the cost), again after each reading, so
 * a run cut short keeps what was paid for. The owner asked for that full
 * report after every paid test (1 November 2026).
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key. Run it by hand,
 * with ANTHROPIC_API_KEY in .env.local:
 *
 *   npm run letterheads:read
 *
 * LETTERHEADS_OUT names the folder (default: the system's temporary folder).
 * LETTERHEAD_READING_MODELS, a comma-separated list, reads with only some of
 * the compared models; LETTERHEAD_READING_PAGES, a comma-separated list of
 * the pages' short names, reads only those pages; LETTERHEAD_READING_EFFORT
 * (low, medium or high) tries another effort than LETTERHEAD_EFFORT. It
 * asserts only that every page was answered; the rest is for the owner to
 * judge.
 */

if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_LETTERHEAD_READING !== "0" || !process.env.ANTHROPIC_API_KEY;
const OUT = process.env.LETTERHEADS_OUT || join(tmpdir(), "rahat-letterheads");
const MODELS: string[] = process.env.LETTERHEAD_READING_MODELS
  ? process.env.LETTERHEAD_READING_MODELS.split(",").map((m) => m.trim()).filter(Boolean)
  : [...LETTERHEAD_CANDIDATES];
const unknownModel = MODELS.find((m) => !(LETTERHEAD_CANDIDATES as readonly string[]).includes(m));
if (unknownModel) throw new Error(`LETTERHEAD_READING_MODELS names ${unknownModel}, which is not one of ${LETTERHEAD_CANDIDATES.join(", ")} (lib/ai-models.ts).`);
const PAGES: string[] | null = process.env.LETTERHEAD_READING_PAGES
  ? process.env.LETTERHEAD_READING_PAGES.split(",").map((p) => p.trim()).filter(Boolean)
  : null;
const EFFORTS: readonly CardEffort[] = ["low", "medium", "high"];
const EFFORT = (process.env.LETTERHEAD_READING_EFFORT || LETTERHEAD_EFFORT) as CardEffort;
if (!EFFORTS.includes(EFFORT)) throw new Error(`LETTERHEAD_READING_EFFORT is ${EFFORT}; it can be ${EFFORTS.join(", ")}.`);
const dollarsFor = (model: string, usage: { inputTokens: number; outputTokens: number }) =>
  (usage.inputTokens * MODEL_PRICES[model]!.in + usage.outputTokens * MODEL_PRICES[model]!.out) / 1_000_000;

type Kind = "pdf page" | "photo" | "scan";
type Page = { slug: string; about: string; file: string; kind: Kind; expected: ExpectedLetterhead; picture: Buffer; logo: Box | null; boardLogo: Box | null };

/** The picture of a page and where its logos really are in it, at the size the picture is read at. */
async function pageOf(source: { slug: string; about: string; letterhead: ExpectedLetterhead; html: string; font?: DocumentFont }, kind: Kind): Promise<Page> {
  const html = await withFontFaces(source.html, source.font);
  const make = async (h: string) => {
    const drawn = await firstPagePicture(h);
    return kind === "photo" ? asPhoto(drawn) : kind === "scan" ? asScan(drawn) : drawn;
  };
  const plain = await make(html);
  const read = await letterheadPicture(plain);
  const truth = async (className: string, expected: boolean) => {
    if (!expected) return null;
    const boxes = await paintedBoxes(await make(markLogos(html, className)), read.width);
    expect(boxes, `${source.slug}: the painted .${className} should be found once`).toHaveLength(1);
    return boxes[0]!;
  };
  return {
    slug: source.slug,
    about: source.about,
    file: `${source.slug}-${kind === "photo" ? "photo.jpg" : kind === "scan" ? "scan.jpg" : "page-1.png"}`,
    kind,
    expected: source.letterhead,
    picture: plain,
    logo: await truth("logo", source.letterhead.logo),
    boardLogo: await truth("board", source.letterhead.boardLogo),
  };
}

const boxOf = (b: LogoBoxReading): Box | null => (b.found ? { left: b.left, top: b.top, right: b.right, bottom: b.bottom } : null);

type Totals = { readings: number; seconds: number; inputTokens: number; outputTokens: number; dollars: number };

describe.skipIf(SKIP)("Rahat reading made-up letterheads (live, costs a little)", () => {
  it("has each model read each page's letterhead once, and reports what came back", async () => {
    mkdirSync(OUT, { recursive: true });
    const filled = EXAMPLE_FIXTURES.find((f) => f.slug === "green-valley-filled")!;
    const blank = EXAMPLE_FIXTURES.find((f) => f.slug === "sunrise-blank")!;
    const sources = [
      { source: filled, kind: "pdf page" as Kind },
      { source: blank, kind: "photo" as Kind },
      ...LETTERHEAD_PAGES.map((p) => ({ source: p, kind: p.kind ?? ("pdf page" as Kind) })),
    ].filter((p) => !PAGES || PAGES.includes(p.source.slug));
    const unknownPage = PAGES?.find((slug) => !sources.some((p) => p.source.slug === slug));
    if (unknownPage) throw new Error(`LETTERHEAD_READING_PAGES names ${unknownPage}, which is not one of the pages.`);
    // One page at a time: each is drawn in Chrome up to three times.
    const pages: Page[] = [];
    for (const { source, kind } of sources) pages.push(await pageOf(source, kind));

    const report = {
      models: MODELS,
      effort: EFFORT,
      instructions: LETTERHEAD_PROMPT,
      pages: [] as unknown[],
      totals: Object.fromEntries(MODELS.map((m) => [m, { readings: 0, seconds: 0, inputTokens: 0, outputTokens: 0, dollars: 0 } as Totals])),
    };
    const save = () => writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));

    for (const page of pages) {
      writeFileSync(join(OUT, page.file), page.picture);
      const picture = await letterheadPicture(page.picture);
      // Each page's logo, cut from where it really is, for the owner to compare each model's cut with.
      for (const [which, box] of [["logo", page.logo], ["board-logo", page.boardLogo]] as const) {
        if (!box) continue;
        const region = logoRegion({ found: true, ...box }, picture);
        if (region) writeFileSync(join(OUT, `${page.slug}-${which}-true.png`), await sharp(picture.jpeg).extract(region).png().toBuffer());
      }
      for (const model of MODELS) {
        const started = Date.now();
        const read = await readLetterhead(picture, model, EFFORT);
        const seconds = Math.round((Date.now() - started) / 100) / 10;
        expect.soft(read.ok, `${page.file} by ${model}: ${read.ok ? "" : read.reason}`).toBe(true);
        const sent = letterheadBlocks(picture).map((b) => (b.type === "text" ? { type: "text", text: b.text } : { type: b.type, file: page.file, width: picture.width, height: picture.height }));
        if (!read.ok) {
          report.pages.push({ page: page.about, file: page.file, kind: page.kind, model, seconds, sent, failed: read.reason });
          save();
          continue;
        }
        const words = letterheadWords(read.reading);
        const lines = words.lines.join(" | ");
        const logos: Record<string, string | null> = {};
        for (const [which, box] of [["logo", read.reading.school_logo], ["board-logo", read.reading.board_logo]] as const) {
          const cut = await cutLogo(picture, box);
          const name = cut ? `${page.slug}-${which}-${model}.png` : null;
          if (cut && name) writeFileSync(join(OUT, name), cut);
          logos[which] = name;
        }
        const dollars = dollarsFor(model, read.usage);
        const totals = report.totals[model]!;
        totals.readings += 1;
        totals.seconds += seconds;
        totals.inputTokens += read.usage.inputTokens;
        totals.outputTokens += read.usage.outputTokens;
        totals.dollars += dollars;
        const answeredLogo = boxOf(read.reading.school_logo);
        const answeredBoard = boxOf(read.reading.board_logo);
        report.pages.push({
          page: page.about,
          file: page.file,
          kind: page.kind,
          model,
          sent,
          seconds,
          usage: read.usage,
          dollars: Math.round(dollars * 10000) / 10000,
          answer: read.reading,
          formFilledWith: words,
          logosCut: logos,
          logoBoxes: { logo: { true: page.logo, answered: answeredLogo }, boardLogo: { true: page.boardLogo, answered: answeredBoard } },
          check: {
            hasLetterhead: read.reading.has_letterhead === (page.expected.hasLetterhead ?? true),
            name: page.expected.hasLetterhead === false ? null : words.name === page.expected.name,
            preset: page.expected.hasLetterhead === false ? null : words.preset === page.expected.preset,
            font: words.font,
            fontRight: page.expected.font ? words.font === page.expected.font : null,
            linesFound: page.expected.linesContain.filter((w) => lines.includes(w)),
            linesMissed: page.expected.linesContain.filter((w) => !lines.includes(w)),
            inLinesThatShouldNotBe: page.expected.neverInLines.filter((w) => lines.toLowerCase().includes(w.toLowerCase())),
            logoFound: (answeredLogo !== null) === page.expected.logo,
            logoOverlap: page.logo && answeredLogo ? overlap(page.logo, answeredLogo) : null,
            boardLogoFound: (answeredBoard !== null) === page.expected.boardLogo,
            boardLogoOverlap: page.boardLogo && answeredBoard ? overlap(page.boardLogo, answeredBoard) : null,
          },
        });
        save();
      }
    }
    save();
    const spent = Object.values(report.totals).reduce((sum, t) => sum + t.dollars, 0);
    console.info(`[letterheads] report and files in ${OUT}: ${report.pages.length} readings by ${MODELS.join(", ")} at ${EFFORT}, US$${spent.toFixed(4)}`);
  }, 1_800_000);
});
