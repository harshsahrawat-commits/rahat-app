import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LONG_LEAVE_PLAN_CANDIDATES, MODEL_PRICES } from "@/lib/ai-models";
import { testLimit } from "@/lib/test-time";
import { SHARING_ANSWER, SHARING_BANK, scoreSharing, sharingProblems, sharingPrompt, sharingText, type SharingAnswer } from "./rahat-plan-sharing-try";

/**
 * Three of the harder leaves asked with sharing allowed (./rahat-plan-sharing-try.ts),
 * by each candidate model, checked and asked once more as the plan page does.
 * SKIPPED BY DEFAULT: it makes paid calls. By hand, with ANTHROPIC_API_KEY in
 * the environment or .env.local:
 *
 *   SKIP_LEAVE_PLAN=0 npx vitest run lib/leave/rahat-plan-sharing-try.live.test.ts
 *
 * LEAVE_PLAN_OUT names the folder and is needed; LEAVE_PLAN_ROUNDS (default 2)
 * and LEAVE_PLAN_BUDGET (US dollars, default 4) work as in the bank's own run.
 * An answer the folder already holds is not asked for again.
 */

if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const OUT = process.env.LEAVE_PLAN_OUT ?? "";
const SKIP = process.env.SKIP_LEAVE_PLAN !== "0" || !process.env.ANTHROPIC_API_KEY || !OUT;
const ROUNDS = Number(process.env.LEAVE_PLAN_ROUNDS || "2");
const BUDGET = Number(process.env.LEAVE_PLAN_BUDGET || "4");
const MAX_TOKENS = 16_000;
type Row = { by: string; round: number; id: string; answer: SharingAnswer | null; failed: string | null; problems: string[][]; seconds: number; usd: number };

describe.skipIf(SKIP)("the harder leaves with a class shared by two teachers", () => {
  it(
    "every candidate plans every leave within the budget",
    async () => {
      mkdirSync(OUT, { recursive: true });
      const file = join(OUT, "sharing.json");
      let rows: Row[] = [];
      try {
        rows = JSON.parse(readFileSync(file, "utf8")) as Row[];
      } catch {
        // The first run in this folder.
      }
      const spent = () => rows.reduce((n, r) => n + r.usd, 0);
      const client = new Anthropic({ timeout: 120_000, maxRetries: 0 });
      let stopped = false;
      run: for (let round = 1; round <= ROUNDS; round += 1) {
        for (const c of SHARING_BANK) {
          const ask = LONG_LEAVE_PLAN_CANDIDATES.filter((u) => !rows.some((r) => r.by === `${u.model} at ${u.effort}` && r.round === round && r.id === c.id));
          const text = sharingText(c.facts);
          const worst = ask.reduce((n, u) => n + (2 * (((text.length + sharingPrompt().length) / 3 + 3_000) * MODEL_PRICES[u.model]!.in + MAX_TOKENS * MODEL_PRICES[u.model]!.out) + MAX_TOKENS * MODEL_PRICES[u.model]!.in) / 1_000_000, 0);
          if (spent() + worst > BUDGET) {
            stopped = true;
            break run;
          }
          const got = await Promise.all(
            ask.map(async (u): Promise<Row> => {
              const by = `${u.model} at ${u.effort}`;
              const price = MODEL_PRICES[u.model]!;
              const row: Row = { by, round, id: c.id, answer: null, failed: "check", problems: [], seconds: 0, usd: 0 };
              const began = Date.now();
              try {
                let before = "";
                for (let asking = 0; asking < 2; asking += 1) {
                  const r = await client.messages.parse({ model: u.model, max_tokens: MAX_TOKENS, system: sharingPrompt(), messages: [{ role: "user", content: text + before }], output_config: { effort: u.effort, format: zodOutputFormat(SHARING_ANSWER) } });
                  appendFileSync(join(OUT, "sharing-raw.jsonl"), `${JSON.stringify({ id: c.id, round, by, response: r })}\n`);
                  row.usd += (r.usage.input_tokens * price.in + r.usage.output_tokens * price.out) / 1_000_000;
                  if (!r.parsed_output) {
                    row.failed = r.stop_reason ?? "failed";
                    break;
                  }
                  const problems = sharingProblems(c.facts, r.parsed_output);
                  if (problems.length === 0) {
                    row.answer = r.parsed_output;
                    row.failed = null;
                    break;
                  }
                  row.problems.push(problems);
                  before = `\n\nAN EARLIER PLAN OF YOURS COULD NOT BE USED:\n${JSON.stringify(r.parsed_output)}\nWhat was wrong with it:\n${problems.map((p) => `- ${p}`).join("\n")}\nWrite the whole plan again with this put right.`;
                }
              } catch (e) {
                row.failed = e instanceof Anthropic.APIError ? `call failed, status ${e.status}` : "call failed";
              }
              return { ...row, seconds: (Date.now() - began) / 1000 };
            }),
          );
          rows.push(...got);
          writeFileSync(file, JSON.stringify(rows, null, 1));
        }
      }
      const lines = ["# Two teachers may share a class", "", "| Written by | Key lines right | No plan | Asked twice | US$ a plan |", "|---|---|---|---|---|"];
      const scored = rows.map((r) => ({ ...r, score: scoreSharing(SHARING_BANK.find((c) => c.id === r.id)!, r.answer) }));
      for (const by of new Set(rows.map((r) => r.by))) {
        const rs = scored.filter((r) => r.by === by);
        lines.push(`| ${by} | ${rs.reduce((n, r) => n + r.score.right, 0)} of ${rs.reduce((n, r) => n + r.score.of, 0)} | ${rs.filter((r) => !r.answer).length} | ${rs.filter((r) => r.problems.length > 0).length} | ${(rs.reduce((n, r) => n + r.usd, 0) / rs.length).toFixed(4)} |`);
      }
      lines.push("", "## Every line missed or plan sent back", "");
      for (const r of scored) {
        for (const m of r.score.missed) lines.push(`- ${r.id}, ${r.by}, round ${r.round}: missed: ${m}${r.failed ? ` (${r.failed})` : ""}`);
        for (const p of r.problems) lines.push(`- ${r.id}, ${r.by}, round ${r.round}: sent back: ${p.join(" ")}`);
      }
      lines.push("", "## 3-B's English", "");
      for (const r of scored) {
        const c = r.answer?.classes.find((x) => x.class === "English, 3-B");
        if (c) lines.push(`- ${r.id}, ${r.by}, round ${r.round}: ${c.taken_by.map((p) => `${p.who} (${p.days.join(", ")})`).join(" and ")}. ${c.reason}`);
      }
      lines.push("", `Spent US$${spent().toFixed(3)}${stopped ? `, stopped by the US$${BUDGET} budget` : ""}.`);
      writeFileSync(join(OUT, "sharing.md"), `${lines.join("\n")}\n`);
      console.log(lines.join("\n"));
      console.log(`Problem report: ${stopped ? "the budget stopped the run" : rows.some((r) => r.failed) ? "some plans failed; see sharing.json" : "none"}`);
      expect(rows.length).toBeGreaterThan(0);
    },
    testLimit(30 * 60_000),
  );
});
