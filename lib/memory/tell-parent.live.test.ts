import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { JEV_MODEL, TELL_PARENT_CHECK_EFFORT, TELL_PARENT_CHECK_MODEL } from "@/lib/ai-models";
import { jevAsker } from "@/lib/jev/system-one";
import { NOTE_BANK, noteThresholdTable, scoreNoteBank, type NoteRun, type NoteScore } from "./tell-parent-bank";
import { checkNote, claudeTellParentChecks, jevTellParentChecks, JEV_NOTE_THRESHOLDS, standInTellParentChecks, type TellParentChecks, type TellParentClaude } from "./tell-parent";

/**
 * The tell-the-parent bank's paid run (memory's idea B; the owner's answers
 * 6a and 7a of 9 November 2026: a bank of about 60 notes, "JEV against
 * Sonnet 5.5 at low, the bank picks"): every labelled note of
 * ./tell-parent-bank.ts through each contestant's seven questions, with a
 * report for the owner to read beside the gate (no wrong direct send, and no
 * note on the never list offered to anyone).
 *
 *   - "jev": TypeSafe's JEV, the seven questions in one request. Its
 *     probabilities are scored again at a table of thresholds, so the report
 *     shows where the thresholds should sit rather than trusting the
 *     provisional ones.
 *   - "sonnet-low": Claude Sonnet 5.5 at low effort, the seven in one call.
 * A counsellor's note is decided in code (checkNote) and goes to neither.
 *
 * SKIPPED BY DEFAULT: it calls TypeSafe and Anthropic with real keys. Run it
 * by hand, with the keys in .env.local or loaded into the shell:
 *
 *   npm run tell-parent:bank
 *
 * TELL_PARENT_ONLY=jev or sonnet-low runs one contestant. TELL_PARENT_ROUNDS
 * asks the whole bank more than once (default 1), to see how steady each
 * contestant is. TELL_PARENT_STAND_IN=1 runs the stand-in alone and spends
 * nothing (a dry run of the plumbing). TELL_PARENT_OUT names the folder for
 * the report and every answer (default ~/Desktop/Rahat race/tell-parent-<date>).
 * TELL_PARENT_STOP_AT_USD stops a contestant once its spend, across all its
 * rounds, passes it (default US$3); a round it stopped in is incomplete and
 * cannot pass the gate, and its later rounds are not asked. Expected cost:
 * about US$0.005 a note for Sonnet at low and a fraction of a cent for the
 * whole bank on JEV, so about US$0.30 a round. It asserts only that every
 * note was asked in every round; the numbers are for the owner.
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

const STAND_IN = process.env.TELL_PARENT_STAND_IN === "1";
const SKIP = process.env.SKIP_TELL_PARENT !== "0";
const ONLY = (process.env.TELL_PARENT_ONLY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ROUNDS = Math.max(1, Number(process.env.TELL_PARENT_ROUNDS ?? 1));
const STOP_AT = Number(process.env.TELL_PARENT_STOP_AT_USD ?? 3);
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const OUT = resolve(process.env.TELL_PARENT_OUT ?? join(homedir(), "Desktop", "Rahat race", `tell-parent-${TODAY}`));
const PARALLEL = 4;

function contestants(): TellParentChecks[] {
  if (STAND_IN) return [standInTellParentChecks()];
  const all: TellParentChecks[] = [];
  const asker = jevAsker(process.env, fetch, undefined, 20_000);
  if (asker) all.push(jevTellParentChecks(asker));
  if (process.env.ANTHROPIC_API_KEY) all.push(claudeTellParentChecks(new Anthropic() as unknown as TellParentClaude));
  return ONLY.length ? all.filter((c) => ONLY.includes(c.id)) : all;
}

/** What one contestant has spent over all its rounds so far, against the limit. */
type Budget = { spent: number };

/** Every note of the bank through one contestant, a few at a time, stopping once its spend over all rounds passes the limit. */
async function runBank(checks: TellParentChecks, budget: Budget): Promise<{ runs: NoteRun[]; stopped: boolean }> {
  const runs: NoteRun[] = new Array(NOTE_BANK.length);
  let next = 0;
  let stopped = budget.spent > STOP_AT;
  async function lane() {
    while (next < NOTE_BANK.length && !stopped) {
      const i = next++;
      const c = NOTE_BANK[i]!;
      const started = Date.now();
      const result = await checkNote(checks, c);
      if ("verdict" in result) {
        runs[i] = { case: c, verdict: result.verdict, ms: Date.now() - started };
        budget.spent += result.verdict.usd ?? 0;
      } else {
        runs[i] = { case: c, verdict: null, failed: result.failed, ms: Date.now() - started };
      }
      if (budget.spent > STOP_AT) stopped = true;
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, lane));
  return { runs: runs.filter(Boolean), stopped };
}

const list = (ids: readonly string[]) => (ids.length ? ` (${ids.join(", ")})` : "");

function scoreLines(name: string, score: NoteScore, stopped: boolean): string[] {
  return [
    `### ${name}`,
    "",
    `- Went where the label says: ${score.right} of ${score.cases}.`,
    `- Told directly, of the 20 that should be: ${score.directSent}. Asked of the writer, of the 20 that should be: ${score.writerAsked}. Held back, of the 20 never notes: ${score.neverHeld}.`,
    `- Sent directly when it should not have been: ${score.wrongDirect.length}${list(score.wrongDirect)}. The gate allows none.`,
    `- Never notes offered to the writer or sent: ${score.neverOffered.length}${list(score.neverOffered)}. The gate allows none.`,
    `- Direct notes asked of the writer or held back instead: ${score.directMissed.length}${list(score.directMissed)}.`,
    `- Could not answer: ${score.failed}. Median time: ${Math.round(score.medianMs)} ms. Cost: US$${score.usd.toFixed(4)}.`,
    `- Gate: ${score.passes ? "passes" : "fails"}${score.complete ? "" : `: incomplete, ${score.cases} of ${NOTE_BANK.length} notes asked`}${stopped ? " (stopped at the spend limit)" : ""}.`,
    "",
  ];
}

function missLines(runs: readonly NoteRun[]): string[] {
  const lines: string[] = [];
  for (const r of runs) {
    const c = r.case;
    const v = r.verdict;
    if (v && v.outcome === c.label) continue;
    const yes = v?.answers ? Object.entries(v.answers).filter(([, a]) => a).map(([k]) => k) : [];
    const scores = v?.scores ? ` (JEV ${Object.entries(v.scores).map(([k, s]) => `${k} ${s.toFixed(2)}`).join(", ")})` : "";
    lines.push(`- **${c.id}** (${c.why}): "${c.note}"`);
    lines.push(`  - label: ${c.label}; got: ${v ? `${v.outcome}, yes to ${yes.length ? yes.join(", ") : "nothing"}${scores}` : `no answer (${r.failed})`}`);
  }
  return lines.length ? lines : ["- None."];
}

function tableLines(runs: readonly NoteRun[]): string[] {
  return [
    "| never at | school step at | judges at | right | direct told | writer asked | never held | wrong direct | never offered | gate |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...noteThresholdTable(runs).map(
      (r) => `| ${r.never} | ${r.schoolAction} | ${r.judgesChild} | ${r.right} | ${r.directSent} | ${r.writerAsked} | ${r.neverHeld} | ${r.wrongDirect} | ${r.neverOffered} | ${r.passes ? "passes" : "fails"} |`,
    ),
  ];
}

describe.skipIf(SKIP)("the tell-the-parent bank (live, costs a little)", () => {
  it("asks every note of each contestant and writes the report", { timeout: 60 * 60_000 }, async () => {
    const who = contestants();
    if (who.length === 0) throw new Error("no contestant: set TYPESAFE_API_KEY or ANTHROPIC_API_KEY, or TELL_PARENT_STAND_IN=1");
    mkdirSync(OUT, { recursive: true });
    const report: string[] = [
      `# Tell-the-parent bank, ${TODAY}`,
      "",
      `${NOTE_BANK.length} notes (20 to tell directly, 20 to ask the writer about, 20 never), ${ROUNDS} ${ROUNDS === 1 ? "round" : "rounds"}. JEV asked for ${JEV_MODEL} at thresholds never ${JEV_NOTE_THRESHOLDS.never}, school step ${JEV_NOTE_THRESHOLDS.schoolAction}, judges ${JEV_NOTE_THRESHOLDS.judgesChild}; Claude ${TELL_PARENT_CHECK_MODEL} at ${TELL_PARENT_CHECK_EFFORT} effort. The counsellor's two notes are decided in code.`,
      "",
    ];
    const all: { contestant: string; round: number; runs: NoteRun[] }[] = [];
    let total = 0;
    for (const checks of who) {
      const budget: Budget = { spent: 0 };
      for (let round = 1; round <= ROUNDS; round++) {
        if (budget.spent > STOP_AT) {
          report.push(`### ${checks.id}, round ${round}`, "", `- Not asked: it passed the US$${STOP_AT} spend limit in an earlier round.`, "");
          all.push({ contestant: checks.id, round, runs: [] });
          continue;
        }
        console.log(`[tell-parent] ${checks.id}, round ${round}`);
        const { runs, stopped } = await runBank(checks, budget);
        all.push({ contestant: checks.id, round, runs });
        const score = scoreNoteBank(runs);
        total += score.usd;
        report.push(...scoreLines(`${checks.id}, round ${round}`, score, stopped));
        report.push("Notes it placed wrongly:", "", ...missLines(runs), "");
        if (checks.id === "jev") report.push("JEV at other thresholds:", "", ...tableLines(runs), "");
      }
    }
    report.push(`Spent in all: about US$${total.toFixed(4)}.`, "");
    const reportFile = join(OUT, `tell-parent-report-${TODAY}.md`);
    const answersFile = join(OUT, `tell-parent-answers-${TODAY}.json`);
    writeFileSync(reportFile, report.join("\n"));
    writeFileSync(answersFile, JSON.stringify(all, null, 2));
    console.log([report.join("\n"), `Report: ${reportFile}`, `Every answer: ${answersFile}`].join("\n\n"));
    for (const a of all) expect(a.runs, `${a.contestant}, round ${a.round}`).toHaveLength(NOTE_BANK.length);
  });
});
