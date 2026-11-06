import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { jevAsker, JevError } from "@/lib/jev/system-one";
import { ROUTER_BANK, type BankQuestion } from "./router-bank";
import { firstPick, kindFrom, ROUTER_QUESTIONS, routerState, type RouteKind } from "./router";

/**
 * The router's gate (docs/rahat-bar.md, section 9, the gate's "The router
 * and the step stop"): the thirty-three labelled first questions
 * (./router-bank.ts) through JEV, with the router's own rule. It fails if
 * any job reaches a model other than Sonnet 5.5, and reports how often the
 * kind matches the label, which questions went to Haiku, and how long JEV
 * took.
 *
 * A call JEV does not answer in time is counted as the app counts it: the
 * fallback, Sonnet 5.5 at medium (router.ts, firstPick), and the check goes
 * on with the rest, so one slow answer still leaves a verdict (#557; on
 * 4 November 2026 two runs stopped at a single slow call and printed
 * nothing). More than SLOW_ALLOWED such calls means JEV was not answering
 * normally: the check stops there and says so, rather than spend more
 * credit on a verdict that would mostly measure the fallback.
 *
 * SKIPPED BY DEFAULT: it calls TypeSafe with a real key, which costs a
 * little. Run it by hand, with TYPESAFE_API_KEY in .env.local, once the
 * owner has said yes:
 *
 *   npm run test:jev:router
 */

if (!process.env.TYPESAFE_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^TYPESAFE_API_KEY=(.+)$/m);
    if (match) process.env.TYPESAFE_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_JEV !== "0" || !process.env.TYPESAFE_API_KEY;

/** How long one call may take here; the app itself waits 1.5 seconds (ROUTER_TIMEOUT_MS). */
const CALL_MS = 10_000;

/** Calls JEV may leave unanswered before the check stops with no verdict: a tenth of the bank. */
const SLOW_ALLOWED = 3;

/** `kind` is null when JEV did not answer, as the router hands it to firstPick. */
type Row = { q: BankQuestion; kind: RouteKind | null; read: string; changes: number; ms: number; model: string | null };

describe.skipIf(SKIP)("the router on the labelled first questions (live, costs a little)", () => {
  it("sends every job to Sonnet and reports how the rest were read", async () => {
    const jev = jevAsker(process.env, fetch, undefined, CALL_MS)!;
    const rows: Row[] = [];
    let unanswered = 0;
    for (const q of ROUTER_BANK) {
      const started = Date.now();
      try {
        const { answers, model } = await jev.ask(routerState(q.words, null), ROUTER_QUESTIONS);
        const read = answers.kind.type === "choice" ? `${answers.kind.choice} ${answers.kind.probabilities[answers.kind.choice]?.toFixed(2)}` : "?";
        const changes = answers.changes.type === "noul" ? answers.changes.noul : NaN;
        rows.push({ q, kind: kindFrom(answers), read, changes, ms: Date.now() - started, model });
      } catch (error) {
        unanswered += 1;
        rows.push({ q, kind: null, read: `no answer (${error instanceof JevError ? error.message : "unreadable"})`, changes: NaN, ms: Date.now() - started, model: null });
        if (unanswered > SLOW_ALLOWED) break;
      }
    }

    const answered = rows.filter((r) => r.kind !== null);
    const matched = answered.filter((r) => r.kind === r.q.expected).length;
    const ms = answered.map((r) => r.ms).sort((a, b) => a - b);
    const lines = [
      `JEV ${answered[0]?.model ?? "?"}: ${matched}/${answered.length} answered read as labelled; ${rows.filter((r) => firstPick(r.kind).model !== RAHAT_BAR_MODEL).length} to Haiku; ${unanswered} not answered (counted as the fallback, Sonnet at medium)`,
      `  time of the answered: middle ${ms[Math.floor(ms.length / 2)] ?? "?"} ms, slowest ${ms.at(-1) ?? "?"} ms`,
      ...rows.map((r) => `  ${r.q.id} [${r.q.expected} -> ${r.kind ?? "fallback"}] kind ${r.read}, changes ${r.changes.toFixed(2)}, ${r.ms} ms: ${r.q.words}`),
    ];
    console.log(lines.join("\n"));

    // No verdict when JEV mostly did not answer: run it again later.
    expect(unanswered, `JEV left ${unanswered} of ${rows.length} calls unanswered; run the check again when it answers normally`).toBeLessThanOrEqual(SLOW_ALLOWED);
    expect(rows).toHaveLength(ROUTER_BANK.length);
    // The gate: every job that drafts or changes reaches Sonnet 5.5.
    const strays = rows.filter((r) => r.q.expected === "job" && firstPick(r.kind).model !== RAHAT_BAR_MODEL);
    expect(strays.map((r) => r.q.id)).toEqual([]);
  }, ROUTER_BANK.length * 2 * CALL_MS);
});
