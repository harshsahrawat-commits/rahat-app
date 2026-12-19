/**
 * "Before your last day" on a leaving member of staff's home page (L15 of
 * docs/leaving-plan.md, Part 5; the owner's answer 5 (a) of 29 November
 * 2026; check 5). From the day her last day is saved until the end of that
 * day, her home page lists only what she alone can finish: marks to enter,
 * remarks to write for each class's next parent-teacher meeting, even one
 * after her last day, as she works up to it (Harsh, 2 December 2026)
 * (for the classes she teaches, and as Class teacher her own remark on
 * each child of her Section), documents to sign, and the notices she sent that are still collecting answers: not withdrawn, with a
 * day to answer by that has not passed, as the admin's list before her last
 * day counts them (staff_leaving_stands(), migration 20261202160000;
 * compared on a real database in supabase/rls.integration.test.ts), and not
 * yet answered by every family that can answer. What someone else can
 * do once she has gone (an attendance register, report cards to issue or
 * that came back to her, which pass to her Section's next Class teacher,
 * substitutions, leave to decide, notices sent to her) stays in "Waiting for
 * you" only. Below the lines come her handover note boxes, one for each
 * part of her work (the staff handover package, L16b, plan check 1;
 * noteBoxes() in lib/leaving/handover-package.ts).
 *
 * While her last day is more than a week away, a short reminder follows the
 * lines: what waits on her today that colleagues would take on after she goes
 * (leave to decide, a request sent to her or a department's she is handling), which she can
 * still settle herself (#988 item 1; Harsh, 18 December 2026: "if a leaver
 * has a far-off last day and he or she still has some things to take care
 * of, Rahat should remind them", short, simple and direct). Nearer the day
 * these stay in "Waiting for you" only, as before.
 *
 * Most lines are her own "Waiting for you" items, picked by kind, so the two
 * lists never disagree; the remarks and the notices are read for it
 * (app/[school]/before-last-day-read.ts).
 *
 * Pure: no Supabase, no React.
 */

import type { CalendarDay } from "@/lib/calendar/days";
import { dayWithWeekday } from "@/lib/school/dates";
import { farLastDay } from "@/lib/school/leaving-stands";
import type { WaitingItem } from "@/lib/waiting/items";
import type { NoteBox } from "@/lib/leaving/handover-package";

export const BEFORE_WORDS = {
  heading: "Before your last day",
  intro: (day: string) => `Your last day is ${day}. These are the things only you can finish before then; the rest passes to colleagues or the admin after your last day.`,
  none: "Nothing only you can finish is waiting. Thank you.",
  settle: "Your last day is coming. Please settle these before you leave.",
  remarks: (group: string) => `Write your remarks for ${group}`,
  yourClass: (section: string) => `${section}, your Class`,
  remarksDetail: (without: number, children: number, ptm: string) =>
    `${without} of ${children} ${children === 1 ? "child" : "children"} still without your remark · PTM on ${ptm}`,
  writeRemarks: "Write remarks",
  answers: (title: string) => `Answers still coming in: ${title}`,
  answersDetail: (answered: number, recipients: number, dueOn: string) => `${answered} of ${recipients} answered · Due by ${dueOn}`,
  openNotice: "Open notice",
} as const;

const W = BEFORE_WORDS;

/**
 * A class she writes remarks for, with how many of its children have no open remark of hers: a group she teaches
 * (kind "group", the default), or a Section she is Class teacher of, where her remark is about the child as a whole.
 */
export type RemarkGroup = { groupId: string; kind?: "group" | "section"; label: string; classLevelIds: readonly string[]; without: number; children: number };

/** A notice she sent here, as sent_notices() returns it. */
export type SentNotice = {
  noticeId: string;
  title: string;
  audienceLabel: string;
  sentAt: string;
  dueOn: string | null;
  asksReply: boolean;
  withdrawn: boolean;
  replyCount: number;
  doneCount: number;
  recipientCount: number;
  /** Of them, the families with no parent on Rahat, who cannot answer. */
  noSignInCount: number;
};

export type BeforeInput = {
  slug: string;
  /** Today in India. */
  today: string;
  /** Her last day, or null while none is saved. */
  leftOn: string | null;
  /** Her "Waiting for you" items. */
  waiting: readonly WaitingItem[];
  remarkGroups: readonly RemarkGroup[];
  /** The school's calendar days, every session's. */
  calendarDays: readonly CalendarDay[];
  notices: readonly SentNotice[];
  /** Her handover note boxes, one per part of her work; none when she has no part to hand over. */
  notes?: readonly NoteBox[];
};

export type BeforeLine = { key: string; what: string; detail: string | null; href: string; action: string };

export type BeforeView = {
  heading: string;
  intro: string;
  lines: BeforeLine[];
  none: string | null;
  notes: NoteBox[];
  /** The reminder above `settle`, or null when there is nothing to settle or the last day is a week away or nearer. */
  settleLine: string | null;
  /** What waits on her today that she can settle before she goes (#988 item 1). */
  settle: BeforeLine[];
};

/** Her own work from "Waiting for you", in the order the section lists it. */
const OWN_WORK: readonly RegExp[] = [/^marks:[^:]+$/, /^signing:[^:]+:sign$/];

/**
 * What waits on her today that colleagues take on after she goes, which she may settle first, as the admin's list
 * counts it (staff_leaving_stands()'s 'leave', 'request' and 'handling'): leave she decides, and a request sent to
 * her or a department's she is handling (passesOn). Not one of her own whose answer came back, a department's that
 * nobody is handling, or late work that reached her only as the person above.
 */
const settles = (i: WaitingItem) => /^leave:[^:]+$/.test(i.key) || (/^request:[^:]+$/.test(i.key) && i.passesOn === true);

/** Whether the section shows: from the day her last day is saved, up to and including that day. */
export function showsBeforeLastDay(leftOn: string | null, today: string): leftOn is string {
  return leftOn !== null && today <= leftOn;
}

/**
 * The parent-teacher meetings her remarks are asked for, the soonest first: every one not yet over (a meeting under
 * way today still counts, as nextMeeting() in app/[school]/classes/section-remarks.ts counts it, because the Class
 * teacher shares the remarks after it). One after her last day counts too: she works up to her last day, and the
 * remarks she writes stay open for that meeting (Harsh, 2 December 2026).
 */
export function remarkMeetings(days: readonly CalendarDay[], today: string): CalendarDay[] {
  return days.filter((d) => d.kind === "ptm" && d.endsOn >= today).sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn));
}

/** The meeting a class's remarks are for: the soonest of these meetings for its Class, or for the whole school. */
export function meetingFor(ptms: readonly CalendarDay[], classLevelIds: readonly string[]): CalendarDay | undefined {
  return ptms.find((d) => d.wholeSchool || d.classLevelIds.some((c) => classLevelIds.includes(c)));
}

export function beforeLastDay(input: BeforeInput): BeforeView | null {
  const { slug, today, leftOn } = input;
  if (!showsBeforeLastDay(leftOn, today)) return null;

  const own = (pattern: RegExp): BeforeLine[] =>
    input.waiting.filter((i) => pattern.test(i.key)).map((i) => ({ key: i.key, what: i.what, detail: i.detail, href: i.href, action: i.action }));

  // Remarks are written for a parent-teacher meeting: hers are asked for the next PTM of the class's Class not yet over.
  const ptms = remarkMeetings(input.calendarDays, today);
  const remarks = input.remarkGroups.flatMap((g): BeforeLine[] => {
    if (g.without <= 0) return [];
    const ptm = meetingFor(ptms, g.classLevelIds);
    if (!ptm) return [];
    const on = ptm.startsOn;
    return [
      {
        key: `remarks:${g.groupId}`,
        what: W.remarks(g.label),
        detail: W.remarksDetail(g.without, g.children, dayWithWeekday(on) ?? on),
        href: `/${slug}/remarks/${g.kind === "section" ? "sections" : "groups"}/${g.groupId}`,
        action: W.writeRemarks,
      },
    ];
  });

  // Her notices still collecting answers (a reply, or Done), until their day to answer by, while someone has not answered.
  const notices = input.notices.flatMap((n): BeforeLine[] => {
    if (n.withdrawn || n.dueOn === null || n.dueOn < today) return [];
    const answered = n.asksReply ? n.replyCount : n.doneCount;
    // A family with no parent on Rahat cannot answer, so it never holds the line.
    if (answered >= n.recipientCount - n.noSignInCount) return [];
    return [
      {
        key: `notice-answers:${n.noticeId}`,
        what: W.answers(n.title),
        detail: W.answersDetail(answered, n.recipientCount, dayWithWeekday(n.dueOn) ?? n.dueOn),
        href: `/${slug}/notices/${n.noticeId}`,
        action: W.openNotice,
      },
    ];
  });

  const [marks, signing] = OWN_WORK.map(own);
  const lines = [...marks!, ...remarks, ...signing!, ...notices];
  const notes = [...(input.notes ?? [])];
  const settle = farLastDay(leftOn, today)
    ? input.waiting
        .filter(settles)
        .map((i) => ({ key: i.key, what: i.what, detail: i.detail, href: i.href, action: i.action }))
    : [];
  return {
    heading: W.heading,
    intro: W.intro(dayWithWeekday(leftOn) ?? leftOn),
    lines,
    // "Nothing ... is waiting" only when the section holds nothing at all: the note boxes are work only she can do.
    none: lines.length === 0 && notes.length === 0 && settle.length === 0 ? W.none : null,
    notes,
    settleLine: settle.length > 0 ? W.settle : null,
    settle,
  };
}
