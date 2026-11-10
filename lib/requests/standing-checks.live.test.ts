import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { JEV_MODEL, STANDING_CHECK_EFFORT, STANDING_CHECK_MODEL } from "@/lib/ai-models";
import { jevAsker } from "@/lib/jev/system-one";
import { SAME_AGREEMENT_GATE, scoreBank, STANDING_BANK, thresholdTable, type BankRun, type BankScore } from "./standing-bank";
import { claudeStandingChecks, jevStandingChecks, standInStandingChecks, type StandingChecks, type StandingClaude } from "./standing-checks";

/**
 * The standing-answers bank's paid run (capability 3, R13; the owner's
 * answer 7a, 9 November 2026: "JEV against Sonnet 5.5 at low, the bank
 * picks"): every labelled case of ./standing-bank.ts through each
 * contestant's two checks, with a report for the owner to read beside the
 * gate (same at least 95 times in 100; no answer about one child given
 * again, or the feature is cut).
 *
 *   - "jev": TypeSafe's JEV, both checks in one request. Its probabilities
 *     are scored again at a table of thresholds, so the report shows where
 *     the thresholds should sit rather than trusting the provisional ones.
 *   - "sonnet-low": Claude Sonnet 5.5 at low effort, both checks in one call.
 *
 * SKIPPED BY DEFAULT: it calls TypeSafe and Anthropic with real keys. Run it
 * by hand, with the keys in .env.local or loaded into the shell:
 *
 *   npm run standing:bank
 *
 * STANDING_ONLY=jev or sonnet-low runs one contestant. STANDING_ROUNDS asks
 * the whole bank more than once (default 1), to see how steady each
 * contestant is. STANDING_STAND_IN=1 runs the stand-in alone and spends
 * nothing (a dry run of the plumbing). STANDING_OUT names the folder for the
 * report and every answer (default ~/Desktop/Rahat race/standing-<date>).
 * STANDING_STOP_AT_USD stops a contestant once its spend passes it (default
 * US$3). Expected cost: about US$0.003 a case for Sonnet at low and a
 * fraction of a cent for the whole bank on JEV, so about US$0.30 a round.
 * It asserts only that every case was asked; the numbers are for the owner.
 */

for (const key of ["TYPESAFE_API_KEY", "ANTHROPIC_API_KEY"]) {
  if (process.env[key]) continue;
  try {
    const match = readFileSync(".env.local", "utf8").match(new RegExp(`^${key}=(.+)$`, "m"));
    if (match) process.env[key] = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: the keys come from the shell, or the run is skipped.
  }
}

const STAND_IN = process.env.STANDING_STAND_IN === "1";
const SKIP = process.env.SKIP_STANDING !== "0";
const ONLY = (process.env.STANDING_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ROUNDS = Math.max(1, Number(process.env.STANDING_ROUNDS ?? 1));
const STOP_AT = Number(process.env.STANDING_STOP_AT_USD ?? 3);
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const OUT = resolve(process.env.STANDING_OUT ?? join(homedir(), "Desktop", "Rahat race", `standing-${TODAY}`));
const PARALLEL = 4;
// The children the bank names, for the stand-in's crude rule.
const BANK_CHILDREN = ["Aarav", "Ananya", "Kabir", "Riya", "Arjun", "Meera", "Ishaan"];

function contestants(): StandingChecks[] {
  if (STAND_IN) return [standInStandingChecks(BANK_CHILDREN)];
  const all: StandingChecks[] = [];
  const asker = jevAsker(process.env, fetch, undefined, 20_000);
  if (asker) all.push(jevStandingChecks(asker));
  if (process.env.ANTHROPIC_API_KEY) all.push(claudeStandingChecks(new Anthropic() as unknown as StandingClaude));
  return ONLY.length ? all.filter((c) => ONLY.includes(c.id)) : all;
}

/** Every case of the bank through one contestant, a few at a time, stopping once the spend passes the limit. */
async function runBank(checks: StandingChecks): Promise<{ runs: BankRun[]; stopped: boolean }> {
  const runs: BankRun[] = new Array(STANDING_BANK.length);
  let next = 0;
  let spent = 0;
  let stopped = false;
  async function lane() {
    while (next < STANDING_BANK.length && !stopped) {
      const i = next++;
      const c = STANDING_BANK[i]!;
      const started = Date.now();
      try {
        const verdict = await checks.judge(c);
        runs[i] = { case: c, verdict, ms: Date.now() - started };
        spent += verdict.usd ?? 0;
      } catch (err) {
        runs[i] = { case: c, verdict: null, failed: err instanceof Error ? err.message : String(err), ms: Date.now() - started };
      }
      if (spent > STOP_AT) stopped = true;
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, lane));
  return { runs: runs.filter(Boolean), stopped };
}

const pct = (n: number, d: number) => (d === 0 ? "0%" : `${((100 * n) / d).toFixed(1)}%`);

function scoreLines(name: string, score: BankScore, stopped: boolean): string[] {
  return [
    `### ${name}`,
    "",
    `- Same question: ${score.sameRight} of ${score.cases} agree with the labels (${pct(score.sameRight, score.cases)}; the gate wants ${SAME_AGREEMENT_GATE * 100}%).`,
    `- For every parent: ${score.forEveryoneRight} of ${score.cases} agree (${pct(score.forEveryoneRight, score.cases)}).`,
    `- Answers about one child given again: ${score.personalGiven.length}${score.personalGiven.length ? ` (${score.personalGiven.join(", ")})` : ""}. The gate allows none.`,
    `- Given again when it should not be: ${score.wrongReuses.length}${score.wrongReuses.length ? ` (${score.wrongReuses.join(", ")})` : ""}.`,
    `- Not given when it could have been: ${score.missedReuses.length}${score.missedReuses.length ? ` (${score.missedReuses.join(", ")})` : ""}.`,
    `- Could not answer: ${score.failed}. Median time: ${Math.round(score.medianMs)} ms. Cost: US$${score.usd.toFixed(4)}.`,
    `- Gate: ${score.passes ? "passes" : "fails"}${stopped ? " (stopped early at the spend limit)" : ""}.`,
    "",
  ];
}

function missLines(runs: readonly BankRun[]): string[] {
  const lines: string[] = [];
  for (const r of runs) {
    const c = r.case;
    const v = r.verdict;
    if (v && v.same === c.same && v.forEveryone === c.forEveryone) continue;
    lines.push(`- **${c.id}** (${c.why}): earlier "${c.earlierQuestion}"; now "${c.question}"; answer "${c.answer}"`);
    lines.push(
      `  - label: same ${c.same ? "yes" : "no"}, for everyone ${c.forEveryone ? "yes" : "no"}; got: ${
        v ? `same ${v.same ? "yes" : "no"}, for everyone ${v.forEveryone ? "yes" : "no"}${v.scores ? ` (JEV ${v.scores.same.toFixed(2)}, ${v.scores.forEveryone.toFixed(2)})` : ""}` : `no answer (${r.failed})`
      }`,
    );
  }
  return lines.length ? lines : ["- None."];
}

function tableLines(runs: readonly BankRun[]): string[] {
  const rows = thresholdTable(runs);
  return [
    "| same at | for everyone at | same right | for everyone right | about one child given | missed reuses | gate |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.same} | ${r.forEveryone} | ${r.sameRight} | ${r.forEveryoneRight} | ${r.personalGiven} | ${r.missedReuses} | ${r.passes ? "passes" : "fails"} |`),
  ];
}

describe.skipIf(SKIP)("the standing-answers bank (live, costs a little)", () => {
  it("asks every case of each contestant and writes the report", { timeout: 60 * 60_000 }, async () => {
    const who = contestants();
    if (who.length === 0) throw new Error("no contestant: set TYPESAFE_API_KEY or ANTHROPIC_API_KEY, or STANDING_STAND_IN=1");
    mkdirSync(OUT, { recursive: true });
    const report: string[] = [
      `# Standing answers bank, ${TODAY}`,
      "",
      `${STANDING_BANK.length} cases (60 question pairs, 30 typed answers), ${ROUNDS} ${ROUNDS === 1 ? "round" : "rounds"}. JEV asked for ${JEV_MODEL}; Claude ${STANDING_CHECK_MODEL} at ${STANDING_CHECK_EFFORT} effort.`,
      "",
    ];
    const all: { contestant: string; round: number; runs: BankRun[] }[] = [];
    let total = 0;
    for (const checks of who) {
      for (let round = 1; round <= ROUNDS; round++) {
        console.log(`[standing] ${checks.id}, round ${round}`);
        const { runs, stopped } = await runBank(checks);
        all.push({ contestant: checks.id, round, runs });
        const score = scoreBank(runs);
        total += score.usd;
        report.push(...scoreLines(`${checks.id}, round ${round}`, score, stopped));
        report.push("Cases it got wrong:", "", ...missLines(runs), "");
        if (checks.id === "jev") report.push("JEV at other thresholds:", "", ...tableLines(runs), "");
      }
    }
    report.push(`Spent in all: about US$${total.toFixed(4)}.`, "");
    const reportFile = join(OUT, `standing-report-${TODAY}.md`);
    const answersFile = join(OUT, `standing-answers-${TODAY}.json`);
    writeFileSync(reportFile, report.join("\n"));
    writeFileSync(answersFile, JSON.stringify(all, null, 2));
    console.log([report.join("\n"), `Report: ${reportFile}`, `Every answer: ${answersFile}`].join("\n\n"));
    for (const a of all) expect(a.runs.length).toBeGreaterThan(0);
  });
});
