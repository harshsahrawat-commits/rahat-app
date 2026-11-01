/**
 * Rahat picking up a promise from a saved note (docs/memory-plan.md, pull
 * request 9; the owner's answer of 30 October 2026): when a member of staff
 * saves a note that says they will do something by a day ("I'll call Riya's
 * mother on Friday"), Rahat puts that promise on their own list of promises
 * and in "Waiting for you", marked as Rahat's, with "Not a promise" to take it
 * off. This module reads one note and answers whether it holds such a promise:
 * its words, copied from the note as written, and the day it is due.
 *
 * JUDGEMENTS FROM JEV, DECISIONS IN CODE (TypeSafe's skill, version 0.6.2,
 * which the owner asked to be used on 31 October 2026). One request to JEV
 * (lib/jev/system-one.ts, jevAsker) carries:
 *   - one Noul per sentence of the note: does this sentence say the writer
 *     will do something themselves? Code splits the sentences, so the words
 *     on the list are always the note's own and JEV never writes any;
 *   - one Noul on whether the note says by which day at all, the skill's
 *     companion question for the case where nothing fits ("Ask about the
 *     null case separately"), in place of a "none" option;
 *   - the Choice questions of TypeSafe's date cookbook, which read the parts
 *     of the day the promise is due (written as a calendar date, or as today,
 *     tomorrow, the day after or a weekday) and do no date sums. Code turns
 *     the parts into a day, from today in India.
 * `decide` is the truth table. A Noul above PROMISE_YES reads as yes and one
 * below PROMISE_NO as no; anything between is unsettled, and an unsettled
 * note adds nothing (the skill, "Probabilities and thresholds": "0.7 and 0.3
 * make good starting thresholds for a Noul"). A date part is used only when
 * the probability of the option JEV chose, which is the likelihood that it is
 * right, is at least PART_SETTLED; a weak part, a day that is not a real day,
 * a past day or one more than a year away adds nothing. The owner's answers
 * of 1 November 2026: (a) the promise sentence word for word, (a) nothing
 * when unsure. JEV's `confidence`, which measures how concentrated an
 * answer's probabilities are and not whether it is right, is never read
 * (the skill, "Confidence is rarely the gate").
 *
 * Every question's wording, its thresholds and the date conventions are here
 * and nowhere else, so they can be read and changed in one place.
 *
 * Pure apart from the asker it is handed: no Supabase, no React.
 */

import type { Asked, Asker, Reply } from "@/lib/jev/system-one";

/** Above this, a sentence is a promise; below PROMISE_NO it is not; between, unsettled (the skill's starting thresholds). */
export const PROMISE_YES = 0.7;
export const PROMISE_NO = 0.3;
/** A date part is read only when JEV gives its chosen option at least this probability. */
export const PART_SETTLED = 0.7;
/** The sentences of one note that JEV is asked about; a longer note's later sentences are not read. */
export const MAX_SENTENCES = 24;
/** The furthest day a promise Rahat picks up may be due, in days from today. */
export const FAR_DAYS = 366;

export const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
] as const;
export const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

// ─── Before asking: a note with no day in it holds no dated promise ─────────

// Month names and their short forms ("Sept", "Nov"), except "May", which is
// usually the verb and counts only beside a number ("5 May", "May 5").
const MONTH_WORD = /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/i;
const MAY_DATE = /\b\d{1,2}(st|nd|rd|th)?\s+may\b|\bmay\s+\d{1,2}\b/i;
// Weekdays and their short forms, leaving out "wed", "sat" and "sun", which
// are also everyday words.
const WEEKDAY_WORD = /\b(mon(day)?|tues?(day)?|wednesday|thu(rs?)?(day)?|fri(day)?|saturday|sunday)\b/i;
const NEAR_DAY = /\b(today|tonight|tomorrow|tmrw|tmr|day after)\b/i;
// A day in numbers, day first as in India: 5/11, 05-11-2026, 5.11.
const NUMBER_DATE = /\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/;

/** Whether a note names a day at all; without one, JEV is not asked. */
export function mayHoldPromise(text: string): boolean {
  return [MONTH_WORD, MAY_DATE, WEEKDAY_WORD, NEAR_DAY, NUMBER_DATE].some((re) => re.test(text));
}

// ─── The sentences, as written ──────────────────────────────────────────────

export type Sentence = { text: string; start: number; end: number };

// A full stop after one of these, or after a single letter (an initial),
// does not end a sentence.
const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "no", "vs", "etc", "e.g", "i.e", "approx", "dept", "govt",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
  "mon", "tue", "tues", "wed", "thu", "thur", "thurs", "fri", "sat", "sun",
]);

/**
 * The note's sentences, each with where it starts and ends in the note, so a
 * promise's words are copied from the note exactly. A sentence ends at ".",
 * "!" or "?" followed by a space, or at a line break.
 */
export function sentencesOf(text: string): Sentence[] {
  const out: Sentence[] = [];
  const push = (from: number, to: number) => {
    let a = from;
    let b = to;
    while (a < b && /\s/.test(text[a]!)) a++;
    while (b > a && /\s/.test(text[b - 1]!)) b--;
    if (b > a) out.push({ text: text.slice(a, b), start: a, end: b });
  };
  const boundary = /([.!?]+)(?=\s)|\n/g;
  let start = 0;
  for (let m = boundary.exec(text); m; m = boundary.exec(text)) {
    if (m[1]) {
      const word = (/([A-Za-z.]+)$/.exec(text.slice(start, m.index))?.[1] ?? "").toLowerCase().replace(/^\.+/, "");
      if (m[1] === "." && (ABBREVIATIONS.has(word) || /^[a-z]$/.test(word))) continue;
      push(start, m.index + m[1].length);
      start = m.index + m[1].length;
    } else {
      push(start, m.index);
      start = m.index + 1;
    }
  }
  push(start, text.length);
  return out;
}

// ─── The questions ──────────────────────────────────────────────────────────

/**
 * Who wrote the note, in the school's own words: their post ("PRT",
 * "Principal") and what they are responsible for ("Class teacher of 4-A",
 * "Teaches English to 3-A"). The owner's idea (1 November 2026): with it, JEV
 * can tell a Class teacher's own task ("Send 4-A's marks by Friday") from a
 * principal's instruction to others. Whether it helps is measured before it
 * is used (./promise-reader.live.test.ts runs every note with and without it),
 * because a field added for one question can sway another (the skill,
 * "Design the state").
 */
export type PromiseWriter = { post: string; responsibilities: string[] };

/** What JEV reads: the note, and its writer when given, under names the questions can point to. */
export function promiseState(note: string, writer?: PromiseWriter | null): Record<string, unknown> {
  return writer ? { note, writer } : { note };
}

const sentenceId = (i: number) => `sentence_${i}`;
const ROLE = "the day by which the writer of `note` said they will do something themselves";
const ABSENT = "The note does not say this, or the day is not written this way.";

/** The year options: this year and the next, since a promise is due within a year. */
export function yearWindow(today: string): string[] {
  const y = Number(today.slice(0, 4));
  return [String(y), String(y + 1)];
}

/**
 * One request's questions: a Noul for each sentence, a Noul on whether a day
 * is given, and the date's parts. With the writer in the state, each
 * sentence's question points to it.
 */
export function promiseQuestions(sentences: Sentence[], today: string, withWriter = false): Record<string, Asked> {
  const questions: Record<string, Asked> = {};
  const who = withWriter ? "the writer, described in `writer`," : "the writer";
  sentences.forEach((s, i) => {
    questions[sentenceId(i)] = {
      type: "noul",
      instructions: `Does this sentence from \`note\` say that ${who} will do something themselves? The sentence: "${s.text}"`,
      criteria: {
        true:
          'The writer says they will do something, such as "I will call Riya\'s mother on Friday" or "I\'ll send the marks by 5 November", ' +
          'or writes themselves a task, such as "Call Riya\'s mother on Friday".',
        false:
          'The sentence says what happened, what the writer already did, or what someone else will do, such as "Riya\'s mother will call on Friday", ' +
          '"Called Riya\'s mother on Monday" or "The office to print the forms".',
      },
    };
  });
  const none = { none: ABSENT };
  questions.has_day = {
    type: "noul",
    instructions: "Does `note` say by which day the writer will do something themselves?",
    criteria: {
      true: 'A day is given, such as "on Friday", "by 5 November", "tomorrow" or "5/11".',
      false: 'No day is given, or only a time that names no day, such as "soon", "next week" or "after the exams".',
    },
  };
  questions.mode = {
    type: "choice",
    instructions: `How is ${ROLE} written?`,
    criteria: {
      absolute: "As a calendar date that names a month or is written in numbers, such as \"5 November\" or \"5/11\".",
      relative: "As a day relative to today: today, tonight, tomorrow, the day after tomorrow, or a named day of the week such as \"next Thursday\".",
    },
  };
  questions.month = {
    type: "choice",
    instructions: `If ${ROLE} is a calendar date, which month is it in? Dates in numbers are day first, as in India: 5/11 is 5 November.`,
    criteria: { ...Object.fromEntries(MONTHS.map((m) => [m, null])), ...none },
  };
  questions.day = {
    type: "choice",
    instructions: `If ${ROLE} is a calendar date, which day of the month is it (1 to 31)? Dates in numbers are day first, as in India: 5/11 is 5 November.`,
    criteria: { ...Object.fromEntries(Array.from({ length: 31 }, (_, d) => [String(d + 1), null])), ...none },
  };
  questions.year = {
    type: "choice",
    instructions: `If ${ROLE} is a calendar date, which year is it in?`,
    criteria: {
      ...Object.fromEntries(yearWindow(today).map((y) => [y, null])),
      out_of_range: "A year is written for this day, but it is not one of the listed years.",
      none: "No year is written for this day.",
    },
  };
  questions.day_anchor = {
    type: "choice",
    instructions: `If ${ROLE} is relative to today, which day is it?`,
    criteria: {
      today: "Today, or tonight.",
      tomorrow: null,
      day_after: "The day after tomorrow.",
      weekday: "A named day of the week.",
      ...none,
    },
  };
  questions.weekday = {
    type: "choice",
    instructions: `If ${ROLE} names a day of the week, which one?`,
    criteria: { ...Object.fromEntries(WEEKDAYS.map((w) => [w, null])), ...none },
  };
  questions.week_offset = {
    type: "choice",
    instructions: `If ${ROLE} names a day of the week, which week is it in?`,
    criteria: {
      current: 'This week, as in "this Thursday".',
      next: 'The next week, as in "next Thursday" or "Thursday next week".',
      none: 'No week is said, as in "on Thursday" or "by Thursday".',
    },
  };
  return questions;
}

// ─── The truth table ────────────────────────────────────────────────────────

/** Why a note added nothing; logged, never shown. */
export type NoPromise =
  | "no_date_word"
  | "no_promise"
  | "unsettled"
  | "no_date"
  | "date_unsettled"
  | "date_unreadable"
  | "date_out_of_range"
  | "date_past"
  | "date_far";

export type PromiseRead = { kind: "promise"; body: string; dueOn: string } | { kind: "none"; why: NoPromise };

type Answers = Record<string, Reply>;

function noul(answers: Answers, id: string): number {
  const a = answers[id];
  if (a?.type !== "noul") throw new Error(`no Noul answer for ${id}`);
  return a.noul;
}

/** A date part's chosen option, or null when JEV did not settle it. */
function part(answers: Answers, id: string): string | null {
  const a = answers[id];
  if (a?.type !== "choice") throw new Error(`no Choice answer for ${id}`);
  return (a.probabilities[a.choice] ?? 0) >= PART_SETTLED ? a.choice : null;
}

/** Calendar sums on YYYY-MM-DD in UTC, so no clock or time zone shifts a day. */
function utc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}
function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function plus(day: string, n: number): string {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
/** Monday 0 to Sunday 6. */
function weekdayOf(day: string): number {
  return (utc(day).getUTCDay() + 6) % 7;
}

/**
 * The day a named weekday points to (the cookbook's convention): no week said
 * is the next one on or after today; "next" is that weekday in the following
 * week, Monday to Sunday; "this" is this week's, or the coming one when this
 * week's has passed, since nobody promises to do something on a day gone by.
 */
export function resolveWeekday(today: string, weekday: (typeof WEEKDAYS)[number], week: "current" | "next" | "none"): string {
  const w = WEEKDAYS.indexOf(weekday);
  const t = weekdayOf(today);
  const monday = plus(today, -t);
  if (week === "next") return plus(monday, 7 + w);
  if (week === "current" && w >= t) return plus(monday, w);
  return plus(today, (w - t + 7) % 7);
}

type DateRead = { day: string } | { why: NoPromise };

/** The date parts JEV read, turned into a day in code (the cookbook's `assemble`). */
export function resolveDate(answers: Answers, today: string): DateRead {
  const hasDay = noul(answers, "has_day");
  if (hasDay < PROMISE_NO) return { why: "no_date" };
  if (hasDay <= PROMISE_YES) return { why: "date_unsettled" };
  const mode = part(answers, "mode");
  if (mode === null) return { why: "date_unsettled" };

  if (mode === "absolute") {
    const [month, day, year] = [part(answers, "month"), part(answers, "day"), part(answers, "year")];
    if (month === null || day === null || year === null) return { why: "date_unsettled" };
    const m = MONTHS.indexOf(month as (typeof MONTHS)[number]);
    if (m < 0 || !/^\d+$/.test(day)) return { why: "date_unreadable" };
    if (year === "out_of_range") return { why: "date_out_of_range" };
    const build = (y: number) => {
      const candidate = `${y}-${String(m + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
      return iso(utc(candidate)) === candidate ? candidate : null;
    };
    if (year === "none") {
      // No year written: this year, or next year when this year's is well past.
      const thisYear = Number(today.slice(0, 4));
      const near = build(thisYear);
      if (near === null) return { why: "date_unreadable" };
      if (near >= plus(today, -31)) return { day: near };
      const next = build(thisYear + 1);
      return next === null ? { why: "date_unreadable" } : { day: next };
    }
    const stated = /^\d{4}$/.test(year) ? build(Number(year)) : null;
    return stated === null ? { why: "date_unreadable" } : { day: stated };
  }

  if (mode === "relative") {
    const anchor = part(answers, "day_anchor");
    if (anchor === null) return { why: "date_unsettled" };
    if (anchor === "today") return { day: today };
    if (anchor === "tomorrow") return { day: plus(today, 1) };
    if (anchor === "day_after") return { day: plus(today, 2) };
    if (anchor !== "weekday") return { why: "date_unreadable" };
    const [weekday, week] = [part(answers, "weekday"), part(answers, "week_offset")];
    if (weekday === null || week === null) return { why: "date_unsettled" };
    if (!WEEKDAYS.includes(weekday as (typeof WEEKDAYS)[number])) return { why: "date_unreadable" };
    return { day: resolveWeekday(today, weekday as (typeof WEEKDAYS)[number], week as "current" | "next" | "none") };
  }
  return { why: "date_unreadable" };
}

/**
 * The truth table: which sentences are a promise, and the day it is due.
 *
 *   any sentence above PROMISE_YES | date resolves | day from today to a year | adds
 *   no, and one is unsettled        | (not read)    |                          | nothing ("unsettled")
 *   no, every one below PROMISE_NO  | (not read)    |                          | nothing ("no_promise")
 *   yes                             | no day given, or unsettled, or no real day | | nothing (the date's reason)
 *   yes                             | yes           | no                       | nothing ("date_past" or "date_far")
 *   yes                             | yes           | yes                      | the promise
 *
 * A promise's words run from the first promise sentence to the last, exactly
 * as the note has them.
 */
export function decide(note: string, sentences: Sentence[], answers: Answers, today: string): PromiseRead {
  const p = sentences.map((_, i) => noul(answers, sentenceId(i)));
  const yes = p.flatMap((v, i) => (v > PROMISE_YES ? [i] : []));
  if (yes.length === 0) return { kind: "none", why: p.some((v) => v >= PROMISE_NO) ? "unsettled" : "no_promise" };

  const date = resolveDate(answers, today);
  if ("why" in date) return { kind: "none", why: date.why };
  if (date.day < today) return { kind: "none", why: "date_past" };
  if (date.day > plus(today, FAR_DAYS)) return { kind: "none", why: "date_far" };

  const body = note.slice(sentences[yes[0]!]!.start, sentences[yes[yes.length - 1]!]!.end);
  return { kind: "promise", body, dueOn: date.day };
}

export type PromiseReading = PromiseRead & { model: string | null; requestId: string | null };

/**
 * Reads one note for a promise: no question when it names no day, otherwise
 * one request to JEV and the truth table. A JEV failure throws (JevError):
 * it is not a "no", and the caller logs it.
 */
export async function readForPromise(
  asker: Asker,
  note: string,
  today: string,
  writer: PromiseWriter | null = null,
): Promise<PromiseReading> {
  if (!mayHoldPromise(note)) return { kind: "none", why: "no_date_word", model: null, requestId: null };
  const sentences = sentencesOf(note).slice(0, MAX_SENTENCES);
  const { answers, model, requestId } = await asker.ask(promiseState(note, writer), promiseQuestions(sentences, today, writer !== null));
  return { ...decide(note, sentences, answers, today), model, requestId };
}
