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
 * which the owner asked to be used on 31 October 2026).
 *   - Code finds every day the note names and works out which day each one
 *     is (findDayPhrases, resolveDay): "Friday", "next Thurs", "tomorrow",
 *     "10 Nov", "12/11" (day first, as in India). The skill: "Arithmetic,
 *     dates, exact lookups, and policy usually belong in code", and "Select
 *     instead of generate". A note that names no day holds no dated promise,
 *     and JEV is not asked.
 *   - One request to JEV (lib/jev/system-one.ts, jevAsker) carries one Noul
 *     per sentence, "does this sentence say the writer will do something
 *     themselves?", and one Noul per day the note names, "is this a day when
 *     something is still to happen?", so a day gone by ("Rang her father on
 *     Monday") is never read as the day a promise is due. Code splits the
 *     sentences, so the words on the list are always the note's own and JEV
 *     never writes any.
 * The first paid measurement (1 November 2026, 42 made-up notes) asked JEV
 * for the parts of the date instead, as TypeSafe's date cookbook does: it
 * never added a promise that was not one, but JEV left the date unsettled on
 * clear notes and read "9/11" as 11 September. Reading the date in code
 * replaced that.
 *
 * `decide` is the truth table. A Noul above PROMISE_YES reads as yes and one
 * below PROMISE_NO as no; anything between is unsettled, and an unsettled
 * answer adds nothing (the skill, "Probabilities and thresholds": "0.7 and
 * 0.3 make good starting thresholds for a Noul"). The owner's answers of 1
 * November 2026: (a) the promise sentence word for word, (a) nothing when
 * unsure. JEV's `confidence`, which measures how concentrated an answer's
 * probabilities are and not whether it is right, is never read (the skill,
 * "Confidence is rarely the gate").
 *
 * Every question's wording, its thresholds and the date conventions are here
 * and nowhere else, so they can be read and changed in one place.
 *
 * Pure apart from the asker it is handed: no Supabase, no React.
 */

import type { Asked, Asker, Reply } from "@/lib/jev/system-one";

/** Above this, a Noul reads as yes; below PROMISE_NO as no; between, unsettled (the skill's starting thresholds). */
export const PROMISE_YES = 0.7;
export const PROMISE_NO = 0.3;
/** The sentences of one note that JEV is asked about; a longer note's later sentences are not read. */
export const MAX_SENTENCES = 24;
/** The furthest day a promise Rahat picks up may be due, in days from today. */
export const FAR_DAYS = 366;

export const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
const MONTH_STEMS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// ─── The days a note names, read by code ────────────────────────────────────

/** What a phrase says about a day, before today is known. */
export type DaySpec =
  | { kind: "calendar"; day: number; month: number; year: number | null }
  | { kind: "from_today"; days: 0 | 1 | 2 }
  | { kind: "weekday"; weekday: Weekday; week: "current" | "next" | "none" };

/** A day named in the note: its words, where they sit, and what they say. */
export type DayPhrase = { text: string; start: number; end: number; spec: DaySpec };

// Month names and their short forms ("Sept", "Nov"). "May" only ever counts
// beside a number, because each pattern below needs one.
const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
// Weekdays and their short forms, leaving out "wed", "sat" and "sun", which
// are also everyday words.
const WEEKDAY = "mon(?:day)?|tue(?:s|sday)?|wednesday|thu(?:rs?|rsday)?|fri(?:day)?|saturday|sunday";

type Pattern = { re: RegExp; spec: (m: RegExpExecArray) => DaySpec | null };

const monthOf = (word: string) => MONTH_STEMS.indexOf(word.slice(0, 3).toLowerCase()) + 1;
const yearOf = (y: string | undefined) => (y === undefined ? null : y.length === 2 ? 2000 + Number(y) : Number(y));
const calendar = (day: number, month: number, year: number | null): DaySpec | null =>
  day >= 1 && day <= 31 && month >= 1 && month <= 12 ? { kind: "calendar", day, month, year } : null;
const weekdayOf = (word: string): Weekday => WEEKDAYS.find((w) => w.startsWith(word.slice(0, 3).toLowerCase()))!;

/**
 * The patterns, longest first: a phrase an earlier pattern took is not read
 * again by a later one ("day after tomorrow" is not also "tomorrow").
 */
const PATTERNS: Pattern[] = [
  // 10 Nov, 10th November, 6th of November, 5 Dec 2027.
  {
    re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH})\\b(?:\\.?,?\\s+(\\d{4})\\b)?`, "gi"),
    spec: (m) => calendar(Number(m[1]), monthOf(m[2]!), yearOf(m[3])),
  },
  // Nov 10, November 10th, 2026.
  {
    re: new RegExp(`\\b(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4})\\b)?`, "gi"),
    spec: (m) => calendar(Number(m[2]), monthOf(m[1]!), yearOf(m[3])),
  },
  // 06/11/2026, 6-11-26, 6.11.2026: day first, as in India. With a dash or a
  // dot the year must be written, so "7-8 children" and "3.30 pm" are not days.
  {
    re: /\b(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/g,
    spec: (m) => calendar(Number(m[1]), Number(m[3]), yearOf(m[4])),
  },
  // 12/11: day first.
  {
    re: /(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g,
    spec: (m) => calendar(Number(m[1]), Number(m[2]), null),
  },
  { re: /\bday\s+after\s+(?:tomorrow|tmrw|tmr)\b/gi, spec: () => ({ kind: "from_today", days: 2 }) },
  { re: /\b(?:today|tonight)\b/gi, spec: () => ({ kind: "from_today", days: 0 }) },
  { re: /\b(?:tomorrow|tmrw|tmr)\b/gi, spec: () => ({ kind: "from_today", days: 1 }) },
  // Friday, this Friday, next Thurs, coming Monday, Friday next week.
  {
    re: new RegExp(`\\b(?:(this|next|coming)\\s+)?(${WEEKDAY})\\b(?:\\s+(next|this)\\s+week\\b)?`, "gi"),
    spec: (m) => {
      const said = (m[1] ?? m[3] ?? "").toLowerCase();
      return { kind: "weekday", weekday: weekdayOf(m[2]!), week: said === "next" ? "next" : said === "this" ? "current" : "none" };
    },
  },
];

/** Every day the note names, in the order they appear. */
export function findDayPhrases(text: string): DayPhrase[] {
  const found: DayPhrase[] = [];
  for (const { re, spec } of PATTERNS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const start = m.index;
      const end = start + m[0].length;
      if (found.some((f) => start < f.end && f.start < end)) continue;
      const s = spec(m);
      if (s) found.push({ text: m[0], start, end, spec: s });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

/** Whether a note names a day at all; without one, JEV is not asked. */
export function mayHoldPromise(text: string): boolean {
  return findDayPhrases(text).length > 0;
}

/** Calendar sums on YYYY-MM-DD in UTC, so no clock or time zone shifts a day. */
function utc(isoDay: string): Date {
  return new Date(`${isoDay}T00:00:00Z`);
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
function dayOfWeek(day: string): number {
  return (utc(day).getUTCDay() + 6) % 7;
}

/**
 * The day a named weekday points to: no week said is the next one on or after
 * today; "next" is that weekday in the following week, Monday to Sunday;
 * "this" is this week's, or the coming one when this week's has passed, since
 * nobody promises to do something on a day gone by.
 */
export function resolveWeekday(today: string, weekday: Weekday, week: "current" | "next" | "none"): string {
  const w = WEEKDAYS.indexOf(weekday);
  const t = dayOfWeek(today);
  const monday = plus(today, -t);
  if (week === "next") return plus(monday, 7 + w);
  if (week === "current" && w >= t) return plus(monday, w);
  return plus(today, (w - t + 7) % 7);
}

/**
 * The day a phrase names, from today in India, or null when it is not a real
 * day (31/2). A date with no year is this year's, or next year's when this
 * year's is more than a month gone ("15 Jan" written in December).
 */
export function resolveDay(spec: DaySpec, today: string): string | null {
  if (spec.kind === "from_today") return plus(today, spec.days);
  if (spec.kind === "weekday") return resolveWeekday(today, spec.weekday, spec.week);
  const build = (y: number) => {
    const candidate = `${y}-${String(spec.month).padStart(2, "0")}-${String(spec.day).padStart(2, "0")}`;
    return iso(utc(candidate)) === candidate ? candidate : null;
  };
  if (spec.year !== null) return build(spec.year);
  const thisYear = Number(today.slice(0, 4));
  const near = build(thisYear);
  if (near !== null && near >= plus(today, -31)) return near;
  return build(thisYear + 1);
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

/** A day JEV is asked about, with the sentence it sits in. */
export type AskedDay = DayPhrase & { sentence: number };

/** The days that sit inside the sentences JEV is asked about. */
export function daysInSentences(sentences: Sentence[], days: DayPhrase[]): AskedDay[] {
  return days.flatMap((d) => {
    const i = sentences.findIndex((s) => s.start <= d.start && d.end <= s.end);
    return i < 0 ? [] : [{ ...d, sentence: i }];
  });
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
const dayId = (n: number) => `day_${n}`;

/**
 * One request's questions: a Noul for each sentence and a Noul for each day
 * the note names. With the writer in the state, each sentence's question
 * points to it. The examples in the criteria share no names with the
 * labelled notes the questions are measured on (./promise-bank.ts).
 */
export function promiseQuestions(sentences: Sentence[], days: AskedDay[], withWriter = false): Record<string, Asked> {
  const questions: Record<string, Asked> = {};
  const who = withWriter ? "the writer, described in `writer`," : "the writer";
  sentences.forEach((s, i) => {
    questions[sentenceId(i)] = {
      type: "noul",
      instructions: `Does this sentence from \`note\` say that ${who} will do something themselves? The sentence: "${s.text}"`,
      criteria: {
        true:
          'The writer says they will do something, such as "I will ring Riya\'s mother on Friday", or writes a task for themselves, ' +
          'such as "Collect Riya\'s project tomorrow" or "Hand the sports kit to the PE teacher by Monday".',
        false:
          'The sentence says what happened, what the writer already did, or what someone else is to do, such as "Riya\'s mother will ring on Friday", ' +
          '"Rang Riya\'s mother on Monday" or "The PE teacher to collect the sports kit by Monday".',
      },
    };
  });
  days.forEach((d, n) => {
    questions[dayId(n)] = {
      type: "noul",
      instructions: `In the sentence "${sentences[d.sentence]!.text}", does "${d.text}" name a day when something is still to happen?`,
      criteria: {
        true: 'Something is planned, promised or due on or by that day, such as "Friday" in "I will ring her mother on Friday" or "tomorrow" in "Check the diaries tomorrow".',
        false: 'Something already happened on that day, such as "Monday" in "She was absent on Monday" or in "Rang her mother on Monday".',
      },
    };
  });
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
  | "two_days"
  | "date_unreadable"
  | "date_past"
  | "date_far";

export type PromiseRead = { kind: "promise"; body: string; dueOn: string } | { kind: "none"; why: NoPromise };

type Answers = Record<string, Reply>;

function noul(answers: Answers, id: string): number {
  const a = answers[id];
  if (a?.type !== "noul") throw new Error(`no Noul answer for ${id}`);
  return a.noul;
}

/**
 * The truth table: which sentences are a promise, and the day it is due.
 *
 *   promise sentences (any Noul above PROMISE_YES)
 *     none, and one is unsettled                     -> nothing ("unsettled")
 *     none, every one below PROMISE_NO               -> nothing ("no_promise")
 *   the days named from the first promise sentence to the last
 *     none                                           -> nothing ("no_date")
 *     any unsettled on "still to happen"             -> nothing ("date_unsettled")
 *     none still to happen (all days gone by)        -> nothing ("no_date")
 *     still to happen, naming two different days     -> nothing ("two_days")
 *     still to happen, not a real day (31/2)         -> nothing ("date_unreadable")
 *   that one day
 *     before today, or more than a year away         -> nothing ("date_past", "date_far")
 *     from today to a year ahead                     -> the promise
 *
 * A promise's words run from the first promise sentence to the last, exactly
 * as the note has them.
 */
export function decide(note: string, sentences: Sentence[], days: AskedDay[], answers: Answers, today: string): PromiseRead {
  const p = sentences.map((_, i) => noul(answers, sentenceId(i)));
  const yes = p.flatMap((v, i) => (v > PROMISE_YES ? [i] : []));
  if (yes.length === 0) return { kind: "none", why: p.some((v) => v >= PROMISE_NO) ? "unsettled" : "no_promise" };

  const from = sentences[yes[0]!]!.start;
  const to = sentences[yes[yes.length - 1]!]!.end;
  const inside = days.flatMap((d, n) => (d.start >= from && d.end <= to ? [{ d, ahead: noul(answers, dayId(n)) }] : []));
  if (inside.length === 0) return { kind: "none", why: "no_date" };
  if (inside.some(({ ahead }) => ahead >= PROMISE_NO && ahead <= PROMISE_YES)) return { kind: "none", why: "date_unsettled" };
  const due = inside.flatMap(({ d, ahead }) => (ahead > PROMISE_YES ? [resolveDay(d.spec, today)] : []));
  if (due.length === 0) return { kind: "none", why: "no_date" };
  if (new Set(due).size > 1) return { kind: "none", why: "two_days" };
  const day = due[0];
  if (day === null || day === undefined) return { kind: "none", why: "date_unreadable" };
  if (day < today) return { kind: "none", why: "date_past" };
  if (day > plus(today, FAR_DAYS)) return { kind: "none", why: "date_far" };

  return { kind: "promise", body: note.slice(from, to), dueOn: day };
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
  const sentences = sentencesOf(note).slice(0, MAX_SENTENCES);
  const days = daysInSentences(sentences, findDayPhrases(note));
  if (days.length === 0) return { kind: "none", why: "no_date_word", model: null, requestId: null };
  const { answers, model, requestId } = await asker.ask(promiseState(note, writer), promiseQuestions(sentences, days, writer !== null));
  return { ...decide(note, sentences, days, answers, today), model, requestId };
}
