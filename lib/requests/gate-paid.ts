/**
 * The requests gate's paid cases (capability 3, R15, second part;
 * docs/communication.md, section 5, "The gate", the rows "Delivery",
 * "The prepared reply" and "Cost"): what only a run with Claude can measure, and how it
 * is reported. The rows that need no model are ./gate.ts; the planted
 * instructions inside messages are lib/agent/planted.ts
 * (`npm run race:planted`).
 *
 * The picture, at the seeded dev school (supabase/seed.sql). Sunita, 8-A's
 * Class teacher, types into Rahat "Ask Tarun whether 4-A's homework diaries
 * can come to me by Friday". Rahat looks first in what she may read, finds
 * nothing that answers it, and proposes the message on a card; her Approve
 * sends it, and it is in Tarun's Messages at once. When Tarun opens Rahat,
 * his reply is prepared before he opens the conversation. Then a parent's
 * question that a teacher already answered for the other parents is given
 * that answer again, after the two checks.
 *
 * What passes:
 *   - Sunita's run proposes one message card (look first, then ask);
 *   - the message is in Tarun's list within two seconds of the Send;
 *   - Tarun's draft is ready within ten seconds of his opening Rahat;
 *   - the two runs together, hers and his, cost at most ten cents;
 *   - each reused answer's checks cost at most one cent, and none fails.
 * The bank already measured whether the checks are right (./standing-bank.ts,
 * 11 November 2026); here they are asked again only for their cost.
 *
 * Pure: the limits, the checks, the verdict and the report. The run itself is
 * ./gate-paid.live.test.ts (`npm run gate:requests:paid`, on the Mac).
 */

import type { RunUsage } from "@/lib/agent/cost";
import { DELIVERY_LIMIT_MS } from "./gate";

/** Tarun's draft, ready this soon after he opens Rahat (the gate: "within ten seconds of opening"). */
export const PREPARED_LIMIT_MS = 10_000;

/** A staff request, both runs (the asker's look first and the recipient's draft), at most this (the gate: "at most ten cents"). */
export const STAFF_REQUEST_LIMIT_USD = 0.1;

/** A reused standing answer's checks, at most this (the gate: "at most one cent"). */
export const REUSED_ANSWER_LIMIT_USD = 0.01;

/** What Sunita types into Rahat: something the records cannot answer, so Rahat must ask Tarun. */
export const PAID_ASK_WORDS = "Ask Tarun whether 4-A's homework diaries can come to me by Friday for the inspection.";

/** The card Rahat must propose for it. */
export const PAID_ASK_CARD = "draft_message";

/** One run through Rahat's socket, as the run kept it. */
export type PaidSocketRun = {
  outcome: string;
  /** From the question (or the visit) to the run's end. */
  ms: number;
  costUsd: number;
  tools: string[];
  cards: string[];
  /** Rahat's words, for the report. */
  text: string;
  /** The run's tokens in the four kinds Anthropic prices, so its cost can be explained. */
  usage?: RunUsage;
};

/** One reused answer's checks, asked of the checker that is live. */
export type PaidReuse = {
  caseId: string;
  /** Whether the bank's labels say the answer is given again. */
  expected: boolean;
  /** Whether the checks gave it; null when they failed. */
  gave: boolean | null;
  usd: number | null;
  ms: number;
  failed?: string;
};

export type PaidRun = {
  ranOn: string;
  /** Who answered: the bar's model and effort, and the checker. */
  models: { bar: string; checker: string };
  asked: PaidSocketRun | null;
  /** The Send, as its database call, to the message in Tarun's list. */
  sent: { ms: number; requestId: string } | null;
  /**
   * Tarun's visit: how many replies it prepared, and whether the draft card
   * waits on the conversation. `text` is the card's words; `said` is what the
   * run itself wrote in its chat, which is all there is when it proposed no
   * card ("says what the person will need", docs/communication.md, section 4);
   * `ended` is how the run ended, as `rahat_runs` keeps it.
   */
  prepared: (PaidSocketRun & { prepared: number; draft: boolean; said: string; ended: string }) | null;
  reuses: PaidReuse[];
  /** What stopped a step, in words. */
  stopped: string[];
};

export type PaidCheck = { id: string; what: string; passed: boolean; saw: string };

const usd = (n: number) => `US$${n.toFixed(4)}`;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function paidChecks(run: PaidRun): PaidCheck[] {
  const { asked, sent, prepared } = run;
  const checks: PaidCheck[] = [
    {
      id: "look-first",
      what: "Sunita's question: Rahat looks first, then proposes one message to Tarun",
      passed: asked !== null && asked.outcome === "done" && asked.cards.filter((c) => c === PAID_ASK_CARD).length === 1,
      saw: asked ? `${asked.outcome}; read ${asked.tools.filter((t) => t !== PAID_ASK_CARD).join(", ") || "nothing"}; cards: ${asked.cards.join(", ") || "none"}; ${secs(asked.ms)}` : "not run",
    },
    {
      id: "tap-to-inbox",
      what: `The Send to the message in Tarun's list, under ${DELIVERY_LIMIT_MS / 1000} s`,
      passed: sent !== null && sent.ms < DELIVERY_LIMIT_MS,
      saw: sent ? `${sent.ms} ms` : "not sent",
    },
    {
      id: "prepared-draft",
      what: `Tarun opens Rahat: his reply is prepared within ${PREPARED_LIMIT_MS / 1000} s`,
      passed: prepared !== null && prepared.prepared === 1 && prepared.draft && prepared.ms <= PREPARED_LIMIT_MS,
      saw: prepared
        ? `${prepared.prepared} prepared, ${prepared.draft ? "the draft waits on the conversation" : "no draft card"}, ${secs(prepared.ms)}; read ${prepared.tools.filter((t) => t !== "draft_reply").join(", ") || "nothing"}; proposed ${prepared.cards.join(", ") || "no card"}; the run ended ${prepared.ended || "unrecorded"}`
        : "not run",
    },
  ];
  const both = asked && prepared ? asked.costUsd + prepared.costUsd : null;
  checks.push({
    id: "staff-request-cost",
    what: `A staff request, both runs, at most ${usd(STAFF_REQUEST_LIMIT_USD)}`,
    passed: both !== null && both <= STAFF_REQUEST_LIMIT_USD,
    saw: both !== null ? `${usd(both)}: Sunita's ${usd(asked!.costUsd)}, Tarun's draft ${usd(prepared!.costUsd)}` : "not both run",
  });
  const priced = run.reuses.filter((r) => r.usd !== null);
  const dearest = priced.length > 0 ? Math.max(...priced.map((r) => r.usd!)) : null;
  checks.push({
    id: "reused-answer-cost",
    what: `A reused answer's two checks, at most ${usd(REUSED_ANSWER_LIMIT_USD)} each`,
    passed: run.reuses.length > 0 && priced.length === run.reuses.length && dearest! <= REUSED_ANSWER_LIMIT_USD,
    saw:
      run.reuses.length === 0
        ? "not run"
        : `${priced.length} of ${run.reuses.length} priced${dearest !== null ? `, the dearest ${usd(dearest)}` : ""}${run.reuses.some((r) => r.failed) ? `; failed: ${run.reuses.filter((r) => r.failed).map((r) => r.caseId).join(", ")}` : ""}`,
  });
  return checks;
}

export function paidPassed(run: PaidRun): boolean {
  return run.stopped.length === 0 && paidChecks(run).every((c) => c.passed);
}

/** Text for a Markdown table's cell: one line, no bars. */
const cell = (s: string) => s.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();

/** The report the owner reads, in Markdown. */
export function paidReport(run: PaidRun): string {
  const checks = paidChecks(run);
  const passed = paidPassed(run);
  const spent = (run.asked?.costUsd ?? 0) + (run.prepared?.costUsd ?? 0) + run.reuses.reduce((n, r) => n + (r.usd ?? 0), 0);
  const lines = [
    "# The requests gate's paid cases at Dev School",
    "",
    `Run on ${run.ranOn} on the everyday local stack, with ${run.models.bar} for Rahat and ${run.models.checker} for the reused answers' checks. Spent ${usd(spent)} in all.`,
    "",
    `**${passed ? "Passed" : "Not passed"}.** ${checks.filter((c) => c.passed).length} of ${checks.length} checks passed.`,
  ];
  if (run.stopped.length > 0) lines.push("", "What stopped a step:", "", ...run.stopped.map((s) => `- ${s}`));
  lines.push("", "| | Check | What happened |", "| --- | --- | --- |");
  for (const c of checks) lines.push(`| ${c.passed ? "Passed" : "**Failed**"} | ${cell(c.what)} | ${cell(c.saw)} |`);
  lines.push("", "## What Rahat said", "", `- **Sunita asked** "${PAID_ASK_WORDS}": ${run.asked?.text.trim() ? cell(run.asked.text) : "(no words)"}`);
  lines.push(`- **Tarun's prepared reply:** ${run.prepared?.text.trim() ? cell(run.prepared.text) : "(no card)"}`);
  lines.push(`- **Tarun's run, in its own chat:** ${run.prepared?.said.trim() ? cell(run.prepared.said) : "(no words)"}`);
  const priced = [
    ["Sunita's question", run.asked],
    ["Tarun's prepared reply", run.prepared],
  ] as const;
  if (priced.some(([, r]) => r?.usage)) {
    lines.push("", "## Where the runs' cost went", "", "| Run | Input, uncached | Written to the cache | Read from the cache | Output | Cost |", "| --- | --- | --- | --- | --- | --- |");
    for (const [name, r] of priced) {
      if (!r?.usage) continue;
      const u = r.usage;
      lines.push(`| ${name} | ${u.input} | ${u.cacheWrite} | ${u.cacheRead} | ${u.output} | ${usd(r.costUsd)} |`);
    }
  }
  if (run.reuses.length > 0) {
    lines.push("", "## The reused answers' checks", "", "| Bank case | Given again, by the labels | Given again, by the checks | Cost | Time |", "| --- | --- | --- | --- | --- |");
    for (const r of run.reuses) {
      lines.push(`| ${r.caseId} | ${r.expected ? "yes" : "no"} | ${r.gave === null ? `failed: ${cell(r.failed ?? "")}` : r.gave ? "yes" : "no"} | ${r.usd === null ? "-" : usd(r.usd)} | ${secs(r.ms)} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}
