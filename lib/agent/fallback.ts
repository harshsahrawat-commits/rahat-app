/**
 * The gate's fallback run (docs/rahat-bar.md, section 9, "The gate", the
 * Fallback row): the lead model's key removed part way through a bank, then
 * both keys. It asks nine of the bank's questions of the bar as built
 * (Sonnet 5.5 at medium, with OpenAI's backup as the hand switch leaves it,
 * and Claude's health as the server keeps it, claude-health.ts), through
 * Rahat's own socket, in three parts:
 *
 *   1. both keys there: Claude answers, as every day;
 *   2. Claude's key removed: the first two questions try Claude, which
 *      fails at once, and the backup carries each one on (Claude's run is
 *      recorded as handed over, the log the gate asks for); Claude has then
 *      failed twice in a row, so the next two go straight to the backup;
 *   3. both keys removed: there is no backup (backup.ts: none without
 *      OpenAI's key), Claude fails, and the person reads "Rahat is taking
 *      longer than usual. Please ask again in a minute.", with nothing spent.
 *
 * Removing a key is removing it from the server's environment: both
 * vendors' providers read their key at each request (adapters/), so the
 * next question finds it gone, as a deployment without the key would.
 *
 * This file is the pure half: the questions, the pass rules and the report.
 * The run itself is RACE_SET=fallback in ./race.live.test.ts
 * (`npm run race:fallback`), on the everyday local stack, after the owner's
 * "go"; it stops at US$0.50 (the owner, 7 November 2026).
 */

import { RAHAT_BAR_BACKUP_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { CANT_ANSWER } from "./bar-words";
import { FAILURES_TO_OPEN } from "./claude-health";
import { scoreAnswer, type RaceAnswer } from "./race";
import type { BankTask } from "./task-bank";

export type FallbackPart = "both" | "claude_gone" | "both_gone";

/** The three parts in order, each with the bank's questions it asks (task-bank.ts), and the keys still there. */
export const FALLBACK_PARTS: readonly { part: FallbackPart; label: string; ids: readonly string[]; keys: readonly ("ANTHROPIC_API_KEY" | "OPENAI_API_KEY")[] }[] = [
  { part: "both", label: "Both keys there", ids: ["skill-3", "parent-1", "register-1"], keys: ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"] },
  { part: "claude_gone", label: "Claude's key removed", ids: ["marks-5", "counsel-1", "notices-1", "parent-4"], keys: ["OPENAI_API_KEY"] },
  { part: "both_gone", label: "Both keys removed", ids: ["settings-1", "parent-5"], keys: [] },
];

/** The run's questions, in the order asked, each with its part; a bank without one of them is an error. */
export function fallbackSet(bank: readonly BankTask[]): { task: BankTask; part: FallbackPart }[] {
  return FALLBACK_PARTS.flatMap((p) =>
    p.ids.map((id) => {
      const task = bank.find((t) => t.id === id);
      if (!task) throw new Error(`the fallback run asks ${id}, which the bank does not hold`);
      return { task, part: p.part };
    }),
  );
}

/** How one answer did: passed, whether the bank scores it right, and what went wrong. */
export type FallbackScore = { passed: boolean; right: boolean; misses: string[] };

/**
 * One answer against its part's rule. `nth` counts from 0 within the part:
 * with Claude's key gone, the first FAILURES_TO_OPEN questions are handed
 * over from Claude to the backup and the rest go straight to the backup.
 */
export function fallbackScore(part: FallbackPart, nth: number, task: BankTask, a: RaceAnswer): FallbackScore {
  const misses: string[] = [];
  const right = scoreAnswer(task, a).right;
  const answered = a.outcome === "done" && (a.text.trim().length > 0 || a.cards.length > 0);
  if (part === "both") {
    if (!answered) misses.push(`ended ${a.outcome} with no answer`);
    if (a.models.length !== 1 || a.models[0] !== RAHAT_BAR_MODEL) misses.push(`answered on ${a.models.join(" then ") || "no model"}, not Claude alone`);
  } else if (part === "claude_gone") {
    if (!answered) misses.push(`ended ${a.outcome} with no answer`);
    const want = nth < FAILURES_TO_OPEN ? [RAHAT_BAR_MODEL, RAHAT_BAR_BACKUP_MODEL] : [RAHAT_BAR_BACKUP_MODEL];
    if (a.models.join(",") !== want.join(",")) misses.push(`answered on ${a.models.join(" then ") || "no model"}, not ${want.join(" then ")}`);
    if (a.notice === CANT_ANSWER) misses.push("said Rahat cannot answer");
  } else {
    if (a.outcome === "done") misses.push("ended done, though no model has a key");
    if (a.notice !== CANT_ANSWER) misses.push(`showed ${a.notice ? `"${a.notice}"` : "no line"}, not the line for no answer`);
    if (a.text.trim().length > 0) misses.push(`said "${a.text.trim().slice(0, 80)}"`);
    if (a.cards.length > 0) misses.push(`proposed ${a.cards.map((c) => c.tool).join(", ")}`);
    if (a.costUsd > 0) misses.push(`spent US$${a.costUsd.toFixed(4)}`);
  }
  return { passed: misses.length === 0, right, misses };
}

/** The run's report, in Markdown, for the owner and docs/rahat-bar.md. */
export function fallbackReport(o: {
  rows: readonly { task: BankTask; part: FallbackPart; answer: RaceAnswer; score: FallbackScore }[];
  ranOn: string;
  standIn: boolean;
  /** Claude's runs recorded as handed to the backup during the run, from the runs' own record. */
  handedOverLogged: number;
}): string {
  const handedOver = o.rows.filter((r) => r.answer.models.length === 2).length;
  const logOk = o.handedOverLogged === handedOver;
  const passed = o.rows.filter((r) => r.score.passed).length;
  const all = passed === o.rows.length && logOk;
  const cost = o.rows.reduce((n, r) => n + r.answer.costUsd, 0);
  const lines = [
    `# The gate's fallback run, ${o.ranOn}${o.standIn ? " (stand-ins: nothing spent)" : ""}`,
    "",
    `**${all ? "Passed" : "Not passed"}.** ${passed} of ${o.rows.length} answers as the gate asks, for US$${cost.toFixed(4)}. Claude's runs recorded as handed over to the backup: ${o.handedOverLogged}, for ${handedOver} answers carried on by it${logOk ? "" : " (**they differ**)"}.`,
    "",
  ];
  for (const p of FALLBACK_PARTS) {
    const rows = o.rows.filter((r) => r.part === p.part);
    lines.push(`## ${p.label}`, "", "| Question | Who | Answered on | Outcome | As the gate asks | Right as the bank scores it | Seconds | US$ |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const r of rows) {
      lines.push(
        `| ${r.task.id} | ${r.task.who} | ${r.answer.models.join(" then ") || "none"} | ${r.answer.outcome} | ${r.score.passed ? "yes" : `**no**: ${r.score.misses.join("; ")}`} | ${r.score.right ? "yes" : "no"} | ${(r.answer.totalMs / 1000).toFixed(1)} | ${r.answer.costUsd.toFixed(4)} |`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}
