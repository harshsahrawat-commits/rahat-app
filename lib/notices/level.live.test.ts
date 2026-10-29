import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { jevJudge } from "@/lib/jev/system-one";
import { JEV_MIN_CONFIDENCE, LEVEL_QUESTION, levelFromSender, levelState, NOTICE_LEVELS, type NoticeLevel } from "./level";
import { LEVEL_BANK, type BankNotice } from "./level-bank";

/**
 * The measurement decision 6a asks for before JEV decides any notice's level:
 * the labelled bank (./level-bank.ts), thirty notices in English and thirty
 * in Hindi, through JEV, with a report of how often it agrees with the label,
 * how often it falls back to information below the confidence floor, and how
 * the sender's own choices alone would have done on the same notices (the
 * baseline JEV must beat, docs/rahat-product-architecture.md, "Where JEV
 * fits"). It also shows agreement at other floors, to set JEV_MIN_CONFIDENCE.
 *
 * SKIPPED BY DEFAULT: it calls TypeSafe with a real key. Run it by hand, with
 * TYPESAFE_API_KEY in .env.local:
 *
 *   npm run test:jev
 *
 * It asserts only that every answer is one of the three levels; the numbers
 * are for the owner to judge, and the model version it prints is the one
 * lib/ai-models.ts pins before JEV is switched on.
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
const FLOORS = [0.4, 0.5, 0.6, 0.7, 0.8];

type Row = { bank: BankNotice; choice: NoticeLevel; confidence: number; model: string };

const pct = (n: number, of: number) => (of === 0 ? "-" : `${Math.round((100 * n) / of)}%`);

/** The level the decision would give at this floor: below it, information (a reply asked for still waits). */
function atFloor(r: Row, floor: number): NoticeLevel {
  const level = r.confidence < floor ? "information" : r.choice;
  return r.bank.notice.asksReply && level === "information" ? "waiting" : level;
}

function report(rows: Row[], lang: BankNotice["lang"]): string {
  const mine = rows.filter((r) => r.bank.lang === lang);
  const lines = [`${lang === "en" ? "English" : "Hindi"}: ${mine.length} notices`];
  const fellBack = mine.filter((r) => r.confidence < JEV_MIN_CONFIDENCE).length;
  const agreed = mine.filter((r) => atFloor(r, JEV_MIN_CONFIDENCE) === r.bank.expected).length;
  const raw = mine.filter((r) => r.choice === r.bank.expected).length;
  const baseline = mine.filter((r) => levelFromSender(r.bank.notice) === r.bank.expected).length;
  lines.push(`  JEV at the floor (${JEV_MIN_CONFIDENCE}): ${agreed}/${mine.length} agree (${pct(agreed, mine.length)}), ${fellBack} fell back (${pct(fellBack, mine.length)})`);
  lines.push(`  JEV's own choice, no floor: ${raw}/${mine.length} agree (${pct(raw, mine.length)})`);
  lines.push(`  The sender's choices alone: ${baseline}/${mine.length} agree (${pct(baseline, mine.length)})`);
  lines.push(`  At other floors: ${FLOORS.map((f) => `${f}: ${pct(mine.filter((r) => atFloor(r, f) === r.bank.expected).length, mine.length)}`).join(", ")}`);
  lines.push("  Label -> JEV at the floor:");
  for (const expected of NOTICE_LEVELS) {
    const counts = NOTICE_LEVELS.map((got) => `${got} ${mine.filter((r) => r.bank.expected === expected && atFloor(r, JEV_MIN_CONFIDENCE) === got).length}`);
    lines.push(`    ${expected}: ${counts.join(", ")}`);
  }
  const misses = mine.filter((r) => atFloor(r, JEV_MIN_CONFIDENCE) !== r.bank.expected);
  if (misses.length > 0) {
    lines.push("  Disagreements:");
    for (const r of misses) {
      lines.push(`    ${r.bank.id} "${r.bank.notice.title}": label ${r.bank.expected}, JEV ${r.choice} at ${r.confidence.toFixed(2)}`);
    }
  }
  return lines.join("\n");
}

describe.skipIf(SKIP)("JEV on the labelled notices (live, costs a little)", () => {
  it("scores every notice in the bank and reports agreement and fall-backs by language", async () => {
    const judge = jevJudge()!;
    const rows: Row[] = [];
    for (const bank of LEVEL_BANK) {
      const answer = await judge.choose(levelState(bank.notice), LEVEL_QUESTION);
      expect(NOTICE_LEVELS).toContain(answer.choice);
      rows.push({ bank, choice: answer.choice, confidence: answer.confidence, model: answer.model });
    }
    const models = [...new Set(rows.map((r) => r.model))];
    console.log(["", `Answered by: ${models.join(", ")}`, report(rows, "en"), report(rows, "hi"), ""].join("\n\n"));
    expect(models.length).toBeGreaterThan(0);
  }, 120_000);
});
