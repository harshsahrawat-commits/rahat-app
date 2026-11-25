import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_MODEL, LIST_LAYOUT_EFFORT, MODEL_PRICES } from "@/lib/ai-models";
import { testLimit } from "@/lib/test-time";
import type { StudentListAnswers } from "./list-proposals";
import { adoptLayout, layoutAskText, layoutAsks, LayoutSchema, type ListRead, type ProposedLayout } from "./student-layout";
import { LAYOUT_PROMPT, readStudentLayout } from "./student-layout-reader";
import type { Column, ReadOptions, StudentListReading } from "./student-list";

/**
 * Rahat reading the layout of the student list reader's made-up lists for
 * real (A4, part 2; the owner's answer 4a of 24 November 2026: test it on the
 * reader's sample lists first, for under US$1, with the cost said before it
 * runs).
 *
 * THE LISTS are every sheet lib/adapting/student-list.test.ts reads: this
 * file runs that file's tests with the reader wrapped, so each sheet it reads
 * is caught with the answers its test gave. Each sheet is then read as the
 * Rahat team's first reading would read it, with no answers; where the code
 * leaves something unread, the model reads the layout, the code checks its
 * answer (student-layout.ts), and the reading is compared, child by child,
 * with the reading the test made with its own answers: which Class and
 * Section each child is placed in.
 *
 * It writes report.json to one folder with everything sent and answered for
 * each sheet (the message, the model's whole answer, what the code kept and
 * left out, each child's place both ways, the tokens and the cost), again
 * after each reading, so a run cut short keeps what was paid for. The owner
 * asked for that full report after every paid test (1 November 2026).
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key. Run it by hand,
 * with ANTHROPIC_API_KEY in .env.local:
 *
 *   npm run layouts:read
 *
 * LAYOUTS_DRY=1 sends nothing and writes what would be sent, with each
 * message's size, for the cost to be said first (no key needed).
 * LAYOUTS_REPLAY names an earlier run's report.json: nothing is sent, and
 * each sheet's message takes the answer the model gave it then, so a change
 * to the checks is measured on real answers for nothing (no key needed).
 * LAYOUTS_OUT names the folder (default: the system's temporary folder);
 * LAYOUTS_BUDGET (US dollars, default 1) stops the run before a call that
 * could pass it. It asserts only that every sheet asked was answered or
 * stopped by the budget; the rest is for the owner to judge.
 */

if (!process.env.ANTHROPIC_API_KEY && process.env.LAYOUTS_DRY !== "1" && !process.env.LAYOUTS_REPLAY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const DRY = process.env.LAYOUTS_DRY === "1";
const REPLAY = process.env.LAYOUTS_REPLAY || "";
const SKIP = process.env.SKIP_LAYOUT_READING !== "0" || (!DRY && !REPLAY && !process.env.ANTHROPIC_API_KEY);
const OUT = process.env.LAYOUTS_OUT || join(tmpdir(), "rahat-layouts");
const BUDGET = Number(process.env.LAYOUTS_BUDGET || "1");
/** The most a call could cost: its message, and up to the max_tokens it may write, priced as Sonnet 5.5's. */
const WORST_OUTPUT = 12000;

type Caught = { rows: string[][]; headings: number; columns: Column[]; options: ReadOptions };
const caught = vi.hoisted(() => [] as { rows: string[][]; headings: number; columns: unknown[]; options: unknown }[]);
vi.mock("./student-list", async (importOriginal) => {
  const real = await importOriginal<typeof import("./student-list")>();
  return {
    ...real,
    readStudentList: (rows: string[][], headings: number, columns: Column[], options: ReadOptions) => {
      caught.push({ rows, headings, columns, options });
      return real.readStudentList(rows, headings, columns, options);
    },
  };
});

// The reader's own tests, run here to catch their sheets; only when this run is wanted, so `npm test` runs them once.
if (!SKIP) await import("./student-list.test");

const NONE: StudentListAnswers = { headingsRow: null, columns: null, admittedOn: null, classes: [], under: null, classWord: null };

/** Each child's place in a reading, by row: the Class's name and level, and the Section. */
function places(reading: StudentListReading): Map<number, string> {
  const fits = new Set(reading.records.children.map((c) => c.id));
  const classes = new Map(reading.records.classes.map((c) => [c.id, `${c.name} (level ${c.level ?? "none"})`]));
  const sections = new Map(reading.records.sections.map((s) => [s.id, { klass: classes.get(s.class) ?? s.class, name: s.name }]));
  const out = new Map<number, string>();
  for (const child of reading.children) {
    if (!fits.has(child.id) || child.sectionId === null) continue;
    const s = sections.get(child.sectionId);
    out.set(child.row, s ? `${s.klass}, Section ${s.name ?? "(one)"}` : child.sectionId);
  }
  return out;
}

const dollars = (inputTokens: number, outputTokens: number) => {
  const price = MODEL_PRICES[DEFAULT_MODEL]!;
  return (inputTokens * price.in + outputTokens * price.out) / 1_000_000;
};

describe.skipIf(SKIP)("Rahat reading the layout of the reader's made-up student lists (live, costs a little)", () => {
  it(
    "reads each sheet the code leaves something unread in, checks the answer and compares the children's places",
    async () => {
      const { readColumns, readStudentList, findHeadings } = await vi.importActual<typeof import("./student-list")>("./student-list");
      // One entry a sheet: the reading its tests made that placed the most children is the one to compare with.
      const sheets = new Map<string, Caught & { best: StudentListReading }>();
      for (const c of caught as Caught[]) {
        const reading = readStudentList(c.rows, c.headings, c.columns, c.options);
        const key = JSON.stringify(c.rows);
        const seen = sheets.get(key);
        if (!seen || reading.records.children.length > seen.best.records.children.length) sheets.set(key, { ...c, best: reading });
      }
      const session = { id: "session-2026-27", startsOn: "2026-04-01" };
      // An earlier run's answers, by the message each was given for.
      const replayed = new Map<string, unknown>();
      if (REPLAY) {
        const earlier = JSON.parse(readFileSync(REPLAY, "utf8")) as { readings?: { message?: unknown; answer?: unknown }[] };
        for (const r of earlier.readings ?? []) if (typeof r.message === "string" && r.answer !== undefined) replayed.set(r.message, r.answer);
      }
      mkdirSync(OUT, { recursive: true });
      const report: Record<string, unknown>[] = [];
      let spent = 0;
      let index = 0;
      const save = () =>
        writeFileSync(
          join(OUT, "report.json"),
          JSON.stringify({ model: DEFAULT_MODEL, effort: LIST_LAYOUT_EFFORT, dry: DRY, replay: REPLAY || null, budget: BUDGET, spent, system: LAYOUT_PROMPT, sheets: sheets.size, readings: report }, null, 2),
        );
      for (const sheet of sheets.values()) {
        index++;
        const rows = sheet.rows;
        const read = (answers: StudentListAnswers): ListRead => {
          const at = answers.headingsRow !== null ? answers.headingsRow - 1 : findHeadings(rows);
          if (at === null || at < 0 || at >= rows.length || !rows[at]!.some((w) => String(w).trim() !== "")) return null;
          const columns = readColumns(rows[at]!, answers.columns);
          return {
            headings: at,
            columns,
            reading: readStudentList(rows, at, columns, {
              session,
              classes: new Map(answers.classes.map((a) => [a.key, a.choice])),
              ...(answers.under ? { under: answers.under } : {}),
              ...(sheet.options.admittedOn ? { admittedOn: sheet.options.admittedOn } : {}),
            }),
          };
        };
        // The admission day the test named is the Rahat team's answer, never the model's: it is given here as the team would.
        const answers: StudentListAnswers = { ...NONE, ...(sheet.options.admittedOn ? { admittedOn: sheet.options.admittedOn } : {}) };
        const first = read(answers);
        const asks = layoutAsks(first, answers);
        const expected = places(sheet.best);
        const entry: Record<string, unknown> = { sheet: index, rows: rows.length, expectedPlaces: Object.fromEntries(expected), codeAlone: first ? Object.fromEntries(places(first.reading)) : "no headings" };
        if (!asks) {
          report.push({ ...entry, asked: false });
          continue;
        }
        const message = layoutAskText(rows, first, answers, asks, "list.csv");
        entry.asked = asks;
        entry.message = message;
        entry.messageChars = message.length + LAYOUT_PROMPT.length;
        if (DRY) {
          report.push(entry);
          save();
          continue;
        }
        let layout: ProposedLayout;
        if (REPLAY) {
          const parsed = LayoutSchema.safeParse(replayed.get(message));
          if (!parsed.success) {
            report.push({ ...entry, failed: "noEarlierAnswer" });
            save();
            continue;
          }
          layout = parsed.data;
          entry.replayed = true;
        } else {
          // Roughly four characters a token: a call is not sent if, at its worst, it could pass the budget.
          const worst = dollars(Math.ceil((message.length + LAYOUT_PROMPT.length) / 3) + 500, WORST_OUTPUT);
          if (spent + worst > BUDGET) {
            report.push({ ...entry, stopped: "budget" });
            save();
            continue;
          }
          const started = Date.now();
          const answer = await readStudentLayout(message);
          entry.seconds = Math.round((Date.now() - started) / 100) / 10;
          if (answer.usage) {
            entry.usage = answer.usage;
            entry.dollars = dollars(answer.usage.inputTokens, answer.usage.outputTokens);
            spent += entry.dollars as number;
          }
          if (!answer.ok) {
            report.push({ ...entry, failed: answer.reason });
            save();
            continue;
          }
          layout = answer.layout;
        }
        const adopted = adoptLayout(layout, { rows, answers, first, asks, fileName: "list.csv", read });
        const got = adopted.read ? places(adopted.read.reading) : new Map<number, string>();
        const rowsAll = new Set([...expected.keys(), ...got.keys()]);
        const differ = [...rowsAll].filter((r) => expected.get(r) !== got.get(r)).map((r) => ({ row: r, expected: expected.get(r) ?? "not placed", got: got.get(r) ?? "not placed" }));
        report.push({ ...entry, answer: layout, kept: adopted.note, answers: adopted.answers, gotPlaces: Object.fromEntries(got), same: differ.length === 0, differ });
        save();
      }
      save();
      const asked = report.filter((r) => r.asked);
      const summary = {
        sheets: sheets.size,
        codeAlone: report.length - asked.length,
        asked: asked.length,
        sameAsTests: asked.filter((r) => r.same === true).length,
        differ: asked.filter((r) => r.same === false).length,
        failed: asked.filter((r) => r.failed).length,
        stopped: asked.filter((r) => r.stopped).length,
        spent: Math.round(spent * 10000) / 10000,
        ...(REPLAY ? { replayedFrom: REPLAY } : {}),
        ...(DRY ? { messageChars: asked.reduce((n, r) => n + (r.messageChars as number), 0) } : {}),
      };
      writeFileSync(join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
      console.log(`[layouts] ${JSON.stringify(summary)}; report in ${OUT}`);
      expect(asked.every((r) => DRY || r.answer !== undefined || r.failed || r.stopped)).toBe(true);
    },
    testLimit(1_800_000),
  );
});
