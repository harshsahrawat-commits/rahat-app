import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BOOK_PHOTO_CANDIDATES, BOOK_PHOTO_EFFORT, MODEL_PRICES } from "@/lib/ai-models";
import { firstPagePicture, withFontFaces } from "@/lib/documents/example-pictures";
import { testLimit } from "@/lib/test-time";
import { PHOTO_BOOKS, sameWords } from "./photo-books";
import { BOOK_PHOTO_PROMPT, bookPhotoBlocks, bookPicture, readBookPhoto } from "./photo-reader";

/**
 * Rahat reading photos of made-up books for real (docs/library.md, part 11),
 * so the owner can choose the model from what each got right, how long it
 * took and what it cost, as every use of a model in Rahat is chosen.
 *
 * Each of the 24 photos (photo-books.ts) is read once by each model in
 * BOOK_PHOTO_CANDIDATES at BOOK_PHOTO_EFFORT. For each it says whether the
 * title and the author are the book's own words in its own script, and, for
 * the two photos of something else, whether nothing was filled in. A wrong
 * word filled in is counted apart from a book left for typing: the first
 * reaches the school's list if nobody notices, the second cannot.
 *
 * It writes the photos and report.json to one folder with everything sent and
 * answered, again after each reading, so a run cut short keeps what was paid
 * for, and stops before the next reading once US$2 is spent.
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key. Run it by hand,
 * with ANTHROPIC_API_KEY in .env.local:
 *
 *   npm run bookphotos:read
 *
 * BOOK_PHOTOS_OUT names the folder (default: the system's temporary folder).
 * BOOK_PHOTOS_DRAW=1 only draws the photos, with no call and no key. It
 * asserts only that every photo was answered; the rest is for the owner.
 */

const DRAW_ONLY = process.env.BOOK_PHOTOS_DRAW === "1";
const ASKED = process.env.SKIP_BOOK_PHOTO_READING === "0";
if (ASKED && !DRAW_ONLY && !process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}
const SKIP = !ASKED || (!DRAW_ONLY && !process.env.ANTHROPIC_API_KEY);
const OUT = process.env.BOOK_PHOTOS_OUT || join(tmpdir(), "rahat-book-photos");
const MOST_DOLLARS = 2;

type Totals = { right: number; leftForTyping: number; wrong: number; failed: number; seconds: number; dollars: number };

describe.skipIf(SKIP)("Rahat reading photos of made-up books (live, costs a little)", () => {
  it(
    "has each model read each photo once, and reports what came back",
    async () => {
      mkdirSync(OUT, { recursive: true });
      const totals = Object.fromEntries(
        BOOK_PHOTO_CANDIDATES.map((m) => [m, { right: 0, leftForTyping: 0, wrong: 0, failed: 0, seconds: 0, dollars: 0 } as Totals]),
      );
      const report = { effort: BOOK_PHOTO_EFFORT, instructions: BOOK_PHOTO_PROMPT, stopped: null as string | null, totals, readings: [] as unknown[] };
      const save = () => writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
      const spent = () => Object.values(totals).reduce((sum, t) => sum + t.dollars, 0);

      for (const book of PHOTO_BOOKS) {
        const picture = await bookPicture(await firstPagePicture(await withFontFaces(book.html, "carlito")));
        writeFileSync(join(OUT, `${book.slug}.jpg`), picture.jpeg);
        if (DRAW_ONLY) continue;
        for (const model of BOOK_PHOTO_CANDIDATES) {
          if (report.stopped) break;
          if (spent() >= MOST_DOLLARS) {
            report.stopped = `US$${MOST_DOLLARS} was spent before ${book.slug} by ${model}`;
            break;
          }
          const started = Date.now();
          const read = await readBookPhoto(picture, model);
          const seconds = Math.round((Date.now() - started) / 100) / 10;
          const sum = totals[model]!;
          sum.seconds += seconds;
          const sent = bookPhotoBlocks(picture).map((b) => (b.type === "text" ? b : { type: b.type, file: `${book.slug}.jpg`, width: picture.width, height: picture.height }));
          const about = { photo: `${book.slug}.jpg`, about: book.about, language: book.language, look: book.look, model, seconds, sent, expected: book.expected };
          expect.soft(read.ok, `${book.slug} by ${model}: ${read.ok ? "" : read.reason}`).toBe(true);
          if (!read.ok) {
            sum.failed += 1;
            report.readings.push({ ...about, failed: read.reason });
            save();
            continue;
          }
          const dollars = (read.usage.inputTokens * MODEL_PRICES[model]!.in + read.usage.outputTokens * MODEL_PRICES[model]!.out) / 1_000_000;
          sum.dollars += dollars;
          const title = read.book?.title ?? "";
          const author = read.book?.author ?? "";
          const titleRight = sameWords(title, book.expected?.title ?? "");
          const authorRight = sameWords(author, book.expected?.author ?? "");
          // An empty box is typed by hand; a wrong word in one is the harm.
          const nothingWrong = (titleRight || title === "") && (authorRight || author === "");
          const verdict = titleRight && authorRight ? "right" : nothingWrong ? "leftForTyping" : "wrong";
          sum[verdict] += 1;
          report.readings.push({ ...about, answered: read.book, titleRight, authorRight, verdict, usage: read.usage, dollars: Math.round(dollars * 100_000) / 100_000 });
          save();
        }
      }
      if (!DRAW_ONLY) save();
      console.info(`[book photos] ${OUT}: ${report.readings.length} readings, US$${spent().toFixed(4)}${report.stopped ? `; stopped: ${report.stopped}` : ""}\n${JSON.stringify(totals, null, 2)}`);
    },
    testLimit(1_800_000),
  );
});
