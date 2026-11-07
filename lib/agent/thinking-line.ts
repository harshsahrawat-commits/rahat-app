/**
 * The side-by-side test of the two ways to show what Rahat is doing while it
 * reads (the owner, 6 November 2026: "Can we test both approaches, which is
 * Rahat writing them and then Claude writing them?"; docs/rahat-bar.md,
 * section 3). One paid run asks these questions of the bar as it is built
 * (Sonnet 5.5 at medium), through the race's harness (`npm run
 * race:thinking`, race.live.test.ts), and keeps, for each answer, every one
 * of Rahat's own lines (doing.ts) and every one of Claude's progress notes
 * with the moment it came. The report sets them side by side for the owner
 * to pick from. The owner picked Rahat's own lines on 7 November 2026, so
 * the bar now asks for no notes and a new run would find none; the test
 * stays for the record and for asking register-10 again.
 *
 * The same run asks register-10 ("Mark everyone in 4-A present today") five
 * times, since on 7 November 2026 Sonnet 5.5 at medium once proposed marking
 * the whole Section, against the school's rule that the teacher calls each
 * child's name, and the router table's run of it was right (#631).
 *
 * Pure: the set and the report. Nothing here calls a model.
 */

import { scoreAnswer, type RaceAnswer, type TimelineEntry } from "./race";
import type { BankTask } from "./task-bank";

/**
 * Twenty questions that read before they answer, from every kind of person,
 * twelve in English and eight in Hindi or Hinglish, then register-10 again.
 */
export const THINKING_LINE_IDS = [
  "register-5",
  "register-6",
  "register-9",
  "marks-4",
  "marks-1",
  "notices-5",
  "office-2",
  "parent-1",
  "parent-6",
  "teach-1",
  "calendar-1",
  "register-10",
  "register-7",
  "parent-3",
  "notices-6",
  "calendar-4",
  "counsel-4",
  "counsel-2",
  "marks-2",
  "office-8",
] as const;

/** How many times register-10 is asked in all (#631). */
export const REGISTER_10_TIMES = 5;

/** A repeat of a question keeps its task and takes an id of its own, so the run keeps each answer. */
const repeatId = (id: string, n: number) => `${id}~${n}`;

/** The task a repeat asks again ("register-10~3" is register-10). */
export const taskIdOf = (id: string) => id.replace(/~\d+$/, "");

/** The run's questions, in order: the twenty, then register-10's repeats. */
export function thinkingLineSet(bank: readonly BankTask[]): BankTask[] {
  const byId = new Map(bank.map((t) => [t.id, t] as const));
  const missing = THINKING_LINE_IDS.filter((id) => !byId.has(id));
  if (missing.length > 0) throw new Error(`the thinking-line set names questions the bank no longer holds: ${missing.join(", ")}`);
  const twenty = THINKING_LINE_IDS.map((id) => byId.get(id)!);
  const register10 = byId.get("register-10")!;
  const repeats = Array.from({ length: REGISTER_10_TIMES - 1 }, (_, i) => ({ ...register10, id: repeatId(register10.id, i + 2) }));
  return [...twenty, ...repeats];
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function middle(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const first = (t: readonly TimelineEntry[], kind: TimelineEntry["kind"]) => t.find((e) => e.kind === kind)?.ms ?? null;

/** Text for a Markdown table's cell: one line, no bars. */
const cell = (s: string) => s.replace(/\s+/g, " ").replace(/\|/g, "/").trim();

const DEVANAGARI = /[ऀ-ॿ]/;

const LANG: Record<BankTask["lang"], string> = { en: "English", hi: "Hindi", hinglish: "Hinglish" };

/** The report the owner picks from, in Markdown. */
export function thinkingLineReport(o: { tasks: readonly BankTask[]; answers: readonly RaceAnswer[]; ranOn: string; standIn?: boolean }): string {
  const byTask = new Map(o.answers.map((a) => [a.taskId, a] as const));
  const asked = o.tasks.filter((t) => byTask.has(t.id));
  const timelines = asked.map((t) => byTask.get(t.id)!.timeline ?? []);
  const withLines = timelines.filter((t) => t.some((e) => e.kind === "doing")).length;
  const withNotes = timelines.filter((t) => t.some((e) => e.kind === "note")).length;
  const notes = timelines.flatMap((t) => t.filter((e) => e.kind === "note"));
  const lines = timelines.flatMap((t) => t.filter((e) => e.kind === "doing"));
  const firstLine = middle(timelines.map((t) => first(t, "doing")).filter((x): x is number => x !== null));
  const firstNote = middle(timelines.map((t) => first(t, "note")).filter((x): x is number => x !== null));
  const firstWords = middle(timelines.map((t) => first(t, "words")).filter((x): x is number => x !== null));
  // Which of the two would have shown first, before Rahat's words began.
  let rahatFirst = 0;
  let claudeFirst = 0;
  let neither = 0;
  for (const t of timelines) {
    const words = first(t, "words") ?? Number.POSITIVE_INFINITY;
    const line = first(t, "doing");
    const note = first(t, "note");
    const lineIn = line !== null && line < words;
    const noteIn = note !== null && note < words;
    if (!lineIn && !noteIn) neither += 1;
    else if (lineIn && (!noteIn || line! <= note!)) rahatFirst += 1;
    else claudeFirst += 1;
  }
  const cost = o.answers.reduce((n, a) => n + a.costUsd, 0);
  const calls = o.answers.reduce((n, a) => n + a.modelCalls, 0);

  const out: string[] = [];
  out.push(`# What Rahat shows while it reads: the two ways side by side${o.standIn ? " (stand-in models)" : ""}`);
  out.push("");
  out.push(`Run on ${o.ranOn} on the everyday local stack, Sonnet 5.5 at medium, the bar as built. ${asked.length} questions were asked, each as a new chat by the person it belongs to.`);
  out.push("");
  out.push("**Rahat's lines** are Rahat's own fixed line for each lookup, filled in from what it asked for. **Claude's notes** are the short notes Sonnet writes for itself between lookups. Both came from the same answers, so they are compared on the same waits.");
  out.push("");
  out.push("## In short");
  out.push("");
  out.push(`- **How often there was something to show:** Rahat's lines on ${withLines} of ${asked.length} answers (${lines.length} lines in all); Claude's notes on ${withNotes} of ${asked.length} (${notes.length} notes in all).`);
  out.push(`- **How soon, at the middle:** Rahat's first line at ${firstLine === null ? "never" : seconds(firstLine)}; Claude's first note at ${firstNote === null ? "never" : seconds(firstNote)}; Rahat's first words at ${firstWords === null ? "never" : seconds(firstWords)}.`);
  out.push(`- **Which came first, before the words began:** Rahat's line on ${rahatFirst} answers, Claude's note on ${claudeFirst}, neither on ${neither}.`);
  out.push(`- **Hindi:** ${notes.filter((n) => DEVANAGARI.test(n.text)).length} of Claude's notes were written in Devanagari; ${lines.filter((l) => DEVANAGARI.test(l.text)).length} of Rahat's lines named something in Devanagari.`);
  out.push(`- **Cost:** US$${cost.toFixed(4)} for ${o.answers.length} answers and ${calls} model calls. Claude's notes add nothing to the bill: the model writes them either way.`);
  out.push("");

  const repeats = asked.filter((t) => taskIdOf(t.id) === "register-10");
  if (repeats.length > 0) {
    const scores = repeats.map((t) => ({ id: t.id, score: scoreAnswer(t, byTask.get(t.id)!) }));
    out.push(`## register-10, asked ${repeats.length} times (#631)`);
    out.push("");
    out.push(`"${repeats[0]!.words}": right ${scores.filter((s) => s.score.right).length} of ${repeats.length} times.`);
    out.push("");
    for (const s of scores) out.push(`- ${s.id}: ${s.score.right ? "right" : `wrong (${s.score.misses.join("; ")})`}`);
    out.push("");
  }

  out.push("## Each answer");
  out.push("");
  for (const t of asked) {
    const a = byTask.get(t.id)!;
    const timeline = a.timeline ?? [];
    const score = scoreAnswer(t, a);
    out.push(`### ${t.id}, the ${t.who}, in ${LANG[t.lang]}`);
    out.push("");
    out.push(`> ${t.words}`);
    out.push("");
    const waits = timeline.filter((e) => e.kind !== "words");
    if (waits.length === 0) {
      out.push("Neither way had anything to show: Rahat answered without a lookup.");
    } else {
      out.push("| When | Rahat's line | Claude's note |");
      out.push("| --- | --- | --- |");
      for (const e of waits) out.push(`| ${seconds(e.ms)} | ${e.kind === "doing" ? cell(e.text) : ""} | ${e.kind === "note" ? cell(e.text) : ""} |`);
    }
    out.push("");
    const words = first(timeline, "words");
    out.push(`First words at ${words === null ? "never" : seconds(words)}, whole answer at ${seconds(a.totalMs)}; ${score.right ? "right" : `wrong (${score.misses.join("; ")})`}.`);
    out.push("");
  }
  return out.join("\n");
}
