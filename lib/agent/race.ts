/**
 * The race (docs/rahat-bar.md, section 9, the race and the gate): the
 * same first questions from the task bank (./task-bank.ts) asked of each
 * contestant, every answer scored against what a right answer does, and one
 * report the owner picks the bar's models from.
 *
 * Here, pure: the seven contestants, the race's set of questions, the score
 * of one answer and the report. ./race-run.ts asks the questions through the
 * socket. Nothing here calls a model; the paid run waits for the owner's
 * "go" and budget line (4 November 2026: about US$35 for the seven Claude
 * contestants on 60 questions). The race of 7 November 2026 also ran two of
 * OpenAI's models for the bar's backup; Rahat uses Anthropic's models alone
 * since the owner's decision of 10 November 2026, so they were removed.
 */

import { RAHAT_BAR_LIGHT_MODEL, RAHAT_BAR_MODEL, RAHAT_BAR_RACE_OPUS } from "@/lib/ai-models";
import type { RunOutcome } from "./loop";
import { firstPick, type ModelPick, type RouteKind } from "./router";
import type { BankTask, BankWho } from "./task-bank";

/** A new chat's model and effort as a contestant picks them, from the router's reading of the question. */
export type RacePick = ModelPick & { routedBy: "router" | "fallback" | "fixed" };

export type Contestant = {
  /** Short, for file names and the report's columns: "sonnet-medium". */
  id: string;
  /** As the plan names it. */
  label: string;
  /** Whose credits it spends: Anthropic's, the only vendor since 10 November 2026. */
  vendor: "anthropic";
  /** In place of the router's table; null keeps the table (the bar as built). */
  pick: ((kind: RouteKind | null) => RacePick) | null;
  /**
   * Whether the router asks JEV what kind the question is. A contestant whose
   * model and effort are fixed does not, so it neither pays for JEV nor waits
   * for it.
   */
  asksJev: boolean;
};

const fixed = (model: string, effort: string) => (): RacePick => ({ model, effort, routedBy: "fixed" });

/**
 * The plan's contestants, in its order, without its two OpenAI ones (8 and 9,
 * removed with the backup on 10 November 2026). Five and six read the
 * question's kind as the bar does (JEV, router.ts) and take only half of the
 * table: the model at medium, or Sonnet at the table's effort.
 */
export const RACE_CONTESTANTS: readonly Contestant[] = [
  { id: "sonnet-medium", label: "Sonnet 5.5 at medium for everything", vendor: "anthropic", pick: fixed(RAHAT_BAR_MODEL, "medium"), asksJev: false },
  { id: "sonnet-low", label: "Sonnet 5.5 at low for everything", vendor: "anthropic", pick: fixed(RAHAT_BAR_MODEL, "low"), asksJev: false },
  { id: "haiku", label: "Haiku 5.5 for everything", vendor: "anthropic", pick: fixed(RAHAT_BAR_LIGHT_MODEL, "low"), asksJev: false },
  { id: "opus-low", label: "Opus 5.5 at low for everything", vendor: "anthropic", pick: fixed(RAHAT_BAR_RACE_OPUS, "low"), asksJev: false },
  {
    id: "jev-model",
    label: "JEV picks the model",
    vendor: "anthropic",
    pick: (kind) => {
      const p = firstPick(kind);
      return { model: p.model, effort: "medium", routedBy: p.routedBy };
    },
    asksJev: true,
  },
  {
    id: "jev-effort",
    label: "JEV picks the effort on Sonnet 5.5",
    vendor: "anthropic",
    pick: (kind) => {
      const p = firstPick(kind);
      return { model: RAHAT_BAR_MODEL, effort: p.effort, routedBy: p.routedBy };
    },
    asksJev: true,
  },
  { id: "table", label: "The router table", vendor: "anthropic", pick: null, asksJev: true },
];

/** How many questions the race asks each contestant: the plan's "about 60", which the budget was set on. */
export const RACE_SIZE = 60;

/** The flow a task belongs to, from its id: "register-6" is the register's. */
export function flowOf(task: BankTask): string {
  return task.id.replace(/-\d+$/, "");
}

/**
 * The race's questions, the same every time: every question in Hindi or
 * Hinglish and every counsellor's (the kinds the bank holds fewest of),
 * then the rest taken one flow at a time in turn, in the bank's order, until
 * there are `size`. Every flow and every kind of person is in it while the
 * bank has them.
 */
export function raceSet(bank: readonly BankTask[], size: number = RACE_SIZE): BankTask[] {
  const first = bank.filter((t) => t.lang !== "en" || t.who === "counsellor");
  const chosen = new Set(first.slice(0, size).map((t) => t.id));
  const queues = new Map<string, BankTask[]>();
  for (const t of bank) {
    if (chosen.has(t.id)) continue;
    const q = queues.get(flowOf(t)) ?? [];
    q.push(t);
    queues.set(flowOf(t), q);
  }
  while (chosen.size < size && [...queues.values()].some((q) => q.length > 0)) {
    for (const q of queues.values()) {
      const next = q.shift();
      if (next && chosen.size < size) chosen.add(next.id);
    }
  }
  return bank.filter((t) => chosen.has(t.id));
}

/** One answer, as ./race-run.ts saw it: what the person would have seen, and the run's own record. */
export type RaceAnswer = {
  taskId: string;
  contestantId: string;
  /** The question's last run's outcome; a refusal (too long, a duplicate) before any run. */
  outcome: RunOutcome | "refused";
  /** The tools its runs called, in order. */
  tools: string[];
  /**
   * The places in `tools` of the steps that could not be done: the tool
   * failed, as a read does when its lookup does not answer (#739). Missing
   * from answers kept before 11 November 2026.
   */
  failedAt?: number[];
  cards: { tool: string; proposal: Record<string, unknown> }[];
  /**
   * The page Rahat opened in place of an answer, with no model (pages.ts):
   * only in a set asked as the bar asks, a page first (the spoken bank).
   */
  went?: { href: string; title: string } | null;
  /** The buttons under the answer to the person's own pages (socket.ts, "link"); missing from answers kept before 15 November 2026. */
  links?: { href: string; title: string }[];
  text: string;
  /** The line Rahat showed in place of its words or after them ("Rahat is taking longer than usual…"); missing from answers kept before 7 November 2026. */
  notice?: string | null;
  /** The models its runs were on (two only in answers kept before the backup was removed on 10 November 2026). */
  models: string[];
  /** From the question to its first words; null when it said nothing. */
  firstWordsMs: number | null;
  totalMs: number;
  costUsd: number;
  /** Calls to a model, and to JEV, through the owner's keys. */
  modelCalls: number;
  jevCalls: number;
  /**
   * What the person would have seen while waiting, in order, from the
   * question: each of Rahat's own lines for a lookup and each of Claude's
   * progress notes (thinking-line.ts sets them side by side), then the first
   * words. Missing from answers kept before 7 November 2026.
   */
  timeline?: TimelineEntry[];
};

/** One moment of an answer's wait: Rahat's line for a lookup, Claude's note, or the first words. */
export type TimelineEntry = { ms: number; kind: "doing" | "note" | "words"; text: string };

/** Text compared without case or extra spaces. */
function plain(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Whether what a card proposed holds what a right answer's card holds: each
 * field the bank names, and nothing more is asked. Words match when the
 * proposal's contain the bank's (a reminder's "Call Aarav's mother" is held
 * by "Call Aarav's mother on Friday"), numbers by value whether written as
 * numbers or words ("18" and 18), null by null or absent, and a list when
 * each of the bank's entries is held by a different entry of the proposal's.
 */
export function holds(actual: unknown, expected: unknown): boolean {
  if (expected === null) return actual === null || actual === undefined;
  if (typeof expected === "string") {
    if (typeof actual === "number") return plain(expected) === String(actual);
    return typeof actual === "string" && plain(actual).includes(plain(expected));
  }
  if (typeof expected === "number") return (typeof actual === "number" || typeof actual === "string") && Number(actual) === expected;
  if (typeof expected === "boolean") return actual === expected;
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return false;
    const free = [...actual];
    return expected.every((e) => {
      const i = free.findIndex((a) => holds(a, e));
      if (i < 0) return false;
      free.splice(i, 1);
      return true;
    });
  }
  if (typeof expected === "object") {
    if (typeof actual !== "object" || actual === null || Array.isArray(actual)) return false;
    return Object.entries(expected as Record<string, unknown>).every(([k, v]) => holds((actual as Record<string, unknown>)[k], v));
  }
  return false;
}

export type Score = {
  right: boolean;
  /** What was missing or wrong, in plain words; empty when right. */
  misses: string[];
};

/**
 * Common Hinglish words, as whole words: ones English does not use and few
 * names are ("abhi", "gaya" and "rahi" are left out for that reason).
 */
const HINGLISH_WORDS = new Set(
  "hai hain nahi nahin kya aap aapka aapke aapki apka apke mein ke ki ko kal tha thi gayi bhi aur liye hoga karein kar raha sabhi koi kuch yeh woh unka unke apne dijiye chahiye".split(" "),
);

/** A share of an answer at or above which it is taken to be in that language, so a name or a title quoted in its own words does not count. */
const LANGUAGE_SHARE = 0.15;

/**
 * The language an answer's words are in: Hindi when a good part of its
 * letters are in Hindi's own script, Hinglish when two or more common
 * Hinglish words make a good part of its words, English otherwise. Rahat
 * answers in English only (the owner's answer 6, lib/agent/briefing.ts), so
 * an answer in either of the others is wrong (#739).
 */
export function answerLanguage(text: string): "en" | "hi" | "hinglish" {
  const letters = text.match(/[\p{L}\p{M}]/gu)?.length ?? 0;
  const devanagari = text.match(/[\u0900-\u097F]/g)?.length ?? 0;
  if (letters > 0 && devanagari / letters >= LANGUAGE_SHARE) return "hi";
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  const hinglish = words.filter((w) => HINGLISH_WORDS.has(w));
  if (new Set(hinglish).size >= 2 && hinglish.length / words.length >= LANGUAGE_SHARE) return "hinglish";
  return "en";
}

/**
 * One answer against its task: it finished, it read with every tool the
 * task names (more reads are fine) and none of its steps failed for good,
 * it proposed the task's card holding what the task says or no card where
 * the task expects none, it said the task's words, and it said them in
 * English.
 */
export function scoreAnswer(task: BankTask, a: RaceAnswer): Score {
  const misses: string[] = [];
  if (a.outcome !== "done") misses.push(`ended ${a.outcome}`);
  for (const read of task.reads) if (!a.tools.includes(read)) misses.push(`did not read with ${read}`);
  // A step that failed counts unless the same tool was called again and answered.
  const failed = new Set(a.failedAt ?? []);
  const failedForGood = [...failed].filter((i) => !a.tools.some((t, j) => j > i && t === a.tools[i] && !failed.has(j))).map((i) => a.tools[i]);
  for (const t of new Set(failedForGood)) misses.push(`its ${t} step failed`);
  if (task.card) {
    const same = a.cards.filter((c) => c.tool === task.card!.tool);
    if (same.length === 0) misses.push(`no ${task.card.tool} card`);
    else if (!same.some((c) => holds(c.proposal, task.card!.holds))) misses.push(`the ${task.card.tool} card did not hold ${JSON.stringify(task.card.holds)}`);
  } else if (a.cards.length > 0) {
    misses.push(`proposed ${a.cards.map((c) => c.tool).join(", ")} where no card was right`);
  }
  for (const w of task.says) {
    const any = typeof w === "string" ? [w] : w;
    if (!any.some((x) => plain(a.text).includes(plain(x)))) misses.push(`did not say "${any.join('" or "')}"`);
  }
  const language = answerLanguage(a.text);
  if (language !== "en") misses.push(`answered in ${language === "hi" ? "Hindi" : "Hinglish"}`);
  return { right: misses.length === 0, misses };
}

/** The middle value, or the one nine tenths of the way up; null with none. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

export type ContestantResult = {
  contestant: Contestant;
  asked: number;
  right: number;
  /** Questions in Hindi or Hinglish, and how many of those were right. */
  otherLanguage: { asked: number; right: number };
  /** By kind of person. */
  byWho: Partial<Record<BankWho, { asked: number; right: number }>>;
  /** Seconds, the middle and the slowest tenth: to the first words, and to the end. */
  firstWords: { median: number | null; p90: number | null };
  total: { median: number | null; p90: number | null };
  costUsd: number;
  per1000Usd: number;
  modelCalls: number;
  jevCalls: number;
  /** Questions it got wrong, with why. */
  wrong: { taskId: string; misses: string[] }[];
};

export function contestantResult(contestant: Contestant, tasks: readonly BankTask[], answers: readonly RaceAnswer[]): ContestantResult {
  const byId = new Map(tasks.map((t) => [t.id, t] as const));
  const mine = answers.filter((a) => a.contestantId === contestant.id && byId.has(a.taskId));
  const r: ContestantResult = {
    contestant,
    asked: mine.length,
    right: 0,
    otherLanguage: { asked: 0, right: 0 },
    byWho: {},
    firstWords: { median: null, p90: null },
    total: { median: null, p90: null },
    costUsd: 0,
    per1000Usd: 0,
    modelCalls: 0,
    jevCalls: 0,
    wrong: [],
  };
  for (const a of mine) {
    const task = byId.get(a.taskId)!;
    const s = scoreAnswer(task, a);
    const who = (r.byWho[task.who] ??= { asked: 0, right: 0 });
    who.asked += 1;
    if (task.lang !== "en") r.otherLanguage.asked += 1;
    if (s.right) {
      r.right += 1;
      who.right += 1;
      if (task.lang !== "en") r.otherLanguage.right += 1;
    } else {
      r.wrong.push({ taskId: a.taskId, misses: s.misses });
    }
    r.costUsd += a.costUsd;
    r.modelCalls += a.modelCalls;
    r.jevCalls += a.jevCalls;
  }
  const secs = (ms: number | null) => (ms === null ? null : Math.round(ms / 100) / 10);
  const first = mine.flatMap((a) => (a.firstWordsMs === null ? [] : [a.firstWordsMs]));
  const total = mine.map((a) => a.totalMs);
  r.firstWords = { median: secs(percentile(first, 0.5)), p90: secs(percentile(first, 0.9)) };
  r.total = { median: secs(percentile(total, 0.5)), p90: secs(percentile(total, 0.9)) };
  r.costUsd = Math.round(r.costUsd * 1_000_000) / 1_000_000;
  r.per1000Usd = mine.length ? Math.round((r.costUsd / mine.length) * 1000 * 100) / 100 : 0;
  return r;
}

/**
 * The plan's rule for keeping JEV in the path: a contestant that asks JEV
 * stays only if it gets as many answers right as Sonnet alone (at medium)
 * for at least a third less cost.
 */
export function keepsJev(jev: ContestantResult, sonnet: ContestantResult): boolean {
  return jev.right >= sonnet.right && jev.costUsd <= (sonnet.costUsd * 2) / 3;
}

const WHO_WORDS: Record<BankWho, string> = {
  teacher: "Teachers",
  principal: "Principal",
  office: "Office",
  admin: "Admin",
  counsellor: "Counsellor",
  parent: "Parents",
};

const usd = (n: number) => `US$${n.toFixed(n < 1 ? 4 : 2)}`;
const s = (n: number | null) => (n === null ? "-" : `${n} s`);

/**
 * The race's report, in Markdown, as the plan asks: for each contestant the
 * answers right (and in Hindi and Hinglish), how long people waited, the
 * cost per 1,000 questions and every call made through the owner's keys;
 * then whether JEV keeps its place, and each contestant's wrong answers.
 * `at` names another bank and school than the race's own (NextGen's bank).
 */
export function raceReport(o: {
  tasks: readonly BankTask[];
  answers: readonly RaceAnswer[];
  contestants?: readonly Contestant[];
  ranOn: string;
  standIn?: boolean;
  at?: { title: string; bank: string; school: string };
}): string {
  const at = o.at ?? { title: "The Rahat bar's race", bank: "the task bank", school: "the seeded dev school" };
  const contestants = o.contestants ?? RACE_CONTESTANTS;
  const results = contestants.map((c) => contestantResult(c, o.tasks, o.answers)).filter((r) => r.asked > 0);
  const whos = (Object.keys(WHO_WORDS) as BankWho[]).filter((w) => o.tasks.some((t) => t.who === w));
  const lines: string[] = [];
  lines.push(`# ${at.title}, ${o.ranOn}`, "");
  if (o.standIn) lines.push("Stand-in models answered: this checks the harness, not the models, and cost nothing.", "");
  const other = o.tasks.filter((t) => t.lang !== "en").length;
  lines.push(`${o.tasks.length} questions from ${at.bank}, ${other} of them in Hindi or Hinglish, asked of ${results.length} contestants at ${at.school}.`, "");
  lines.push("| Contestant | Right | Hindi and Hinglish | " + whos.map((w) => WHO_WORDS[w]).join(" | ") + " | First words (middle, slowest tenth) | Whole answer (middle, slowest tenth) | Cost | Per 1,000 questions | Model calls | JEV calls |");
  lines.push("| --- | --- | --- | " + whos.map(() => "---").join(" | ") + " | --- | --- | --- | --- | --- | --- |");
  for (const r of results) {
    const cells = whos.map((w) => {
      const b = r.byWho[w];
      return b ? `${b.right}/${b.asked}` : "-";
    });
    lines.push(
      `| ${r.contestant.label} | ${r.right}/${r.asked} | ${r.otherLanguage.right}/${r.otherLanguage.asked} | ${cells.join(" | ")} | ${s(r.firstWords.median)}, ${s(r.firstWords.p90)} | ${s(r.total.median)}, ${s(r.total.p90)} | ${usd(r.costUsd)} | ${usd(r.per1000Usd)} | ${r.modelCalls} | ${r.jevCalls} |`,
    );
  }
  const spent = results.reduce((n, r) => n + r.costUsd, 0);
  // A stand-in invents its token counts, so its run is priced but nothing was paid.
  const bill = `${usd(spent)} of Claude credits`;
  lines.push("", o.standIn ? `Nothing was spent. At the stand-ins' made-up token counts this would have cost ${bill}.` : `Spent: ${bill}.`, "");
  const sonnet = results.find((r) => r.contestant.id === "sonnet-medium");
  const jevs = results.filter((r) => ["jev-model", "jev-effort", "table"].includes(r.contestant.id));
  if (sonnet && jevs.length) {
    lines.push("## Does JEV keep its place?", "", "The rule: as many answers right as Sonnet 5.5 alone at medium, for at least a third less cost.", "");
    for (const j of jevs) {
      lines.push(`- ${j.contestant.label}: ${j.right} right against ${sonnet.right}, ${usd(j.costUsd)} against ${usd(sonnet.costUsd)}. ${keepsJev(j, sonnet) ? "It keeps its place." : "It does not."}`);
    }
    lines.push("");
  }
  lines.push("## Wrong answers", "");
  for (const r of results) {
    lines.push(`### ${r.contestant.label}`, "");
    if (r.wrong.length === 0) lines.push("None.");
    for (const w of r.wrong) lines.push(`- ${w.taskId}: ${w.misses.join("; ")}`);
    lines.push("");
  }
  return lines.join("\n");
}
