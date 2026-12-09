/**
 * "How Rahat arranges your screens" (habits, capability 4; docs/habits.md,
 * decisions 10, 14 and 16; reached from My details): everything Rahat changed
 * on the person's screens, each with "Put it back"; every habit it noticed, in
 * words, each with "Forget this"; and the two exits kept apart, "Stop
 * changing my screens" and "Forget everything", with the way back from either.
 * During the person's first month the page says only that Rahat is learning.
 *
 * The words and the rules the page draws them by, kept pure so they are
 * tested without a database; the reads are app/[school]/me/habits/read.ts's
 * and the writes the functions of migration 20261101090000_habits.sql.
 */

import { becauseLine, WEEKDAYS } from "./quick-links";
import { isScreen, isSubjectKind, isUuid, type SubjectKind } from "./screens";

/** The two exits, as habit_arrangement holds them (kind 'exit'). */
export type Exit = "stop_changing" | "forget_everything";

/** Which exit is in force, from the person's exit rows in force: "Forget everything" holds the other too. */
export function exitInForce(keys: readonly string[]): Exit | null {
  if (keys.includes("forget_everything")) return "forget_everything";
  if (keys.includes("stop_changing")) return "stop_changing";
  return null;
}

/** A person's month: 20 days on which they opened Rahat (decision 7). */
export const MONTH_DAYS = 20;

/** Whether the person is still in their silent month: no summary yet, or fewer than 20 days in it. */
export function stillLearning(summary: { school_days: number } | null): boolean {
  return summary === null || summary.school_days < MONTH_DAYS;
}

/** One change Rahat made, as the page lists it. */
export type ChangeRow = { id: string; key: string; value: unknown; because: string | null; started_at: string };

/** What a change is about: a suggested page, the class chooser or the order of the list. */
export type ChangeTarget =
  | { slot: "link"; screen: string; subjectKind: SubjectKind | null; subjectId: string | null; hour: number | null; weekday: number | null }
  | { slot: "prefill" }
  | { slot: "order" };

const asRecord = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** The change a row records, or null for one Rahat does not draw. */
export function changeTarget(row: ChangeRow): ChangeTarget | null {
  const v = asRecord(row.value);
  if (v.slot === "prefill" || v.slot === "order") return { slot: v.slot };
  if (v.slot !== "link" || !isScreen(v.screen)) return null;
  const kind = v.subject_kind ?? null;
  const id = v.subject_id ?? null;
  const about =
    kind === null && id === null
      ? { subjectKind: null, subjectId: null }
      : isSubjectKind(kind) && isUuid(id)
        ? { subjectKind: kind, subjectId: id.toLowerCase() }
        : null;
  if (!about) return null;
  return {
    slot: "link",
    screen: v.screen,
    ...about,
    hour: typeof v.hour === "number" ? v.hour : null,
    weekday: typeof v.weekday === "number" ? v.weekday : null,
  };
}

/** "8 am", "1 pm", "12 pm": the hour as a person says it, in India. */
export function hourWords(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${hour < 12 ? "am" : "pm"}`;
}

/**
 * One habit, said as the person would: "Most days around 8 am, you open 8-B
 * register". A page Rahat cannot name for them now (a record no longer
 * theirs) is said in the past, without its name.
 */
export function habitWords(habit: { hour: number; weekday: number | null }, title: string | null): string {
  const when = habit.weekday !== null && habit.weekday >= 1 && habit.weekday <= 7 ? `Most ${WEEKDAYS[habit.weekday - 1]}` : "Most days";
  return `${when} around ${hourWords(habit.hour)}, ${title ? `you open ${title}` : HABITS_PAGE_COPY.unnamedHabit}`;
}

/** A change, said in one line, with why: the page's list of what Rahat changed. */
export function changeWords(target: ChangeTarget, title: string | null): { what: string; why: string } {
  switch (target.slot) {
    case "link":
      return {
        what: title ? `${title} in your Quick links` : HABITS_PAGE_COPY.unnamedLink,
        why: becauseLine(target.hour, target.weekday),
      };
    case "prefill":
      return {
        what: "\"Take attendance for another class\" opens on the class you usually take that weekday",
        why: "You take the same other class's register on some weekdays most weeks",
      };
    case "order":
      return {
        what: "\"Waiting for you\" puts work due the same day in the order you usually open it",
        why: "You usually open some pages earlier in the day than others",
      };
  }
}

/** The page's words. Plain, English only, and nothing about anyone but the person. */
export const HABITS_PAGE_COPY = {
  title: "How Rahat arranges your screens",
  back: "Back to My details",
  intro:
    "Rahat notices which pages you open and when, and puts your usual work within one tap. Nobody else sees this page: not the principal, not the admin.",
  learning: "Rahat is learning how you use it; nothing changes for about a month.",
  /** In place of the introduction for the school's admin, whose screens never change by themselves (audit F-254). */
  staysFixed:
    "As the school's admin, your screens stay as they are: Rahat never changes them by itself. Nobody else sees this page.",
  changes: {
    heading: "What Rahat changed for you",
    none: "Nothing yet.",
    putBack: "Put it back",
    putBackLabel: (what: string) => `Put it back: ${what}`,
  },
  habits: {
    heading: "What Rahat has noticed",
    hint: "Rahat records only which page you opened, when, and which class, child or application it was about. Never what you typed.",
    none: "Nothing yet.",
    forget: "Forget this",
    forgetLabel: (words: string) => `Forget this: ${words}`,
    forgotten: "Forgotten.",
  },
  exits: {
    heading: "Turn it off",
    offHeading: "Turned off",
    stop: "Stop changing my screens",
    stopHint: "Puts back everything Rahat changed and changes nothing more. Rahat keeps what it noticed, so you can turn it on again.",
    forget: "Forget everything",
    forgetHint: "Removes everything Rahat recorded about how you use it, and stops recording. The pages you pinned yourself stay.",
    forgetConfirm: "Forget everything Rahat noticed? This can't be undone.",
    cancel: "Cancel",
    stopped: "Rahat changes nothing on your screens. It still notices how you use it, so it can start again where it left off.",
    forgotAll: "Rahat has forgotten how you use it and records nothing. The pages you pinned yourself are still in your Quick links.",
    again: "Let Rahat arrange my screens again",
    againHint: "Rahat starts again. After \"Forget everything\" it learns from your next visit, with a new month.",
  },
  /** A suggested page Rahat cannot name for the person now; the side menu leaves it out. */
  unnamedLink: "A suggested page you can no longer open",
  unnamedHabit: "you opened a page you can no longer open",
  failed: "Couldn't change that. Try again.",
  /** The link on My details. */
  fromMyDetails: {
    heading: "How Rahat arranges your screens",
    hint: "What Rahat changed for you from how you use it, what it noticed, and how to turn it off.",
    open: "See how Rahat arranges your screens",
  },
  /** The one-time notice, the first time Rahat changes something for the person. */
  notice: {
    text: "Rahat has started arranging a few things for you, from how you use it. Each one says why, with \"Put it back\" beside it.",
    open: "See what changed",
    ok: "OK",
  },
} as const;
