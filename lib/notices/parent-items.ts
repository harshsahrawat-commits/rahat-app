/**
 * Notices as a parent receives them (docs/build-plan.md, decisions 6 and 6a;
 * the owner's answers of 29 October 2026), for every child they have
 * confirmed, across every school:
 *   - a notice that needs the family (Urgent, or "Needs them") is in
 *     "Waiting for you" and the bell, an urgent one pinned on top. With a
 *     deadline it stays until a parent presses Done on it, and enters the bell
 *     its "about how many days" before the deadline, or two days before
 *     without them. With no deadline there is nothing to press on it: it is in
 *     the bell from the day it was sent, with a quiet Clear beside "Read
 *     notice", and stays in each parent's own list until that parent clears it
 *     (Harsh, 22 December 2026, in place of "I know"), alone or with Clear
 *     all (lib/waiting/clear-all.ts). Opening it stores nothing: Rahat records
 *     nothing about when a parent looks at things (audit F-076);
 *   - a notice for information is in "For your information" for 30 days, or
 *     until they clear it.
 * The first press of Done counts for the family (migration 20261029180000,
 * mark_notice_done()). A notice that asked the family for a reply (one
 * child's parents only) carries "Reply" instead: the first reply counts for
 * the family, and once replies close without one it leaves the list. A notice that reached two of the family's children is
 * one item, for both, so a parent reads it once; each child's page shows it.
 * A withdrawn notice leaves every list. One its sender reminded the families
 * about (lib/notices/reminder.ts, migration 20261111010000) enters the bell
 * from the day of the reminder, with "Reminded on 12 Nov 2026" on its card.
 * One its sender closed after its deadline (should-have a46,
 * lib/notices/closing.ts) needs nothing more from the family: it leaves
 * "Waiting for you" and the bell, and takes no Done or reply, its words kept.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import { REPLY_LIMIT } from "@/lib/notices/compose";
import { REMINDER_WORDS, remindedStartsBefore } from "@/lib/notices/reminder";
import { INFO_COPY, INFO_DAYS, type InfoItem } from "@/lib/waiting/information";
import { BELL_DAYS, type WaitingItem } from "@/lib/waiting/items";

/** One row of parent_notices(): a notice and one of the parent's children it reached. */
export type ParentNoticeRow = {
  notice_id: string;
  school_id: string;
  student_id: string;
  audience_label: string;
  sender_name: string;
  title: string;
  body: string | null;
  sent_at: string;
  due_on: string | null;
  lead_days: number | null;
  level: string;
  asks_reply: boolean;
  replies_close_on: string | null;
  withdrawn_at: string | null;
  done_at: string | null;
  reply_text: string | null;
  replied_at: string | null;
  /** When its sender reminded the families not done, once (migration 20261111010000). */
  reminded_at: string | null;
  /** Who withdrew it (migration 20261202170000, #1149); null when its sender did before Rahat kept it. */
  withdrawn_by_name?: string | null;
  /** When it was closed past its deadline, and by whom (migration 20261223050000, should-have a46). */
  closed_at?: string | null;
  closed_by_name?: string | null;
};

/** Which children and school an item is about: the first child, and every one it reached. */
export type NoticeWhose = { studentId: string; studentIds: string[]; schoolId: string };

/** One notice as the family has it: its rows for each child folded into one. */
export type FamilyNotice = {
  id: string;
  schoolId: string;
  title: string;
  /** Null once it is withdrawn. */
  body: string | null;
  senderName: string;
  audienceLabel: string;
  sentAt: string;
  dueOn: string | null;
  leadDays: number | null;
  level: "urgent" | "waiting" | "information";
  withdrawnAt: string | null;
  /** Who withdrew it, when Rahat kept that (#1149); else null, and its sender did. */
  withdrawnByName: string | null;
  /** The children it reached, by name, in the family's order. */
  children: { id: string; name: string }[];
  /** When a parent pressed Done, once every child's row is marked; else null. */
  doneAt: string | null;
  /** The parent asking cleared it from their own list; set only where that was read (./cleared.ts), and never for a notice Clear is not on. */
  cleared?: true;
  /** It asked the family for a reply. */
  asksReply: boolean;
  /** The last day to reply, YYYY-MM-DD in India, when it asked for one. */
  repliesCloseOn: string | null;
  /** The family's reply, once a parent sent it. */
  reply: { text: string; at: string } | null;
  /** When its sender reminded the families who hadn't done it, or null. */
  remindedAt: string | null;
  /** When its sender closed it past its deadline (should-have a46), or null. */
  closedAt: string | null;
  /** Who closed it, by name that day; null while it is open. */
  closedByName: string | null;
};

/**
 * Whether the family's Notices page marks it as waiting: by the same rule as
 * "Waiting for you" (needsFamily) and, for one Clear is on, only while that
 * list still holds it, so clearing it in the bell takes the mark off the page
 * behind it at once. `waiting`: the keys in the parent's list, or null while
 * it isn't known.
 */
export const marksWaiting = (n: FamilyNotice, today: string, waiting: ReadonlySet<string> | null) =>
  needsFamily(n, today) && (waiting === null || !leavesByClear(n) || waiting.has(noticeKey(n.id)));

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export const PARENT_NOTICE_COPY = {
  action: "Read notice",
  /** The card's button on a notice that asked the family for a reply. */
  reply: "Reply",
  /** "From Ritu Sharma · For Aarav Sharma and Riya Sharma". */
  detail: (sender: string, names: string[]) => `From ${sender} · For ${joinNames(names)}`,
  lead: (n: number) => `About ${days(n)} of work`,
  /** The notice's own page (app/parent/ParentNotice.tsx). */
  page: {
    back: "Home",
    /** "From Ritu Sharma, to Parents of 4-A · 29 October 2026 at 2:30 pm". */
    from: (sender: string, to: string, when: string) => `From ${sender}, to ${to} · ${when}`,
    for: (names: string[]) => `For ${joinNames(names)}`,
    due: (day: string) => `Deadline: ${day}`,
    dueWithLead: (day: string, lead: number) => `Deadline: ${day}, about ${days(lead)} of work`,
    noText: "No text beyond the title.",
    aside: "What it asks of you",
    levels: {
      urgent: "Urgent",
      waiting: "Needs you",
      information: "For information",
    } satisfies Record<FamilyNotice["level"], string>,
    done: "Done",
    saving: "Saving…",
    doneHint: "Press Done once you've done what it asks. It counts for your whole family.",
    doneOn: (day: string) => `Done on ${day}.`,
    withdrawn: (name: string, day: string) => `Withdrawn by ${name} on ${day}. Its text is no longer shown.`,
    replyLabel: "Your reply",
    replyHint: (sender: string, day: string) =>
      `It goes to ${sender}. The first reply counts for your family. Replies close on ${day}.`,
    replyCount: (used: number) => `${used.toLocaleString("en-IN")} of ${REPLY_LIMIT.toLocaleString("en-IN")} characters`,
    send: "Send reply",
    sending: "Sending…",
    repliedOn: (when: string) => `Your family replied on ${when}.`,
    closed: (day: string) => `Replies closed on ${day}.`,
    empty: "Write your reply first.",
    tooLong: `A reply can be up to ${REPLY_LIMIT.toLocaleString("en-IN")} characters.`,
  },
} as const;

/** "Aarav", "Aarav and Riya", "Aarav, Riya and Kabir". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const LEVELS = new Set(["urgent", "waiting", "information"]);

/**
 * The family's notices, one each, newest first: each notice's rows for every
 * child it reached folded together, the children named in the family's
 * order (`names`; a child not among them is left out). `cleared`: the keys
 * the parent asking cleared from their own list (./cleared.ts).
 */
export function familyNotices(rows: readonly ParentNoticeRow[], names: ReadonlyMap<string, string>, cleared: ReadonlySet<string> = new Set()): FamilyNotice[] {
  const order = [...names.keys()];
  const byNotice = new Map<string, ParentNoticeRow[]>();
  for (const r of rows) {
    if (!names.has(r.student_id)) continue;
    byNotice.set(r.notice_id, [...(byNotice.get(r.notice_id) ?? []), r]);
  }
  return [...byNotice.values()]
    .map((own): FamilyNotice => {
      const first = own[0]!;
      const children = [...own]
        .sort((a, b) => order.indexOf(a.student_id) - order.indexOf(b.student_id))
        .map((r) => ({ id: r.student_id, name: names.get(r.student_id)! }));
      const done = own.every((r) => r.done_at !== null) ? own.map((r) => r.done_at!).sort()[0]! : null;
      const replied = own.filter((r) => r.reply_text !== null && r.replied_at !== null).sort((a, b) => a.replied_at!.localeCompare(b.replied_at!))[0];
      return {
        id: first.notice_id,
        schoolId: first.school_id,
        title: first.title,
        body: first.withdrawn_at ? null : first.body,
        senderName: first.sender_name,
        audienceLabel: first.audience_label,
        sentAt: first.sent_at,
        dueOn: first.due_on,
        leadDays: first.lead_days,
        level: (LEVELS.has(first.level) ? first.level : "information") as FamilyNotice["level"],
        withdrawnAt: first.withdrawn_at,
        withdrawnByName: first.withdrawn_at ? (first.withdrawn_by_name ?? null) : null,
        children,
        doneAt: done,
        ...(cleared.has(noticeKey(first.notice_id)) && leavesByClear({ dueOn: first.due_on, asksReply: first.asks_reply }) ? { cleared: true as const } : {}),
        asksReply: first.asks_reply,
        repliesCloseOn: first.asks_reply ? first.replies_close_on : null,
        reply: replied ? { text: replied.reply_text!, at: replied.replied_at! } : null,
        remindedAt: first.reminded_at ?? null,
        closedAt: first.closed_at ?? null,
        closedByName: first.closed_at ? (first.closed_by_name ?? null) : null,
      };
    })
    .sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt) || a.id.localeCompare(b.id));
}

const whoseOf = (n: FamilyNotice): NoticeWhose => ({
  studentId: n.children[0]!.id,
  studentIds: n.children.map((c) => c.id),
  schoolId: n.schoolId,
});

const detailOf = (n: FamilyNotice) =>
  [PARENT_NOTICE_COPY.detail(n.senderName, n.children.map((c) => c.name)), n.dueOn && n.leadDays ? PARENT_NOTICE_COPY.lead(n.leadDays) : null]
    .filter(Boolean)
    .join(" · ");

/** The key a notice's item carries, at its school: the same in both lists, so a clear names it. */
export const noticeKey = (noticeId: string) => `notice:${noticeId}`;

/**
 * Whether a notice leaves the list by Clear, not by an answer: it has no
 * deadline, so there is no Done to press, and it asks for no reply.
 */
export const leavesByClear = (n: Pick<FamilyNotice, "dueOn" | "asksReply">) => n.dueOn === null && !n.asksReply;

/** Whether the family may still reply to it: it asked, none has, replies have not closed, and its sender has not closed it. */
export const repliesOpen = (n: FamilyNotice, today: string) =>
  n.asksReply && n.reply === null && n.withdrawnAt === null && n.closedAt === null && n.repliesCloseOn !== null && today <= n.repliesCloseOn;

/**
 * Whether a notice still needs the family: it asks something of them (Urgent
 * or "Needs you"), and no parent has pressed Done on it, or, if it asked for
 * a reply, replied while replies are open. One with no deadline needs a parent
 * until that parent clears it. A withdrawn notice, or one its sender closed
 * after its deadline, needs nothing.
 */
export function needsFamily(n: FamilyNotice, today: string): boolean {
  return (
    n.withdrawnAt === null &&
    n.closedAt === null &&
    n.level !== "information" &&
    n.doneAt === null &&
    !n.cleared &&
    (!n.asksReply || repliesOpen(n, today))
  );
}

/**
 * Whether the notice's page still shows its level ("Needs you", "Urgent") in
 * its side panel: not on a withdrawn notice, nor on one its sender closed
 * before the family did it, whose page says it no longer needs anything from
 * them (decision 11, should-have a46).
 */
export const levelShown = (n: FamilyNotice) => n.withdrawnAt === null && (n.closedAt === null || n.doneAt !== null);

/**
 * The notices waiting for the family: those that need them, until a parent
 * presses Done, or replies to one that asked; one that asked and whose
 * replies closed without one is no longer waiting. One with no deadline
 * carries Clear beside "Read notice" instead.
 */
export function parentNoticeWaiting(notices: readonly FamilyNotice[], today: string): (WaitingItem & NoticeWhose)[] {
  return notices
    .filter((n) => needsFamily(n, today))
    .map((n) => {
      // Reminded: it enters the bell from that day, when that is sooner than its own lead or the usual window.
      const remindedOn = n.remindedAt && n.dueOn ? istDayOf(n.remindedAt) : null;
      const sooner = remindedOn && n.dueOn ? remindedStartsBefore(remindedOn, n.dueOn, n.leadDays ?? BELL_DAYS - 1) : undefined;
      const startsBefore = sooner ?? (n.dueOn && n.leadDays ? n.leadDays : undefined);
      return {
        key: noticeKey(n.id),
        what: n.title,
        detail: remindedOn ? `${REMINDER_WORDS.item(formatDate(remindedOn))} · ${detailOf(n)}` : detailOf(n),
        dueOn: n.dueOn,
        arrivedOn: istDayOf(n.sentAt),
        arrived: "Sent",
        urgent: n.level === "urgent",
        ...(startsBefore !== undefined ? { startsBefore } : {}),
        href: `/parent/notices/${n.id}`,
        ...(leavesByClear(n)
          ? { action: INFO_COPY.clear, clears: true, clearsWithAll: true, alsoOpens: PARENT_NOTICE_COPY.action }
          : { action: n.asksReply ? PARENT_NOTICE_COPY.reply : PARENT_NOTICE_COPY.action }),
        ...whoseOf(n),
      };
    });
}

/** The notices for the family's information: sent in the last 30 days, asking nothing. */
export function parentNoticeInformation(notices: readonly FamilyNotice[], today: string): (InfoItem & NoticeWhose)[] {
  const since = addDays(today, -INFO_DAYS);
  return notices
    .filter((n) => n.withdrawnAt === null && n.level === "information" && istDayOf(n.sentAt) > since)
    .map((n) => ({
      key: noticeKey(n.id),
      what: n.title,
      detail: detailOf(n),
      arrivedAt: n.sentAt,
      href: `/parent/notices/${n.id}`,
      action: PARENT_NOTICE_COPY.action,
      ...whoseOf(n),
    }));
}
