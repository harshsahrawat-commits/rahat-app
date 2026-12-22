/**
 * The model that works out a misheard name, chosen from results (the owner's
 * AI model rule): each candidate is asked about every case of ./meant-bank.ts,
 * as the teacher's page would ask, and the report counts the right children,
 * the wrong ones, the times it offered a child when she meant nobody, the wait
 * and the cost.
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key. Run it by hand with
 * ANTHROPIC_API_KEY in the shell or in .env.local:
 *
 *   npm run heard-names:bank
 *
 * HEARD_NAMES_OUT names the folder for report.md and report.json (default:
 * the system's temporary folder). HEARD_NAMES_BUDGET (US dollars, default 1.8)
 * stops the run before a call that could pass it; the whole run should cost
 * about US$1.05. It asserts only that every call was made or stopped by the
 * budget; the rest is for the owner to judge.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { HEARD_NAME_CANDIDATES, HEARD_NAME_EFFORT, MODEL_PRICES } from "@/lib/ai-models";
import { testLimit } from "@/lib/test-time";
import { loadKey } from "./live-env";
import { MEANT_WAIT_MS, meantWith, type MeantClaude } from "./meant";
import { MEANT_BANK, bankQuestion, bankResult, type BankGroup, type BankName, type BankResult } from "./meant-bank";

const KEY = process.env.SKIP_HEARD_NAMES === "0" ? loadKey("ANTHROPIC_API_KEY") : null;
const OUT = process.env.HEARD_NAMES_OUT || join(tmpdir(), "rahat-heard-names");
const BUDGET = Number(process.env.HEARD_NAMES_BUDGET || "1.8");

type Row = { model: string; id: string; group: BankGroup; rule: boolean; result: BankResult | "failed"; offered: string[][]; seconds: number; usd: number; error?: string };

/** The most one call may cost: about 1,600 tokens in, and all the 3,000 out that a call allows. */
const worstUsd = (model: string) => (1_600 * MODEL_PRICES[model]!.in + 3_000 * MODEL_PRICES[model]!.out) / 1_000_000;

function report(rows: Row[], spent: number, stopped: boolean): string {
  const table = (title: string, pick: (r: Row) => boolean) => [
    `\n## ${title}\n`,
    "| Model | Cases | Right | One of two | Missed | Wrong child | Nobody meant, child offered | Failed | Middle wait (s) | Over 8 s | US$ a question |",
    "|---|---|---|---|---|---|---|---|---|---|---|",
    ...HEARD_NAME_CANDIDATES.map((model) => {
      const mine = rows.filter((r) => r.model === model && pick(r));
      const n = (result: Row["result"]) => mine.filter((r) => r.result === result).length;
      const waits = mine.map((r) => r.seconds).sort((a, b) => a - b);
      const usd = mine.reduce((sum, r) => sum + r.usd, 0) / (mine.length || 1);
      return `| ${model} | ${mine.length} | ${n("right")} | ${n("one of two")} | ${n("missed")} | ${n("wrong child")} | ${n("nobody, and a child offered")} | ${n("failed")} | ${waits[Math.floor(waits.length / 2)]?.toFixed(1)} | ${waits.filter((s) => s * 1000 > MEANT_WAIT_MS).length} | ${usd.toFixed(5)} |`;
    }),
  ];
  const shown = (r?: Row) => (r ? `${r.result}${r.offered.flat().length ? `: ${r.offered.map((o) => o.join(" or ") || "nobody").join("; ")}` : ""}` : "");
  return [
    `# Who a misheard name means, ${MEANT_BANK.length} cases, ${HEARD_NAME_EFFORT} effort`,
    `Spent US$${spent.toFixed(3)}${stopped ? " (stopped by the budget)" : ""}.`,
    ...table("Names Rahat's own rules leave in doubt", (r) => !r.rule),
    ...(["recording", "split", "misheard", "two", "nobody"] as const).flatMap((g) => table(`Of these: ${g}`, (r) => !r.rule && r.group === g)),
    ...table("Names Rahat's own rules already place", (r) => r.rule),
    "\n## Every case\n",
    `| Case | Heard | Meant | ${HEARD_NAME_CANDIDATES.join(" | ")} |`,
    `|---|---|---|${HEARD_NAME_CANDIDATES.map(() => "---|").join("")}`,
    ...MEANT_BANK.map((b) => `| ${b.id}${b.rule ? " (placed)" : ""} | ${b.said} | ${b.want.join(" or ") || "nobody"} | ${HEARD_NAME_CANDIDATES.map((m) => shown(rows.find((r) => r.model === m && r.id === b.id))).join(" | ")} |`),
  ].join("\n");
}

describe.skipIf(!KEY)("the bank of misheard names, asked of each model", () => {
  it(
    "asks every model about every name, within the budget",
    async () => {
      mkdirSync(OUT, { recursive: true });
      // Longer than the page waits, to see how long a slow answer takes.
      const client = new Anthropic({ apiKey: KEY!, timeout: 30_000, maxRetries: 0 }) as unknown as MeantClaude;
      const rows: Row[] = [];
      let spent = 0;
      let stopped = false;
      const save = () => {
        writeFileSync(join(OUT, "report.json"), JSON.stringify({ spent, stopped, rows }, null, 1));
        writeFileSync(join(OUT, "report.md"), report(rows, spent, stopped));
      };
      const ask = async (b: BankName, model: string) => {
        const q = bankQuestion(b);
        const start = Date.now();
        const row: Row = { model, id: b.id, group: b.group, rule: b.rule ?? false, result: "failed", offered: [], seconds: 0, usd: 0 };
        try {
          const { meant, usd } = await meantWith(q, { client, model });
          row.result = bankResult(b, q, meant);
          row.offered = meant.map((m) => m.map((i) => q.children[i]!));
          row.usd = usd;
        } catch (e) {
          row.error = e instanceof Anthropic.APIError ? `${e.name} ${e.status ?? ""}`.trim() : e instanceof Error ? e.name : "error";
          // A failed call may still have been billed: count its most.
          row.usd = worstUsd(model);
        }
        row.seconds = (Date.now() - start) / 1000;
        spent += row.usd;
        rows.push(row);
      };
      // Two cases at a time, each asked of every model at once.
      const worst = HEARD_NAME_CANDIDATES.reduce((sum, model) => sum + worstUsd(model), 0);
      for (let i = 0; i < MEANT_BANK.length && !stopped; i += 2) {
        const pair = MEANT_BANK.slice(i, i + 2);
        if (spent + pair.length * worst > BUDGET) {
          stopped = true;
          break;
        }
        await Promise.all(pair.flatMap((b) => HEARD_NAME_CANDIDATES.map((model) => ask(b, model))));
        save();
        // A key that is refused fails every call: stop there.
        if (i === 0 && rows.every((r) => r.result === "failed")) throw new Error(`The first calls all failed: ${[...new Set(rows.map((r) => r.error))].join(", ")}`);
      }
      save();
      console.log(report(rows, spent, stopped).split("\n## Every case")[0]);
      console.log(`Report: ${join(OUT, "report.md")}`);
      const failed = rows.filter((r) => r.result === "failed");
      console.log(`Problem report: ${failed.length ? `${failed.length} calls failed (${[...new Set(failed.map((r) => r.error))].join(", ")})` : stopped ? "stopped by the budget before the last case" : "none"}`);
      expect(stopped || rows.length === MEANT_BANK.length * HEARD_NAME_CANDIDATES.length).toBe(true);
    },
    testLimit(60 * 60_000),
  );
});
