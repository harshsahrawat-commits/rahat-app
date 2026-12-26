import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LONG_LEAVE_PLAN_CANDIDATES, LONG_LEAVE_PLAN_EFFORT, LONG_LEAVE_PLAN_MODEL, MODEL_PRICES } from "@/lib/ai-models";
import { testLimit } from "@/lib/test-time";
import type { KeptPlan } from "./rahat-plan";
import { BANK, rulesPlan, scorePlan, type BankCase, type CaseScore } from "./rahat-plan-bank";
import { PLAN_MAX_TOKENS, planSystemPrompt, planText, writeRahatPlan } from "./rahat-plan-writer";

/**
 * Rahat's plan for the bank of made-up long leaves (./rahat-plan-bank.ts;
 * docs/leave.md, "The plan for a long leave"), written for real by each
 * candidate model through the same call the plan page uses, checks included.
 * The owner picks the model from the report: the lines of the answer key each
 * got right beside the plan by the school's rules, the plans that never
 * passed the checks, the second askings, the seconds and the cost. What each
 * wrote for the fullest case is printed whole, for the owner to read.
 *
 * It writes report.json and report.md to one folder, again after each case,
 * and every answer whole, thinking and token counts included, to raw.jsonl.
 * Run again with the same folder, it asks only for what is missing and scores
 * the kept plans afresh, so a run cut short, a first case looked at by itself
 * (LEAVE_PLAN_CASES=12-everything) or a corrected key pays for nothing twice.
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key. Run it by hand with
 * ANTHROPIC_API_KEY in the environment or in .env.local:
 *
 *   npm run leave-plan:bank
 *
 * LEAVE_PLAN_ROUNDS is how often each case is asked (default 2: a plan that
 * is right once and wrong once is not steady); LEAVE_PLAN_OUT names the
 * folder; LEAVE_PLAN_CASES keeps to the cases named, by commas;
 * LEAVE_PLAN_ONLY_CHOSEN=1 asks only the model the owner chose;
 * LEAVE_PLAN_BUDGET (US dollars, default 8, what the folder's earlier runs
 * spent included) stops the run before a
 * case that could pass it. It asserts only that every case ran or the budget
 * stopped it.
 */

if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_LEAVE_PLAN !== "0" || !process.env.ANTHROPIC_API_KEY;
const OUT = process.env.LEAVE_PLAN_OUT || join(tmpdir(), "rahat-leave-plan");
const BUDGET = Number(process.env.LEAVE_PLAN_BUDGET || "8");
const ROUNDS = Number(process.env.LEAVE_PLAN_ROUNDS || "2");
const ONLY = process.env.LEAVE_PLAN_CASES?.split(",").map((x) => x.trim());
const CASES = BANK.filter((c) => !ONLY || ONLY.includes(c.id));

type Candidate = (typeof LONG_LEAVE_PLAN_CANDIDATES)[number];
const CANDIDATES = LONG_LEAVE_PLAN_CANDIDATES.filter((use) => process.env.LEAVE_PLAN_ONLY_CHOSEN !== "1" || (use.model === LONG_LEAVE_PLAN_MODEL && use.effort === LONG_LEAVE_PLAN_EFFORT));
type Row = { by: string; round: number; id: string; score: CaseScore; plan: KeptPlan | null; failed: string | null; problems: string[][]; seconds: number; usd: number };

/** The rows an earlier run in the same folder paid for, scored by the bank as it is now. */
function earlier(): Row[] {
  try {
    const { rows } = JSON.parse(readFileSync(join(OUT, "report.json"), "utf8")) as { rows: Row[] };
    return rows.flatMap((r) => {
      const c = BANK.find((x) => x.id === r.id);
      return c && r.by !== RULES ? [{ ...r, score: scorePlan(c, r.plan) }] : [];
    });
  } catch {
    return [];
  }
}

/** The most one plan may cost before it is asked: two askings, each at its whole max_tokens. */
function worstUsd(c: BankCase, use: Candidate): number {
  const price = MODEL_PRICES[use.model]!;
  const tokensIn = Math.ceil((planText(c.facts).length + planSystemPrompt(c.facts.rules.order).length) / 3) + 3_000;
  return (2 * (tokensIn * price.in + PLAN_MAX_TOKENS * price.out) + PLAN_MAX_TOKENS * price.in) / 1_000_000;
}

const nameOf = (use: Candidate) => `${use.model} at ${use.effort}`;
const RULES = "the school's rules, no model";
const sum = (rows: readonly Row[], of: (r: Row) => number) => rows.reduce((n, r) => n + of(r), 0);

function report(rows: Row[], stopped: boolean): string {
  const byWhom = [...new Set(rows.map((r) => r.by))];
  const lines = ["# Rahat's plan for a long leave on the bank", "", "| Written by | Key lines right | Plans that break a rule | No plan | Asked twice | Seconds, middle and longest | US$ a plan |", "|---|---|---|---|---|---|---|"];
  for (const by of byWhom) {
    const rs = rows.filter((r) => r.by === by);
    const seconds = rs.map((r) => r.seconds).sort((a, b) => a - b);
    lines.push(
      `| ${by} | ${sum(rs, (r) => r.score.right)} of ${sum(rs, (r) => r.score.of)} | ${by === RULES ? "0" : rs.filter((r) => r.score.broken.length > 0).length} | ${rs.filter((r) => r.plan === null).length} | ${rs.filter((r) => r.problems.length > 0).length} | ${seconds[Math.floor(seconds.length / 2)]!.toFixed(0)}, ${seconds.at(-1)!.toFixed(0)} | ${(sum(rs, (r) => r.usd) / rs.length).toFixed(4)} |`,
    );
  }
  lines.push("", "## Every line missed", "");
  for (const r of rows) for (const m of r.score.missed) lines.push(`- ${r.id}, ${r.by}${r.by === RULES ? "" : `, round ${r.round}`}: ${m}${r.failed ? ` (${r.failed})` : ""}`);
  const words = (p: KeptPlan) => [p.summary, ...[...p.groups, ...p.posts, ...p.papers, ...p.duties].map((x) => x.reason), ...p.events.map((e) => e.what)].filter(Boolean);
  lines.push("", "## Wording to look at: says cover, he or she", "");
  for (const r of rows) for (const w of r.plan ? words(r.plan) : []) if (/\b(cover(?:s|ed|ing)?|he|she|his|her)\b/i.test(w)) lines.push(`- ${r.id}, ${r.by}: ${w}`);
  lines.push("", `## What each wrote for ${BANK.at(-1)!.id}`, "");
  for (const r of rows.filter((x) => x.id === BANK.at(-1)!.id && x.round === 1 && x.by !== RULES && x.plan)) lines.push(`### ${r.by}`, "", ...words(r.plan!).map((w) => `- ${w}`), "");
  lines.push("", `Spent US$${sum(rows, (r) => r.usd).toFixed(3)}${stopped ? `, stopped by the US$${BUDGET} budget` : ""}.`);
  return lines.join("\n") + "\n";
}

describe.skipIf(SKIP)("Rahat's plan for the bank of made-up long leaves", () => {
  it(
    "every candidate plans every leave within the budget",
    async () => {
      mkdirSync(OUT, { recursive: true });
      const rows: Row[] = BANK.map((c) => {
        const plan = rulesPlan(c.facts);
        // The rules say nothing of papers, duties and events, so only its lines count here, not what it leaves out.
        return { by: RULES, round: 1, id: c.id, score: scorePlan(c, plan), plan, failed: null, problems: [], seconds: 0, usd: 0 };
      });
      rows.push(...earlier());
      const wanted = (round: number, c: BankCase) => CANDIDATES.filter((use) => !rows.some((r) => r.by === nameOf(use) && r.round === round && r.id === c.id));
      let stopped = false;
      const save = () => {
        writeFileSync(join(OUT, "report.json"), JSON.stringify({ rounds: ROUNDS, spent: sum(rows, (r) => r.usd), rows }, null, 1));
        writeFileSync(join(OUT, "report.md"), report(rows, stopped));
      };
      run: for (let round = 1; round <= ROUNDS; round += 1) {
        for (const c of CASES) {
          const ask = wanted(round, c);
          if (ask.length === 0) continue;
          // The candidates of one case side by side, so the whole run takes minutes; the budget counts them together.
          if (sum(rows, (r) => r.usd) + ask.reduce((n, use) => n + worstUsd(c, use), 0) > BUDGET) {
            stopped = true;
            break run;
          }
          const got = await Promise.all(
            ask.map(async (use): Promise<Row> => {
              const began = Date.now();
              const w = await writeRahatPlan(c.facts, {
                ...use,
                keep: (response) => appendFileSync(join(OUT, "raw.jsonl"), `${JSON.stringify({ id: c.id, round, by: nameOf(use), response })}\n`),
              });
              const price = MODEL_PRICES[use.model]!;
              return { by: nameOf(use), round, id: c.id, score: scorePlan(c, w.plan), plan: w.plan, failed: w.failed, problems: w.problems, seconds: (Date.now() - began) / 1000, usd: (w.usage.inputTokens * price.in + w.usage.outputTokens * price.out) / 1_000_000 };
            }),
          );
          rows.push(...got);
          save();
          console.log(`round ${round} ${c.id}: ${got.map((r) => `${r.score.right}/${r.score.of}${r.failed ? ` ${r.failed}` : ""}`).join(" | ")}  US$${sum(rows, (r) => r.usd).toFixed(3)}`);
        }
      }
      save();
      console.log(`Report: ${join(OUT, "report.md")}`);
      console.log(`Problem report: ${rows.some((r) => r.failed === "failed" || r.failed === "refused") ? "some calls failed or were refused; see report.json" : "none"}`);
      expect(stopped || CASES.every((c) => Array.from({ length: ROUNDS }, (_, i) => wanted(i + 1, c)).flat().length === 0)).toBe(true);
    },
    testLimit(60 * 60_000),
  );
});
