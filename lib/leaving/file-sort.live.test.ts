import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FILE_SORT_EFFORT, FILE_SORT_MODEL, MODEL_PRICES } from "@/lib/ai-models";
import { testLimit } from "@/lib/test-time";
import { sortWorkingFile, type FileSort, type SortInput } from "./file-sort";
import { BANKS, bankInput, bankParts, scoreSort, type Score } from "./file-sort-bank";

/**
 * Rahat sorting the bank of made-up working files for real (./file-sort-bank.ts;
 * docs/leaving-plan.md, Part 11): each file goes through the same call the
 * leaver's page will use (./file-sort.ts), its checks included, and the sort
 * is scored against the answer key written before any run. The owner judges
 * the findings: the part right, the hidden passages found, any file or passage
 * that would reach the wrong colleague (none allowed), and the files left not
 * sure.
 *
 * It writes report.json (each file's sort, reason, passages, score and
 * tokens) and report.md (the tallies and every miss, for the owner) to one
 * folder, again after each file, so a run cut short keeps what was paid for.
 *
 * SKIPPED BY DEFAULT: it makes paid calls with a real key. Run it by hand with
 * ANTHROPIC_API_KEY in the environment or in .env.local:
 *
 *   npm run files:sort
 *
 * FILE_SORT_SET picks round 1, 2 or both (default both); FILE_SORT_OUT names
 * the folder (default: the system's temporary folder); FILE_SORT_BUDGET (US
 * dollars, default 2) stops the run before a file that could pass it. Both
 * rounds cost about US$0.30. It asserts only that every file was sorted or
 * stopped by the budget; the rest is for the owner to judge.
 */

if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const match = readFileSync(".env.local", "utf8").match(/^ANTHROPIC_API_KEY=(.+)$/m);
    if (match) process.env.ANTHROPIC_API_KEY = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_FILE_SORT !== "0" || !process.env.ANTHROPIC_API_KEY;
const OUT = process.env.FILE_SORT_OUT || join(tmpdir(), "rahat-file-sort");
const BUDGET = Number(process.env.FILE_SORT_BUDGET || "2");
const ROUNDS = (process.env.FILE_SORT_SET === "1" ? [1] : process.env.FILE_SORT_SET === "2" ? [2] : [1, 2]) as (1 | 2)[];
const PRICE = MODEL_PRICES[FILE_SORT_MODEL]!;
/**
 * The most one file may cost before it is sent: its words at about three
 * characters a token (a PDF or a picture at 20,000 tokens), the instruction,
 * and the whole max_tokens.
 */
function worstUsd(file: SortInput): number {
  const tokensIn = (file.kind === "text" ? Math.ceil(file.text.length / 3) : 20_000) + 3_000;
  return (tokensIn * PRICE.in + 8_000 * PRICE.out) / 1_000_000;
}

type Row = { round: number; id: string; group: string; title: string; expected: string; sorted: FileSort; score: Score; usd: number };

function report(rows: Row[], spent: number, stopped: boolean): string {
  const lines = [`# Rahat's file sorting on the bank: ${FILE_SORT_MODEL} at ${FILE_SORT_EFFORT} effort`, ""];
  for (const round of ROUNDS) {
    const rs = rows.filter((r) => r.round === round);
    if (rs.length === 0) continue;
    const mixed = rs.filter((r) => r.group === "mixed");
    lines.push(
      `## Round ${round}: ${rs.length} of ${BANKS[round].files.length} files`,
      "",
      `- Main part right: ${rs.filter((r) => r.score.mainRight).length} of ${rs.length}`,
      `- Hidden passages found: ${mixed.reduce((n, r) => n + r.score.hiddenFound, 0)} of ${mixed.reduce((n, r) => n + r.score.hiddenTotal, 0)}`,
      `- Wrong person: ${rs.filter((r) => r.score.wrongPerson.length > 0).length} files`,
      `- Not sure: ${rs.filter((r) => r.score.unsure).map((r) => `${r.id} (${r.sorted.unsure})`).join(", ") || "none"}`,
      "",
    );
  }
  const misses = rows.filter((r) => !r.score.mainRight || r.score.wrongPerson.length > 0 || r.score.hiddenFound < r.score.hiddenTotal);
  lines.push("## Every miss", "");
  for (const r of misses) {
    lines.push(`- ${r.id} "${r.title}": expected ${r.expected}, sorted ${r.sorted.partKey ?? "not sure"} (${r.sorted.reason})`);
    for (const w of r.score.wrongPerson) lines.push(`  - wrong person: ${w}`);
    if (r.score.hiddenFound < r.score.hiddenTotal) lines.push(`  - passages found ${r.score.hiddenFound} of ${r.score.hiddenTotal}`);
  }
  if (misses.length === 0) lines.push("None.");
  lines.push("", `Spent US$${spent.toFixed(3)}${stopped ? `, stopped by the US$${BUDGET} budget` : ""}.`);
  return lines.join("\n") + "\n";
}

describe.skipIf(SKIP)("Rahat sorting the bank of made-up working files", () => {
  it(
    "sorts every file of the chosen rounds within the budget",
    async () => {
      mkdirSync(OUT, { recursive: true });
      const rows: Row[] = [];
      let spent = 0;
      let stopped = false;
      for (const round of ROUNDS) {
        const bank = BANKS[round];
        for (const file of bank.files) {
          const input = await bankInput(file);
          if (spent + worstUsd(input) > BUDGET) {
            stopped = true;
            break;
          }
          const key = bank.key.find((k) => k.id === file.id)!;
          const sorted = await sortWorkingFile(bank.leavers[file.leaver]!.name, bankParts(bank, file.leaver), input);
          const usd = ((sorted.usage?.inputTokens ?? 0) * PRICE.in + (sorted.usage?.outputTokens ?? 0) * PRICE.out) / 1_000_000;
          spent += usd;
          rows.push({ round, id: file.id, group: key.group, title: file.title, expected: key.main, sorted, score: scoreSort(key, sorted), usd });
          writeFileSync(join(OUT, "report.json"), JSON.stringify({ model: FILE_SORT_MODEL, effort: FILE_SORT_EFFORT, spent, rows }, null, 1));
          writeFileSync(join(OUT, "report.md"), report(rows, spent, stopped));
          console.log(`${file.id} ${sorted.partKey ?? `not sure (${sorted.unsure})`}${rows.at(-1)!.score.wrongPerson.length ? " WRONG PERSON" : ""} US$${spent.toFixed(3)}`);
        }
        if (stopped) break;
      }
      writeFileSync(join(OUT, "report.md"), report(rows, spent, stopped));
      console.log(`Report: ${join(OUT, "report.md")}`);
      console.log(`Problem report: ${rows.some((r) => ["failed", "refused"].includes(r.sorted.unsure ?? "")) ? "some calls failed or were refused; see report.json" : "none"}`);
      const total = ROUNDS.reduce((n, r) => n + BANKS[r].files.length, 0);
      expect(stopped || rows.length === total).toBe(true);
    },
    testLimit(30 * 60_000),
  );
});
