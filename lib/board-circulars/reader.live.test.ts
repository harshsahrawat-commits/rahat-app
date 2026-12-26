import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CIRCULAR_EFFORT, DEFAULT_MODEL, MODEL_PRICES } from "@/lib/ai-models";
import { jevAsker, type Asker, type AskResult } from "@/lib/jev/system-one";
import { testLimit } from "@/lib/test-time";
import { CIRCULAR_BANK, type BankCircular } from "./bank";
import type { Judged } from "./judgments";
import { judgeCircular, readCircularPdf, type Lines } from "./reader";
import { firecrawlFile } from "./firecrawl";

/**
 * Rahat reading the bank of past CBSE circulars for real (./bank.ts;
 * docs/board-circulars.md, "The reader"): each of the thirty PDFs is fetched
 * from CBSE through Firecrawl, as the clock does (one credit each), read by Claude into its two lines, an account and the sentence
 * that gives its last date, judged by JEV, and decided in code, exactly as
 * the clock does; the decision is then compared with the bank's marks.
 *
 * It writes report.json (everything sent and answered for each circular: the
 * lines, the account, the quote, every JEV answer with its probabilities, the
 * decision, the marks, the tokens and the cost) and report.md (the tallies and
 * every miss, for the owner) to one folder, again after each circular, so a
 * run cut short keeps what was paid for (the owner asked for the full report
 * after every paid check, 1 November 2026).
 *
 * SKIPPED BY DEFAULT: it makes paid calls with real keys (Anthropic's,
 * TypeSafe's and Firecrawl's). Run it by hand with the three keys in .env.local:
 *
 *   npm run circulars:read
 *
 * CIRCULARS_OUT names the folder (default: the system's temporary folder);
 * CIRCULARS_BUDGET (US dollars, default 3) stops the run before a reading
 * that could pass it. It asserts only that every circular was read or stopped
 * by the budget; the rest is for the owner to judge.
 */

for (const name of ["ANTHROPIC_API_KEY", "TYPESAFE_API_KEY", "FIRECRAWL_API_KEY"]) {
  if (process.env[name]) continue;
  try {
    const match = readFileSync(".env.local", "utf8").match(new RegExp(`^${name}=(.+)$`, "m"));
    if (match) process.env[name] = match[1]!.trim().replace(/^["']|["']$/g, "");
  } catch {
    // No .env.local: nothing to load.
  }
}

const SKIP = process.env.SKIP_CIRCULAR_READING !== "0" || !process.env.ANTHROPIC_API_KEY;
const OUT = process.env.CIRCULARS_OUT || join(tmpdir(), "rahat-circulars");
const BUDGET = Number(process.env.CIRCULARS_BUDGET || "3");
// TypeSafe's published price for Jev 1.14: US$0.042 per million input tokens; output is free.
const JEV_DOLLARS_PER_INPUT_TOKEN = 0.042 / 1_000_000;
/** The most one reading is allowed to cost before it is sent: a long circular, and the whole max_tokens. */
// 29 November 2026: a 16.6 MB PDF took 87,417 input tokens.
const WORST_READING_USD = (120_000 * MODEL_PRICES[DEFAULT_MODEL]!.in + 4_000 * MODEL_PRICES[DEFAULT_MODEL]!.out) / 1_000_000;

type Row = {
  n: number;
  title: string;
  url: string;
  bytes: number | null;
  failed: string | null;
  lines: Omit<Lines, "usage"> | null;
  jev: AskResult | null;
  decided: Omit<Judged, "answers"> | null;
  marked: Pick<BankCircular, "action" | "actBy" | "stages" | "everyClass" | "aboutAssessment" | "close" | "note">;
  agrees: Record<"action" | "actBy" | "stages" | "everyClass" | "aboutAssessment", boolean> | null;
  /** Claude's tokens for the reading, and JEV's input tokens: what the cost is worked out from. */
  tokens: { claudeIn: number; claudeOut: number; jevIn: number };
  usd: number;
};

const sum = (rows: Row[], key: keyof Row["tokens"]) => rows.reduce((n, r) => n + r.tokens[key], 0);

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

function report(rows: Row[], spent: number, stopped: boolean, credits: number): string {
  const read = rows.filter((r) => r.agrees);
  const parts = ["action", "actBy", "stages", "everyClass", "aboutAssessment"] as const;
  const tally = (rs: Row[]) => parts.map((p) => `${p} ${rs.filter((r) => r.agrees![p]).length}/${rs.length}`).join(", ");
  const out = [
    `# The bank of past circulars, read by ${DEFAULT_MODEL} (effort ${CIRCULAR_EFFORT}) and judged by ${read.find((r) => r.jev)?.jev?.model ?? "no JEV"}`,
    "",
    `Read ${read.length} of ${rows.length}${stopped ? ", stopped by the budget" : ""}; failed ${rows.filter((r) => r.failed).length}. Spent US$${spent.toFixed(3)}.`,
    "",
    `Tokens: Claude ${sum(rows, "claudeIn")} in, ${sum(rows, "claudeOut")} out; JEV ${sum(rows, "jevIn")} in. Firecrawl: ${credits} credits.`,
    "",
    `- All: ${tally(read)}`,
    `- Clear calls: ${tally(read.filter((r) => !r.marked.close))}`,
    `- Close calls: ${tally(read.filter((r) => r.marked.close))}`,
    "",
    "## Every circular where Rahat and the marks differ",
    "",
  ];
  for (const r of rows) {
    if (r.failed) {
      out.push(`- **${r.n}. ${r.title}**: not read (${r.failed})`);
      continue;
    }
    if (!r.agrees || parts.every((p) => r.agrees![p])) continue;
    const d = r.decided!;
    out.push(
      `- **${r.n}. ${r.title}**${r.marked.close ? " (close call)" : ""}`,
      `  - Rahat: ${d.action}${d.actBy ? ` by ${d.actBy}` : ""}; stages ${d.stages.join(", ") || "none"}; every Class ${d.everyClass}; assessment ${d.aboutAssessment}`,
      `  - Marked: ${r.marked.action}${r.marked.actBy ? ` by ${r.marked.actBy}` : ""}; stages ${r.marked.stages.join(", ") || "none"}; every Class ${r.marked.everyClass}; assessment ${r.marked.aboutAssessment}. ${r.marked.note}`,
      `  - Lines: ${r.lines!.summary.replace(/\n/g, " / ")}`,
      `  - Quote: ${r.lines!.lastDateQuote ?? "none"}`,
      `  - JEV: ${Object.entries(r.jev?.answers ?? {})
        .map(([k, a]) => (a.type === "noul" ? `${k} ${a.noul.toFixed(2)}` : a.type === "choice" ? `${k} ${a.choice} (${JSON.stringify(a.probabilities)})` : k))
        .join("; ")}`,
    );
  }
  return out.join("\n") + "\n";
}

describe.skipIf(SKIP)("the bank of past circulars, read for real", () => {
  it(
    "reads, judges and decides every circular, and writes the report",
    async () => {
      mkdirSync(OUT, { recursive: true });
      const jev = jevAsker(process.env, fetch, undefined, 30_000);
      const fetchFile = firecrawlFile();
      let credits = 0;
      let last: AskResult | null = null;
      const asker: Asker | null = jev && { ask: async (state, questions) => (last = await jev.ask(state, questions)) };
      const rows: Row[] = [];
      let spent = 0;
      let stopped = false;
      for (const c of CIRCULAR_BANK) {
        if (spent + WORST_READING_USD > BUDGET) {
          stopped = true;
          break;
        }
        const marked = { action: c.action, actBy: c.actBy, stages: c.stages, everyClass: c.everyClass, aboutAssessment: c.aboutAssessment, close: c.close, note: c.note };
        const row: Row = { n: c.n, title: c.title, url: c.url, bytes: null, failed: null, lines: null, jev: null, decided: null, marked, agrees: null, tokens: { claudeIn: 0, claudeOut: 0, jevIn: 0 }, usd: 0 };
        rows.push(row);
        const file = await fetchFile(c.url);
        // Firecrawl bills a credit for every document it returns, a refusal included.
        if (file.kind === "file" || / answered \d+\./.test(file.reason)) credits += 1;
        if (file.kind !== "file") {
          row.failed = file.reason;
        } else {
          row.bytes = file.bytes.length;
          const circular = { title: c.title, publishedOn: c.publishedOn };
          const lines = await readCircularPdf(file.bytes, circular);
          if (!lines || "trouble" in lines) {
            row.failed = "Claude gave no reading (see the log above).";
          } else {
            const price = MODEL_PRICES[DEFAULT_MODEL]!;
            row.tokens.claudeIn = lines.usage?.inputTokens ?? 0;
            row.tokens.claudeOut = lines.usage?.outputTokens ?? 0;
            row.usd += (row.tokens.claudeIn * price.in + row.tokens.claudeOut * price.out) / 1_000_000;
            last = null;
            const judged = await judgeCircular(asker, circular, lines);
            const decided = { action: judged.action, actBy: judged.actBy, stages: judged.stages, everyClass: judged.everyClass, aboutAssessment: judged.aboutAssessment };
            row.lines = { summary: lines.summary, account: lines.account, lastDateQuote: lines.lastDateQuote };
            row.jev = last;
            row.tokens.jevIn = (last as AskResult | null)?.usage?.inputTokens ?? 0;
            row.usd += row.tokens.jevIn * JEV_DOLLARS_PER_INPUT_TOKEN;
            row.decided = decided;
            row.agrees = {
              action: decided.action === c.action,
              actBy: decided.actBy === c.actBy,
              stages: decided.everyClass === c.everyClass && sameSet(decided.stages, c.stages),
              everyClass: decided.everyClass === c.everyClass,
              aboutAssessment: decided.aboutAssessment === c.aboutAssessment,
            };
          }
        }
        spent += row.usd;
        writeFileSync(join(OUT, "report.json"), JSON.stringify({ model: DEFAULT_MODEL, effort: CIRCULAR_EFFORT, spent, firecrawlCredits: credits, rows }, null, 2));
        writeFileSync(join(OUT, "report.md"), report(rows, spent, stopped, credits));
      }
      writeFileSync(join(OUT, "report.md"), report(rows, spent, stopped, credits));
      console.log(`[circulars:read] US$${spent.toFixed(3)} spent and ${credits} Firecrawl credits; report in ${OUT}`);
      expect(rows.length + (stopped ? 1 : 0)).toBeGreaterThan(0);
      if (!stopped) expect(rows).toHaveLength(CIRCULAR_BANK.length);
    },
    testLimit(30 * 60_000),
  );
});
