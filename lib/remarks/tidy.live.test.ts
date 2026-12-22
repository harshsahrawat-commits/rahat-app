/**
 * Tidy's model, chosen from results (the owner's AI model rule): every
 * candidate tidies every remark of ./tidy-bank.ts, and the report shows each
 * answer beside the teacher's words, what the meaning check refused, the time
 * and the cost.
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key. Run it by hand with
 * ANTHROPIC_API_KEY in the environment or in .env.local:
 *
 *   npm run remarks:tidy
 *
 * REMARK_TIDY_OUT names the folder for report.md and report.json (default:
 * the system's temporary folder); REMARK_TIDY_BUDGET (US dollars, default
 * 0.9) stops the run before a call that could pass it; REMARK_TIDY_RUNS
 * (default 1) repeats the whole set, one round at a time, because a gap of one
 * or two remarks can be chance. Three rounds should cost about US$0.55. It asserts only that every call was made or stopped by
 * the budget; the rest is for the owner to judge.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MODEL_PRICES, REMARK_TIDY_CANDIDATES } from "@/lib/ai-models";
import { testLimit } from "@/lib/test-time";
import { tidyRemarkWith } from "./tidy";
import { TIDY_BANK } from "./tidy-bank";

if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_REMARK_TIDY !== "0" || !process.env.ANTHROPIC_API_KEY;
const OUT = process.env.REMARK_TIDY_OUT || join(tmpdir(), "rahat-remark-tidy");
const BUDGET = Number(process.env.REMARK_TIDY_BUDGET || "0.9");
const RUNS = Number(process.env.REMARK_TIDY_RUNS || "1");
const CANDIDATES = Array.from({ length: RUNS }, (_, run) => REMARK_TIDY_CANDIDATES.map((c) => ({ ...c, run: run + 1 }))).flat();

type Row = { candidate: string; id: string; own: string; answer: string; outcome: string; seconds: number; usd: number };

/** The most one call may cost: about 900 tokens in, and all the 6,000 out that a call allows. */
const worstUsd = (model: string) => (900 * MODEL_PRICES[model]!.in + 6_000 * MODEL_PRICES[model]!.out) / 1_000_000;

function report(rows: Row[], spent: number, stopped: boolean): string {
  const names = [...new Set(rows.map((r) => r.candidate))];
  const cell = (s: string) => s.replace(/\|/g, "/").replace(/\n/g, " ");
  const tally = names.map((name) => {
    const mine = rows.filter((r) => r.candidate === name);
    const n = (o: string) => mine.filter((r) => r.outcome.startsWith(o)).length;
    const seconds = mine.map((r) => r.seconds).sort((a, b) => a - b);
    const usd = mine.reduce((sum, r) => sum + r.usd, 0);
    return `| ${name} | ${mine.length} | ${n("tidied")} | ${n("unchanged")} | ${n("refused")} | ${n("failed")} | ${seconds[Math.floor(seconds.length / 2)]?.toFixed(1)} | ${(usd / (mine.length || 1)).toFixed(5)} |`;
  });
  const each = TIDY_BANK.map((b) => [
    `\n### ${b.id}${b.trap ? ` (a wrong tidy ${b.trap})` : ""}\n\n> ${b.remark}\n`,
    "| Model | Outcome | Answer |",
    "|---|---|---|",
    ...rows.filter((r) => r.id === b.id).map((r) => `| ${r.candidate} | ${r.outcome} | ${cell(r.answer)} |`),
  ].join("\n"));
  return [
    `# Tidy on ${TIDY_BANK.length} made-up remarks`,
    `Spent US$${spent.toFixed(3)}${stopped ? " (stopped by the budget)" : ""}.`,
    "| Model, effort | Remarks | Tidied | Unchanged | Refused by the check | Failed | Middle time (s) | US$ a remark |",
    "|---|---|---|---|---|---|---|---|",
    ...tally,
    ...each,
  ].join("\n");
}

describe.skipIf(SKIP)("tidying the bank of remarks", () => {
  it(
    "runs every candidate on every remark, within the budget",
    async () => {
      mkdirSync(OUT, { recursive: true });
      const rows: Row[] = [];
      let spent = 0;
      let stopped = false;
      for (const { model, effort, run } of CANDIDATES) {
        const candidate = `${model}, ${effort}, run ${run}`;
        for (const b of TIDY_BANK) {
          if (spent + worstUsd(model) > BUDGET) {
            stopped = true;
            break;
          }
          const start = Date.now();
          const row = { candidate, id: b.id, own: b.remark, answer: "", outcome: "failed", seconds: 0, usd: 0 };
          try {
            const t = await tidyRemarkWith(b.remark, [b.child], { model, effort });
            row.answer = t.raw;
            row.outcome = t.kind === "refused" ? `refused (${t.why})` : t.kind;
            row.usd = t.usd;
          } catch (e) {
            row.outcome = `failed (${e instanceof Error ? e.name : "error"})`;
            // A failed call may still have been billed: count its most.
            row.usd = worstUsd(model);
          }
          row.seconds = (Date.now() - start) / 1000;
          spent += row.usd;
          rows.push(row);
          writeFileSync(join(OUT, "report.json"), JSON.stringify({ spent, rows }, null, 1));
          writeFileSync(join(OUT, "report.md"), report(rows, spent, stopped));
        }
        console.log(`${candidate}: US$${spent.toFixed(3)} so far`);
        if (stopped) break;
      }
      writeFileSync(join(OUT, "report.md"), report(rows, spent, stopped));
      console.log(`Report: ${join(OUT, "report.md")}`);
      console.log(`Problem report: ${rows.some((r) => r.outcome.startsWith("failed")) ? "some calls failed; see report.json" : "none"}`);
      expect(stopped || rows.length === TIDY_BANK.length * CANDIDATES.length).toBe(true);
    },
    testLimit(60 * 60_000),
  );
});
