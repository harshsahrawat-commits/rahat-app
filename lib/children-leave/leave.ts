/**
 * A child's leave, told by a parent ahead of the day or on it
 * (docs/children-leave.md; the owner's decision 6 of 17 November 2026: "the
 * parents should be able to inform the school about a leave through the
 * Rahat app, or even let the school know on the same day as the leave").
 * Nobody approves it. The words and the rules every screen shares, kept pure
 * so a test reads them without a database: the parent's page, the child's
 * page for staff, the Class teacher's "For your information" and Your Class.
 *
 * The database holds every rule (tell_child_leave(), give_child_leave_reason()
 * and withdraw_child_leave(), migration 20261122060000); the checks here come
 * first so a refusal arrives in plain words, and its hints are put into
 * words here. The owner's answers of 22 November 2026: a leave told ahead
 * needs its reason, one told on its first day may give it later, and Rahat
 * sets no limit of its own on how far ahead or how long.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { isValidISODate } from "@/lib/dates";
import { ABSENCE_REASONS, ABSENCE_WORDS, ABSENCE_WORDS_MAX, type AbsenceReason } from "@/lib/requests/absence";
import { dayInWords, dayNoYearInWords } from "@/lib/school/dates";

/** The reasons are the absence notes' four (lib/requests/absence.ts). */
export const LEAVE_REASONS = ABSENCE_REASONS;
export type LeaveReason = AbsenceReason;

export function isLeaveReason(value: unknown): value is LeaveReason {
  return typeof value === "string" && (LEAVE_REASONS as readonly string[]).includes(value);
}

/** The longest words that go with a leave: what an absence note holds. */
export const LEAVE_WORDS_MAX = ABSENCE_WORDS_MAX;

export type LeaveSide = "family" | "school";

/** One leave, as a screen reads it. */
export type ChildLeave = {
  id: string;
  startsOn: string;
  /** The last day in fact away: sooner than first told when the child came back early. */
  endsOn: string;
  /** The last day first told, when the child came back early; else null. */
  endsOnWas: string | null;
  /** Null while the reason is still to come: only a leave told on its first day may wait for it. */
  reason: LeaveReason | null;
  /** The teller's own words. A parent never reads the words a member of staff wrote. */
  note: string | null;
  /** Set when the reason came after the telling. */
  reasonGivenAt: string | null;
  reasonGivenSource: LeaveSide | null;
  reasonGivenByName: string | null;
  /** The words given with a reason that came later. A parent never reads a member of staff's. */
  reasonNote: string | null;
  /** Who told the school: a parent, or a member of staff for a parent who phoned. */
  source: LeaveSide;
  toldByName: string;
  /** Whether the person reading told it. */
  toldByMe: boolean;
  toldAt: string;
  /** Set when the whole leave was taken back. */
  withdrawnAt: string | null;
  shortenedAt: string | null;
  takenBackSource: LeaveSide | null;
  takenBackByName: string | null;
};

/** "Unwell", "Family matter", "Travelling", "Other". */
export const REASON_WORDS: Record<LeaveReason, string> = ABSENCE_WORDS.parent.reasons;

/**
 * The days in words: "20 November", "20 to 22 November", "28 November to 2
 * December", and with the years when the leave crosses one. Falls back to the
 * stored text for anything that is not a real day.
 */
export function leaveDays(startsOn: string, endsOn: string): string {
  const first = dayNoYearInWords(startsOn);
  const last = dayNoYearInWords(endsOn);
  if (!first || !last) return startsOn === endsOn ? startsOn : `${startsOn} to ${endsOn}`;
  if (startsOn === endsOn) return first;
  if (startsOn.slice(0, 4) !== endsOn.slice(0, 4)) return `${dayInWords(startsOn)} to ${dayInWords(endsOn)}`;
  if (startsOn.slice(0, 7) === endsOn.slice(0, 7)) return `${Number(startsOn.slice(8, 10))} to ${last}`;
  return `${first} to ${last}`;
}

/** Where a leave stands today. */
export type LeaveStanding = "taken_back" | "coming" | "now" | "over";

export function leaveStanding(leave: Pick<ChildLeave, "startsOn" | "endsOn" | "withdrawnAt">, today: string): LeaveStanding {
  if (leave.withdrawnAt !== null) return "taken_back";
  if (leave.startsOn > today) return "coming";
  return leave.endsOn < today ? "over" : "now";
}

/** Whether the leave keeps the child away on the day. */
export function awayOn(leave: Pick<ChildLeave, "startsOn" | "endsOn" | "withdrawnAt">, day: string): boolean {
  return leave.withdrawnAt === null && leave.startsOn <= day && day <= leave.endsOn;
}

/**
 * What taking it back does today, as withdraw_child_leave() decides it: the
 * whole leave while it has not begun (or begins today), only the days still
 * to come once it has, and nothing once it is over or taken back.
 */
export function takeBackKind(leave: Pick<ChildLeave, "startsOn" | "endsOn" | "withdrawnAt">, today: string): "whole" | "back" | null {
  if (leave.withdrawnAt !== null || leave.endsOn < today) return null;
  return leave.startsOn >= today ? "whole" : "back";
}

/** The database's hints, as the screens name them. */
export type LeaveHint =
  | "child_leave_not_yours"
  | "child_leave_key"
  | "child_leave_child"
  | "child_leave_when"
  | "child_leave_year"
  | "child_leave_reason"
  | "child_leave_note"
  | "child_leave_say_why"
  | "child_leave_not_at_school"
  | "child_leave_overlap"
  | "child_leave_unknown"
  | "child_leave_over"
  | "child_leave_back_on"
  | "child_leave_reason_given"
  | "child_leave_taken_back";

export type LeaveField = "startsOn" | "endsOn" | "reason" | "words";

/** The field a refusal is about, for the form to mark; null when it is about the whole telling. */
export function fieldOf(hint: LeaveHint): LeaveField | null {
  switch (hint) {
    case "child_leave_when":
      return "startsOn";
    case "child_leave_year":
      return "endsOn";
    case "child_leave_reason":
      return "reason";
    case "child_leave_note":
    case "child_leave_say_why":
      return "words";
    case "child_leave_not_at_school":
    case "child_leave_overlap":
      return "startsOn";
    default:
      return null;
  }
}

export type LeaveTelling = { startsOn: string; endsOn: string; reason: LeaveReason | null; words: string | null };

/** Whether a leave starting on this day may be told before its reason: only one that starts today. */
export const reasonMayFollow = (startsOn: string, today: string) => startsOn === today;

/**
 * A telling as typed, checked before the database is asked: the days (from
 * today on, the last not before the first), the reason (needed unless the
 * leave starts today) and the words ("Other" needs a few, up to 500
 * characters). Whether the days fall inside the school year, the child is on
 * the roll and no other leave touches them is the database's to say. The
 * hint of what is wrong, or the telling with its words trimmed.
 */
export function checkTelling(
  input: { startsOn: unknown; endsOn: unknown; reason: unknown; words: unknown },
  today: string,
): { ok: true; telling: LeaveTelling } | { ok: false; hint: LeaveHint; field: LeaveField | null } {
  const { startsOn, endsOn, reason } = input;
  const no = (hint: LeaveHint, field: LeaveField | null = fieldOf(hint)) => ({ ok: false as const, hint, field });
  // The first day is checked first; a first day that is right leaves the last day as the one to mark.
  if (typeof startsOn !== "string" || !isValidISODate(startsOn) || startsOn < today) {
    return no("child_leave_when", "startsOn");
  }
  if (typeof endsOn !== "string" || !isValidISODate(endsOn) || endsOn < startsOn) {
    return no("child_leave_when", "endsOn");
  }
  const none = reason === null || reason === undefined || reason === "";
  if (none ? !reasonMayFollow(startsOn, today) : !isLeaveReason(reason)) return no("child_leave_reason");
  const words = typeof input.words === "string" ? input.words.trim() : "";
  if (words.length > LEAVE_WORDS_MAX) return no("child_leave_note");
  if (reason === "other" && !words) return no("child_leave_say_why");
  return { ok: true, telling: { startsOn, endsOn, reason: none ? null : (reason as LeaveReason), words: words || null } };
}

/**
 * A reason given after the telling, checked before the database is asked:
 * one of the four, and the words ("Other" needs a few, up to 500
 * characters). The hint of what is wrong, or the reason with its words
 * trimmed.
 */
export function checkReason(input: { reason: unknown; words: unknown }): { ok: true; reason: LeaveReason; words: string | null } | { ok: false; hint: LeaveHint; field: LeaveField | null } {
  const no = (hint: LeaveHint) => ({ ok: false as const, hint, field: fieldOf(hint) });
  if (!isLeaveReason(input.reason)) return no("child_leave_reason");
  const words = typeof input.words === "string" ? input.words.trim() : "";
  if (words.length > LEAVE_WORDS_MAX) return no("child_leave_note");
  if (input.reason === "other" && !words) return no("child_leave_say_why");
  return { ok: true, reason: input.reason, words: words || null };
}

const R = (child: string, Child = child) => ({
  child_leave_not_yours: `You can't tell the school about a leave for ${child}.`,
  child_leave_key: "Something went wrong. Reload the page and try again.",
  child_leave_child: "That child isn't on the school's roll.",
  child_leave_when: "Choose days from today on, with the last day on or after the first.",
  child_leave_year: "Choose days inside this school year. A leave after it is told once the school has set the next year up.",
  child_leave_reason: "Choose a reason. Only a leave that starts today can have its reason told later.",
  child_leave_note: `Keep it to ${LEAVE_WORDS_MAX} characters.`,
  child_leave_say_why: `Say why, in up to ${LEAVE_WORDS_MAX} characters.`,
  child_leave_not_at_school: `${Child} isn't on the school's roll for all of those days.`,
  child_leave_overlap: `The school already holds a leave for ${child} on some of those days. Take that one back first, or choose other days.`,
  child_leave_unknown: "That leave isn't there any more.",
  child_leave_over: "That leave is over, so there's nothing to take back.",
  child_leave_back_on: "Choose a day from today to the leave's last day.",
  child_leave_reason_given: `The school already has the reason for ${child}'s leave.`,
  child_leave_taken_back: "That leave was taken back, so it needs no reason.",
}) satisfies Record<LeaveHint, string>;

/** Whether a database hint is one of the leave's. */
export function isLeaveHint(hint: unknown): hint is LeaveHint {
  return typeof hint === "string" && hint in R("");
}

/** A refusal in words, naming the child by first name. */
export function leaveRefusal(hint: LeaveHint, child: string): string {
  return R(child || "the child", child || "The child")[hint];
}

/** The words every screen of a child's leave shares. */
export const CHILD_LEAVE_WORDS = {
  heading: "Leave",
  away: (days: string) => `Away ${days}`,
  /** A leave cut short: "Back from 22 November (first told to 24 November)". */
  backFrom: (day: string, was: string) => `Back from ${day} (first told to ${was})`,
  takenBack: (who: string) => `Taken back by ${who}`,
  you: "you",
  toldBy: (who: string) => `Told by ${who}`,
  /** For a parent, a leave the school recorded: who did, never their words. */
  recordedBySchool: (who: string) => `Recorded by the school (${who})`,
  /** For staff, a leave a colleague recorded for a parent who phoned. */
  recordedBy: (who: string) => `Recorded by ${who}`,
  standing: { coming: "Coming up", now: "Away now", over: "Over", taken_back: "Taken back" } satisfies Record<LeaveStanding, string>,
  startsOn: "First day",
  endsOn: "Last day",
  oneDayHint: "For one day, leave both on the same day.",
  reason: "Reason",
  /** A leave told on its first day whose reason is still to come. */
  reasonLater: "Reason not given yet",
  reasonGivenBy: (who: string) => `Reason given later by ${who}`,
  giveReason: "Give reason",
  words: "Note",
  wordsOther: "Why",
  wordsHint: (max: number) => `Optional. Up to ${max} characters.`,
  wordsOtherHint: (max: number) => `Up to ${max} characters.`,
  cancel: "Cancel",
  working: "One moment…",
  /** The teller's own words, set apart from Rahat's. */
  quoted: (text: string) => `“${text}”`,
  /** The parent's page: the child's own page, above the register. */
  parent: {
    intro: (child: string) => `Tell the school ahead when ${child} will be away, or on the day itself. Nobody needs to approve it.`,
    /** After the child's last day: only the leaves still waiting for their reason are left. */
    introAfterLastDay: (child: string) => `${child}'s last day has passed. Give the reason for the days ${child} was away.`,
    open: "Tell school",
    /** Said aloud only: it starts with the visible words and names the child. */
    openAria: (child: string) => `Tell school: ${child} will be away`,
    openHint: null as string | null,
    submit: "Tell school",
    done: (child: string, days: string) => `The school knows ${child} will be away ${days}.`,
    none: (child: string) => `No leave told for ${child}.`,
    /** When only earlier leave exists, listed below. */
    noneNow: (child: string) => `No leave coming up for ${child}.`,
    wordsHint: (max: number) => `Optional. The school reads it. Up to ${max} characters.`,
    wordsOtherHint: (max: number) => `The school reads it. Up to ${max} characters.`,
    /** Under the reasons, while the first day is today. */
    reasonTodayHint: "Not sure yet? Leave it for now and tell the school why later.",
    gaveReason: (child: string) => `The school knows why ${child} is away.`,
    /** The parent's "Waiting for you", until the reason is given. */
    whyWaiting: (child: string) => `Tell the school why ${child} is away`,
    takeBack: "Take back",
    takeBackSure: (child: string, days: string) => `Take back ${child}'s leave of ${days}? The school will expect ${child} on those days.`,
    takeBackYes: "Take back",
    tookBack: "Taken back. The school has been told.",
    isBack: "Back today",
    isBackAria: (child: string) => `Back today: ${child} is back`,
    isBackSure: (child: string, day: string) => `Tell the school ${child} is back from ${day}? The days already gone stay as they were told.`,
    isBackYes: "Back today",
    saidBack: (child: string) => `The school knows ${child} is back.`,
    earlier: "Earlier leave",
    failed: "Couldn't load right now. Try again in a moment.",
    notYours: "That child isn't on your list.",
  },
  /** The child's page for staff: the Class teacher, the office and the admin record a leave a parent phoned in. */
  staff: {
    intro: (child: string) => `Leave ${child}'s family told the school about, and leave recorded here for a parent who phoned. Nobody approves it.`,
    readOnly: (child: string) => `Leave ${child}'s family told the school about. Nobody approves it.`,
    open: "Record leave",
    /** Said aloud only: it starts with the visible words and names the child. */
    openAria: (child: string) => `Record leave for ${child}`,
    openHint: "For a parent who phoned or sent word." as string | null,
    submit: "Record leave",
    done: (child: string, days: string) => `Recorded: ${child} will be away ${days}.`,
    none: (child: string) => `No leave told for ${child}.`,
    /** When only earlier leave exists, listed below. */
    noneNow: (child: string) => `No leave coming up for ${child}.`,
    wordsHint: (max: number) => `Optional. Only the school reads it, never the family. Up to ${max} characters.`,
    wordsOtherHint: (max: number) => `Only the school reads it, never the family. Up to ${max} characters.`,
    /** For a member of staff who is also the child's parent: the database saves their telling as the family's. */
    ownChild: (child: string) => `You're ${child}'s parent, so this is saved as told by the family.`,
    ownWordsHint: (max: number) => `Optional. The school and the family read it. Up to ${max} characters.`,
    ownWordsOtherHint: (max: number) => `The school and the family read it. Up to ${max} characters.`,
    reasonTodayHint: "For a leave that starts today, the reason can follow.",
    gaveReason: "Reason recorded.",
    takeBack: "Take back",
    takeBackSure: (child: string, days: string) => `Take back ${child}'s leave of ${days}? The family sees that the school took it back.`,
    takeBackYes: "Take back",
    tookBack: "Taken back.",
    isBack: "Back today",
    isBackAria: (child: string) => `Back today: ${child} is back`,
    isBackSure: (child: string, day: string) => `Record that ${child} is back from ${day}? The days already gone stay as they were told.`,
    isBackYes: "Back today",
    saidBack: (child: string) => `Recorded: ${child} is back.`,
    earlier: "Earlier leave",
    signIn: "Sign in again.",
    notAllowed: "Recording a leave is for the child's Class teacher, the office and the admin.",
    tryAgain: "Couldn't save right now. Try again in a moment.",
  },
} as const;

const W = CHILD_LEAVE_WORDS;

/** Who told it, as the reader sees it: "Told by you", "Told by Sunita Mehta", "Recorded by the school (Ritu Sharma)". */
export function toldLine(leave: Pick<ChildLeave, "source" | "toldByName" | "toldByMe">, reader: LeaveSide): string {
  if (leave.source === "family") return W.toldBy(leave.toldByMe ? W.you : leave.toldByName);
  if (leave.toldByMe) return W.recordedBy(W.you);
  return reader === "family" ? W.recordedBySchool(leave.toldByName) : W.recordedBy(leave.toldByName);
}

/** The reason in words, or "Reason not given yet". */
export const reasonWords = (reason: LeaveReason | null) => (reason === null ? W.reasonLater : REASON_WORDS[reason]);

/** A leave in two lines: "Away 20 to 22 November", then the reason, who told it, who gave the reason later and how it ended early. */
export function leaveLines(
  // The staff side knows by the sign-in when the reader gave the reason or took the leave back, and says "you" then, as it does for who told it (#965).
  leave: ChildLeave & { reasonGivenByMe?: boolean; takenBackByMe?: boolean },
  reader: LeaveSide,
): { what: string; detail: string[] } {
  const detail = [reasonWords(leave.reason), toldLine(leave, reader)];
  if (leave.reasonGivenAt !== null) detail.push(W.reasonGivenBy(leave.reasonGivenByMe ? W.you : reasonGivenBy(leave, reader)));
  if (leave.withdrawnAt !== null) {
    detail.push(W.takenBack(leave.takenBackByMe ? W.you : takenBackBy(leave, reader)));
  } else if (leave.endsOnWas !== null) {
    const back = addDays(leave.endsOn, 1);
    detail.push(W.backFrom(dayNoYearInWords(back) ?? back, dayNoYearInWords(leave.endsOnWas) ?? leave.endsOnWas));
  }
  return { what: W.away(leaveDays(leave.startsOn, leave.endsOn)), detail };
}

/** Who took it back or said the child is back, by name; a parent reads "the school (Ritu Sharma)" for a member of staff. */
export function takenBackBy(leave: Pick<ChildLeave, "takenBackSource" | "takenBackByName">, reader: LeaveSide): string {
  const name = leave.takenBackByName?.trim() ?? "";
  if (leave.takenBackSource === "school" && reader === "family") return name ? `the school (${name})` : "the school";
  return name || (leave.takenBackSource === "school" ? "the school" : "the family");
}

/** Who gave the reason later, by name; a parent reads "the school (Ritu Sharma)" for a member of staff. */
export function reasonGivenBy(leave: Pick<ChildLeave, "reasonGivenSource" | "reasonGivenByName">, reader: LeaveSide): string {
  const name = leave.reasonGivenByName?.trim() ?? "";
  if (leave.reasonGivenSource === "school" && reader === "family") return name ? `the school (${name})` : "the school";
  return name || (leave.reasonGivenSource === "school" ? "the school" : "the family");
}

/** Whether a leave still waits for its reason: told without one, and not taken back. */
export const waitsForReason = (leave: Pick<ChildLeave, "reason" | "withdrawnAt">) => leave.reason === null && leave.withdrawnAt === null;

/**
 * The leaves that stay on a child's page after his last day: those still
 * waiting for their reason, so the family can give it, and "Tell the school
 * why Aarav is away" in their Waiting for you can be cleared, for the school's days (90 by default)
 * they read his page (docs/leaving-plan.md, Part 8: what is open stays open).
 * Nothing new is told and nothing is taken back then.
 */
export function leavesAfterLastDay<T extends Pick<ChildLeave, "reason" | "withdrawnAt">>(leaves: readonly T[]): T[] {
  return leaves.filter(waitsForReason);
}

/**
 * The leaves in the order a list shows them: those still standing by their
 * first day, the soonest first, then the rest, the newest first. A leave
 * still waiting for its reason stands even once it is over, so "Give the
 * reason" stays in view.
 */
export function leavesInOrder<T extends Pick<ChildLeave, "startsOn" | "endsOn" | "withdrawnAt" | "toldAt" | "reason">>(leaves: readonly T[], today: string): { standing: T[]; earlier: T[] } {
  const live = (l: T) => l.withdrawnAt === null && (l.endsOn >= today || l.reason === null);
  return {
    standing: leaves.filter(live).sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.toldAt.localeCompare(b.toldAt)),
    earlier: leaves.filter((l) => !live(l)).sort((a, b) => b.startsOn.localeCompare(a.startsOn) || b.toldAt.localeCompare(a.toldAt)),
  };
}
