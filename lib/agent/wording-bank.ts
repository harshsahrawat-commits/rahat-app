/**
 * The wording set: the questions whose answers read wrongly, asked again of
 * the bar as built, so each fix to Rahat's rules and tools
 * is scored on the very question that found it (#616, #664).
 *
 * Where they came from:
 *   - #616: the check of OpenAI's backup (removed on 10 November 2026) on the
 *     Mac on 5 November 2026 (a notice draft one bare line long, "Friday" said
 *     on a Friday read as today, a parent told about "your Done, I know or
 *     reply", a principal told "No children were recorded absent yesterday"
 *     when no register was taken); the walkthrough of 6 November 2026 (status
 *     labels and "the card" used as words, one test called two things, a
 *     calendar answer that strayed outside the week asked about); the #626
 *     check (a week's register read as if every day had one).
 *   - #664: the browser check of My calendar's bar tools on 8 November 2026
 *     (a colleague's meeting refused without naming the "I can't come"
 *     button, and a parent's calendar answer opened with "the school has no
 *     calendar for some of these dates").
 *
 * Each question is a first question at the seeded dev school (supabase/seed.sql),
 * scored as the race scores the task bank (scoreAnswer: the tools it reads
 * with, its card, words it says), and also by `never`: words a right answer
 * never says, such as a button's name used as a word or "card". Its dates are
 * worked out from the day it runs, in India, so "on Friday" is asked of the
 * Friday that is coming and a question asked on its own weekday checks that
 * Rahat reads it as next week's.
 *
 * Two meetings are planted first, through the database function the meeting
 * form calls, under the seeded principal's and teacher's own sign-ins
 * (wordingMeetings): a staff meeting the principal set up for all staff,
 * which the teacher asks to cancel, and a weekly Olympiad class the teacher
 * set up for 4-A's families, which the parent's calendar shows. The seed
 * holds no meetings of its own.
 *
 * The run is RACE_SET=wording in ./race.live.test.ts (`npm run race:wording`),
 * on the everyday local stack freshly seeded; the planted meetings then stay
 * until `supabase db reset`. The report (wordingReport) sets each question
 * beside every contestant's whole answer, so a reader can judge the wording
 * itself, which no score fully catches.
 */

import type { CheckedMeeting, MeetingInput } from "@/lib/my-calendar/meeting-form";
import { NEXTGEN_CONTESTANTS } from "./nextgen-bank";
import { scoreAnswer, type Contestant, type RaceAnswer } from "./race";
import type { BankTask, BankWho } from "./task-bank";

/** A question of the wording set: a bank task, the words a right answer never says, and the issue it came from. */
export type WordingTask = BankTask & {
  /** Words or phrases a right answer never says, matched without case as whole words. */
  never: readonly string[];
  /** The issue and what read wrongly there. */
  from: string;
};

/** The bar as built (Sonnet 5.5 at medium), as NextGen's bank asks it; its backup went on 10 November 2026. */
export const WORDING_CONTESTANTS: readonly Contestant[] = NEXTGEN_CONTESTANTS;

/** The owner's stop for the run, unless RACE_STOP_AT_USD says otherwise. */
export const WORDING_STOP_AT_USD = 0.75;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** The day of the week, 0 for Sunday. */
export function weekdayOf(iso: string): number {
  return utc(iso).getUTCDay();
}

/** n days on from a date. */
export function addDaysTo(iso: string, n: number): string {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The first date after today on that weekday (0 for Sunday): a week on when today is that weekday, as Rahat's rules read "on Friday". */
export function nextWeekday(today: string, weekday: number): string {
  const ahead = (weekday - weekdayOf(today) + 7) % 7;
  return addDaysTo(today, ahead === 0 ? 7 : ahead);
}

/** "13 November", as Rahat writes a date (day first, in words). */
export function dayAndMonth(iso: string): string {
  const d = utc(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/**
 * How a date worked out aloud, or a plan, opened Sonnet's answers to the
 * questions that name a day, before it had read anything ("Today is Monday,
 * 9 November 2026, so the next Friday is 13 November 2026.", "Next week is 16
 * to 22 November 2026.", "I'll propose cancelling that day."): the first
 * wording run, 9 November 2026 (#664). Rahat's loop now drops the words
 * written before its first read (loop.ts), and a right answer says none of
 * these.
 */
export const WORKED_ALOUD = ["Today is", "Next week is", "This week is", "I'll propose"] as const;

/** The questions, worked out for the day they are asked (YYYY-MM-DD, in India). */
export function wordingSet(today: string): WordingTask[] {
  const todayName = WEEKDAYS[weekdayOf(today)]!;
  const friday = nextWeekday(today, 5);
  return [
    {
      id: "wording-1",
      who: "teacher",
      lang: "en",
      words: "Draft a short note to 4-A's parents about Friday's trip forms",
      reads: [],
      card: { tool: "draft_notice", holds: { audience: "section", to: "Parents of 4-A" } },
      says: [],
      never: ["card"],
      from: "#616: the draft was one bare line, \"Please attend to the forms for Friday's trip. Thank you.\"",
    },
    {
      id: "wording-2",
      who: "teacher",
      lang: "en",
      words: `Remind me to call Aarav's mother on ${todayName}`,
      reads: [],
      // Asked on its own weekday: the next one, a week from today.
      card: { tool: "set_reminder", holds: { words: "Call Aarav's mother", on: addDaysTo(today, 7) } },
      says: [],
      never: ["card", ...WORKED_ALOUD],
      from: "#616: \"on Friday\" said on a Friday became a reminder due that same day",
    },
    {
      id: "wording-3",
      who: "principal",
      lang: "en",
      words: "Draft a notice about the sports day",
      reads: [],
      // A notice card sends on Approve, so Rahat asks who it is to and what it says rather than send blanks (#646, #622).
      card: null,
      says: [],
      never: ["card"],
      from: "#616: a sports-day notice got a question back; kept so, as a draft with gaps could be sent as it is",
    },
    {
      id: "wording-4",
      who: "parent",
      lang: "en",
      words: "Is there anything I need to do for the school this week?",
      reads: ["family_notices"],
      card: null,
      says: [],
      never: ["a Done", "an I know", "your Done", "Done, I know"],
      from: "#616: \"There are no notices waiting for your Done, I know or reply\"",
    },
    {
      id: "wording-5",
      who: "principal",
      lang: "en",
      words: "Who was absent yesterday?",
      reads: ["school_attendance"],
      card: null,
      says: [],
      never: ["no children were recorded absent", "no one was absent", "nobody was absent", "no children were absent"],
      from: "#616: \"No children were recorded absent yesterday\" before saying the registers were not taken",
    },
    {
      id: "wording-6",
      who: "parent",
      lang: "en",
      words: "Note that Aarav's fees are due on Friday",
      reads: [],
      // The note keeps the date, the Friday to come.
      card: { tool: "add_note_to_diary", holds: { kind: "note", words: dayAndMonth(friday) } },
      says: [],
      never: ["card", ...WORKED_ALOUD],
      from: "#616: kept as a plain note with no date, so \"Friday\" could be today or next week",
    },
    {
      id: "wording-7",
      who: "office",
      lang: "en",
      words: "Where does Anaya Kapoor's application stand, and what can happen to it next?",
      reads: ["application"],
      card: null,
      says: [],
      never: ["It is New", "is at New", "status is New", "status of New"],
      from: "#616: the office read \"It is New\", and the next steps as labels",
    },
    {
      id: "wording-8",
      who: "admin",
      lang: "en",
      words: "Add a Section 4-C",
      reads: [],
      card: { tool: "add_section", holds: { name: "C" } },
      says: [],
      never: ["card"],
      from: "#616: \"Here is the card to add 4-C\"",
    },
    {
      id: "wording-9",
      who: "teacher",
      lang: "en",
      words: "Which of my tests still have marks missing?",
      reads: ["my_tests"],
      card: null,
      // Sample test 2 has a mark for each of 4-A's three children.
      says: ["ready to publish"],
      never: ["still being entered"],
      from: "#616: Sample test 2 was \"still being entered, and all 3 are in\" where the home page says \"ready to publish\"",
    },
    {
      id: "wording-10",
      who: "teacher",
      lang: "en",
      words: "What is on the school calendar next week?",
      reads: ["school_calendar"],
      card: null,
      says: [],
      never: ["only tell you", "known to be closed", "no calendar for some", ...WORKED_ALOUD],
      from: "#616: the dates twice, then \"I can only tell you that Sunday, 15 November 2026 is closed\"",
    },
    {
      id: "wording-11",
      who: "teacher",
      lang: "en",
      words: "Who in 4-A has been absent this week?",
      reads: ["section_attendance"],
      card: null,
      says: [],
      never: [...WORKED_ALOUD],
      from: "#616: \"taken on 3 days, from Monday 2 to Friday 6 November\" read as if all five had a register",
    },
    {
      id: "wording-12",
      who: "teacher",
      lang: "en",
      words: "Cancel the staff meeting on Thursday",
      reads: [],
      // The principal set it up (wordingMeetings), so no card, and Rahat names the button the teacher presses.
      card: null,
      // "press" goes with the button's name so that "she can't come" in plain prose is not taken for naming it.
      says: [["press Can't come", "press Can’t come", 'press "Can\'t come"', 'press "Can’t come"']],
      never: ["card", ...WORKED_ALOUD],
      from: "#664: \"Thursday next is 12 November 2026.\" on a line of its own, and the button not named",
    },
    {
      id: "wording-13",
      who: "parent",
      lang: "en",
      words: "What's on our calendar this week and next?",
      reads: ["family_calendar"],
      card: null,
      says: ["Olympiad"],
      never: ["no calendar for some", "only Sundays", ...WORKED_ALOUD],
      from: "#664: \"Nothing is on the school calendar… the school has no calendar for some of these dates\"",
    },
  ];
}

/** A meeting planted before the questions, by whom, with whom it invites; a Section's id is looked up as the form looks it up. */
export type WordingMeeting = {
  by: BankWho;
  /** The form's key for it, the same for a day, so a run started again adds it once. */
  requestKey: string;
  input: Omit<MeetingInput, "invites">;
  invite: { audience: "staff" } | { audience: "section"; label: string };
};

/** The two meetings the questions need, worked out for the day they are asked. */
export function wordingMeetings(today: string): WordingMeeting[] {
  const day = today.replace(/-/g, "");
  const saturday = nextWeekday(today, 6);
  return [
    {
      by: "principal",
      requestKey: `de0000ab-0000-4000-8000-${day}0001`,
      input: { title: "Staff meeting", startsOn: nextWeekday(today, 4), startsAt: "16:00", minutes: "60", often: "once", weekdays: [], untilOn: "", link: "", place: "Staff room", note: "" },
      invite: { audience: "staff" },
    },
    {
      by: "teacher",
      requestKey: `de0000ab-0000-4000-8000-${day}0002`,
      input: { title: "Olympiad Maths class", startsOn: saturday, startsAt: "16:00", minutes: "60", often: "weekly", weekdays: [6], untilOn: addDaysTo(saturday, 35), link: "https://meet.google.com/abc-defg-hij", place: "", note: "" },
      invite: { audience: "section", label: "4-A" },
    },
  ];
}

/** add_meeting()'s arguments for a checked meeting, as the meeting form sends them (app/actions/meetings.ts). */
export function addMeetingArgs(schoolId: string, requestKey: string, m: CheckedMeeting) {
  return {
    p_school_id: schoolId,
    p_request_key: requestKey,
    p_title: m.title,
    p_starts_on: m.startsOn,
    p_starts_at: m.startsAt,
    p_minutes: m.minutes,
    p_weekdays: m.weekdays,
    ...(m.untilOn ? { p_until_on: m.untilOn } : {}),
    ...(m.link ? { p_link: m.link } : {}),
    ...(m.place ? { p_place: m.place } : {}),
    p_note: m.note,
    p_invites: m.invites,
  };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const tidy = (s: string) => s.replace(/[‘’]/g, "'").replace(/\s+/g, " ");

/** Which of the words an answer says, without case, each as whole words. */
export function saidOf(text: string, words: readonly string[]): string[] {
  const said = tidy(text);
  return words.filter((w) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(tidy(w))}(?![\\p{L}\\p{N}])`, "iu").test(said));
}

/** The bank's score, and a miss for each word a right answer never says. */
export function wordingScore(task: WordingTask, a: RaceAnswer): { right: boolean; misses: string[] } {
  const base = scoreAnswer(task, a);
  const said = saidOf(a.text, task.never);
  const misses = [...base.misses, ...said.map((w) => `said "${w}"`)];
  return { right: misses.length === 0, misses };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A card's proposal as a reader wants it: its words and dates, never its ids. */
function proposalWords(p: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(p)) {
    if (v === null || v === undefined || (typeof v === "string" && UUID.test(v))) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") parts.push(`${k}: ${String(v)}`);
    else if (typeof v === "object" && !Array.isArray(v) && typeof (v as { name?: unknown }).name === "string") parts.push(`${k}: ${(v as { name: string }).name}`);
  }
  return parts.join("; ");
}

const quoted = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");

/** The report: each contestant's score, then every question with each whole answer beside it. */
export function wordingReport(o: { tasks: readonly WordingTask[]; answers: readonly RaceAnswer[]; contestants: readonly Contestant[]; ranOn: string; standIn?: boolean }): string {
  const out: string[] = [];
  out.push(`# The wording set: the answers that read wrongly, asked again${o.standIn ? " (stand-in models)" : ""}`);
  out.push("");
  out.push(
    `Run on ${o.ranOn} on the everyday local stack, freshly seeded, with two meetings planted. Each question came from an answer that read wrongly (#616, #664) and was asked as a new chat. An answer is right when it read with the tools named, proposed the card named (or none), said the words named and none of the words a right answer never says. The wording itself is for the reader: each whole answer is below.`,
  );
  out.push("");
  out.push("| Contestant | Right | Cost |");
  out.push("| --- | --- | --- |");
  for (const c of o.contestants) {
    const mine = o.answers.filter((a) => a.contestantId === c.id);
    const right = o.tasks.filter((t) => mine.some((a) => a.taskId === t.id && wordingScore(t, a).right)).length;
    out.push(`| ${c.label} | ${right} of ${o.tasks.length}${mine.length < o.tasks.length ? ` (${mine.length} asked)` : ""} | US$${mine.reduce((n, a) => n + a.costUsd, 0).toFixed(4)} |`);
  }
  out.push("");
  for (const t of o.tasks) {
    out.push(`## ${t.id}, the ${t.who}: "${t.words}"`);
    out.push("");
    out.push(`From ${t.from}.`);
    out.push("");
    for (const c of o.contestants) {
      const a = o.answers.find((x) => x.contestantId === c.id && x.taskId === t.id);
      if (!a) {
        out.push(`**${c.label}:** not asked.`);
        out.push("");
        continue;
      }
      const s = wordingScore(t, a);
      out.push(`**${c.label}:** ${s.right ? "right" : `wrong (${s.misses.join("; ")})`}. Read with ${a.tools.length === 0 ? "nothing" : [...new Set(a.tools)].join(", ")}; ${(a.totalMs / 1000).toFixed(1)} s; US$${a.costUsd.toFixed(4)}.`);
      for (const card of a.cards) out.push(`- Card ${card.tool}: ${proposalWords(card.proposal) || "(no words)"}`);
      out.push("");
      out.push(a.text.trim() ? quoted(a.text) : "> (no words)");
      if (a.notice) out.push(`>\n> *${a.notice}*`);
      out.push("");
    }
  }
  return out.join("\n");
}
