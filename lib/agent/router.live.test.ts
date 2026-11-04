import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { jevAsker } from "@/lib/jev/system-one";
import { ROUTER_BANK, type BankQuestion } from "./router-bank";
import { kindFrom, ROUTE_TABLE, ROUTER_QUESTIONS, routerState, type RouteKind } from "./router";

/**
 * The router's gate (the agent plan, "The router and the step stop"): the
 * thirty labelled first questions (./router-bank.ts) through JEV, with the
 * router's own rule. It fails if any job reaches a model other than Sonnet
 * 5.5, and reports how often the kind matches the label, which questions
 * went to Haiku, and how long JEV took.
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

type Row = { q: BankQuestion; kind: RouteKind; read: string; changes: number; ms: number; model: string };

describe.skipIf(SKIP)("the router on the labelled first questions (live, costs a little)", () => {
  it("sends every job to Sonnet and reports how the rest were read", async () => {
    const jev = jevAsker(process.env, fetch, undefined, 10_000)!;
    const rows: Row[] = [];
    for (const q of ROUTER_BANK) {
      const started = Date.now();
      const { answers, model } = await jev.ask(routerState(q.words, null), ROUTER_QUESTIONS);
      const kind = kindFrom(answers);
      const read = answers.kind.type === "choice" ? `${answers.kind.choice} ${answers.kind.probabilities[answers.kind.choice]?.toFixed(2)}` : "?";
      const changes = answers.changes.type === "noul" ? answers.changes.noul : NaN;
      rows.push({ q, kind, read, changes, ms: Date.now() - started, model });
    }

    const matched = rows.filter((r) => r.kind === r.q.expected).length;
    const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
    const lines = [
      `JEV ${rows[0]?.model}: ${matched}/${rows.length} read as labelled; ${rows.filter((r) => ROUTE_TABLE[r.kind].model !== RAHAT_BAR_MODEL).length} to Haiku`,
      `  time: middle ${ms[Math.floor(ms.length / 2)]} ms, slowest ${ms.at(-1)} ms`,
      ...rows.map((r) => `  ${r.q.id} [${r.q.expected} -> ${r.kind}] kind ${r.read}, changes ${r.changes.toFixed(2)}: ${r.q.words}`),
    ];
    console.log(lines.join("\n"));

    // The gate: every job that drafts or changes reaches Sonnet 5.5.
    const strays = rows.filter((r) => r.q.expected === "job" && ROUTE_TABLE[r.kind].model !== RAHAT_BAR_MODEL);
    expect(strays.map((r) => r.q.id)).toEqual([]);
  }, 120_000);
});
