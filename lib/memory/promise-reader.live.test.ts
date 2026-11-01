import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JEV_MODEL } from "@/lib/ai-models";
import { jevAsker, type Asked, type AskResult, type Reply } from "@/lib/jev/system-one";
import { BANK_TODAY, HELD_OUT_BANK, PROMISE_BANK, TODO_BANK, type BankNote } from "./promise-bank";
import { daysInSentences, decide, findDayPhrases, promiseQuestions, promiseState, sentencesOf, type PromiseRead } from "./promise-reader";

/**
 * The measurement the owner asked for before Rahat picks up promises (answer
 * 3 (a), 1 November 2026): the labelled notes (./promise-bank.ts) through
 * JEV, two ways, with a report for the owner to judge.
 *   - "note": the note alone, as the reader sends it today;
 *   - "writer": the note with the writer's post and duties beside it, the
 *     owner's idea, kept only if it does better.
 * Every bank runs: the first forty-two, which the reader was changed on after
 * the first run; the twenty held out, written after it; and the twenty to-dos
 * and look-alikes, written after the to-do question was added and before the
 * run that checks it (./promise-bank.ts). (The first run
 * also reversed the order of the options of the date Choices, a known weak
 * spot of JEV; the date is now read in code and every question is a Noul,
 * which has no options to order.)
 * It reports how many notes each way got right in each bank, every miss with
 * JEV's answers, and the tokens spent. Every request and answer is written to
 * one JSON file, so any case can be sent again exactly.
 *
 * SKIPPED BY DEFAULT: it calls TypeSafe with a real key. Run it by hand, with
 * TYPESAFE_API_KEY in .env.local:
 *
 *   npm run test:jev:promises
 *
 * PROMISE_JEV_OUT names the JSON file (default: the system's temporary
 * folder). It asserts only that every request was answered; the numbers are
 * for the owner.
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
// TypeSafe's published price for Jev 1.14: US$0.042 per million input tokens; output is free.
const DOLLARS_PER_INPUT_TOKEN = 0.042 / 1_000_000;

type Variant = "note" | "writer";
const VARIANTS: Variant[] = ["note", "writer"];
const BANKS: { name: string; notes: BankNote[] }[] = [
  { name: "first 42", notes: PROMISE_BANK },
  { name: "held out", notes: HELD_OUT_BANK },
  { name: "to-dos", notes: TODO_BANK },
];

type Run = {
  bank: string;
  id: string;
  variant: Variant;
  request: { state: Record<string, unknown>; model: string; questions: Record<string, Asked> } | null;
  requestId: string | null;
  /** The model that answered, as TypeSafe named it. */
  model: string | null;
  answers: Record<string, Reply> | null;
  result: PromiseRead;
  inputTokens: number;
};

function right(b: BankNote, r: PromiseRead): boolean {
  if (b.expected === null) return r.kind === "none";
  return r.kind === "promise" && r.body === b.expected.body && r.dueOn === b.expected.dueOn;
}

function said(r: PromiseRead): string {
  return r.kind === "promise" ? `promise "${r.body}" due ${r.dueOn}` : `nothing (${r.why})`;
}

/** JEV's answers in a line: each sentence's two Nouls, then each named day's "still to happen" Noul. */
function answerLine(answers: Record<string, Reply> | null): string {
  if (!answers) return "not asked";
  return Object.entries(answers)
    .map(([id, a]) => (a.type === "noul" ? `${id} ${a.noul.toFixed(2)}` : `${id} ${a.choice} ${(a.probabilities[a.choice] ?? 0).toFixed(2)}`))
    .join(", ");
}

function report(runs: Run[]): string {
  const lines: string[] = [];
  for (const bank of BANKS) {
    const byId = new Map(bank.notes.map((b) => [b.id, b]));
    for (const variant of VARIANTS) {
      const mine = runs.filter((r) => r.bank === bank.name && r.variant === variant);
      const ok = mine.filter((r) => right(byId.get(r.id)!, r.result));
      const wrongPromise = mine.filter((r) => byId.get(r.id)!.expected === null && r.result.kind === "promise");
      const missed = mine.filter((r) => byId.get(r.id)!.expected !== null && r.result.kind === "none");
      const wrongDetail = mine.filter((r) => byId.get(r.id)!.expected !== null && r.result.kind === "promise" && !right(byId.get(r.id)!, r.result));
      lines.push(
        `${bank.name}, ${variant}: ${ok.length}/${mine.length} right; ${wrongPromise.length} promise(s) added that are not one; ` +
          `${missed.length} promise(s) missed; ${wrongDetail.length} with the wrong words or day`,
      );
      for (const r of mine.filter((x) => !right(byId.get(x.id)!, x.result))) {
        const b = byId.get(r.id)!;
        lines.push(`  ${r.id} "${b.note}"`);
        lines.push(`    label: ${b.expected ? `promise "${b.expected.body}" due ${b.expected.dueOn}` : "nothing"}${b.why ? ` (${b.why})` : ""}`);
        lines.push(`    got:   ${said(r.result)}`);
        lines.push(`    JEV:   ${answerLine(r.answers)}`);
      }
    }
  }
  const tokens = runs.reduce((n, r) => n + r.inputTokens, 0);
  lines.push(`Spent: ${runs.filter((r) => r.request).length} requests, ${tokens} input tokens, about US$${(tokens * DOLLARS_PER_INPUT_TOKEN).toFixed(4)}`);
  return lines.join("\n");
}

describe.skipIf(SKIP)("JEV on the labelled notes for promises (live, costs a little)", () => {
  it("reads every note two ways and reports what it got right", async () => {
    const asker = jevAsker(process.env, fetch, undefined, 20_000)!;
    const runs: Run[] = [];
    for (const bank of BANKS) {
      for (const b of bank.notes) {
        const sentences = sentencesOf(b.note);
        const days = daysInSentences(sentences, findDayPhrases(b.note));
        for (const variant of VARIANTS) {
          if (days.length === 0) {
            runs.push({ bank: bank.name, id: b.id, variant, request: null, requestId: null, model: null, answers: null, result: { kind: "none", why: "no_date_word" }, inputTokens: 0 });
            continue;
          }
          const withWriter = variant === "writer";
          const state = promiseState(b.note, withWriter ? b.writer : null);
          const questions = promiseQuestions(sentences, days, withWriter);
          const answer: AskResult = await asker.ask(state, questions);
          runs.push({
            bank: bank.name,
            id: b.id,
            variant,
            request: { state, model: JEV_MODEL, questions },
            requestId: answer.requestId,
            model: answer.model,
            answers: answer.answers,
            result: decide(b.note, sentences, days, answer.answers, BANK_TODAY),
            inputTokens: answer.usage?.inputTokens ?? 0,
          });
        }
      }
    }
    const models = [...new Set(runs.flatMap((r) => (r.model ? [r.model] : [])))];
    const out = process.env.PROMISE_JEV_OUT || join(tmpdir(), `rahat-promise-jev-${Date.now()}.json`);
    writeFileSync(out, JSON.stringify({ today: BANK_TODAY, model: JEV_MODEL, runs }, null, 2));
    console.log(["", `Asked for ${JEV_MODEL}, answered by ${models.join(", ")}; every request and answer is in ${out}`, report(runs), ""].join("\n\n"));
    expect(models.length).toBeGreaterThan(0);
    expect(runs).toHaveLength((PROMISE_BANK.length + HELD_OUT_BANK.length + TODO_BANK.length) * VARIANTS.length);
  }, 600_000);
});
