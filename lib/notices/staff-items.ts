/**
 * Notices as a member of staff receives them (docs/build-plan.md, decisions 6
 * and 6a; the owner's answers of 29 October 2026), as items of the home
 * page's lists and the bell:
 *   - a notice that needs them (Urgent, or "Needs you", which its sender
 *     reads as "Needs them") is in "Waiting for you" until they press Done
 *     on it, an urgent one pinned on top; it enters the bell its "about how
 *     many days" before the deadline, or the bell's usual window without
 *     them; one its sender reminded them about enters the bell from that day,
 *     if sooner (R10);
 *   - one of those with no deadline only gives news, so nothing is pressed
 *     on it (Harsh, 22 December 2026, who took its "I know" button away): it
 *     is in "Waiting for you" and the bell from the day it was sent until
 *     they open it, and then in "For your information", marked as read, for
 *     30 days or until they clear it;
 *   - a notice for information is in "For your information" for 30 days, or
 *     until they clear it;
 *   - a notice the person sent that asked one child's parents for a reply
 *     comes back to them in "For your information" when the family replies
 *     ("Aarav Sharma's parents replied"), or when replies close without one,
 *     for 30 days after;
 *   - "What's happening in school" (Q2): the notices sent to the parents of
 *     the whole school, so a teacher knows what families were told, and who
 *     joins and who leaves the staff, read from School set-up, for 30 days
 *     after the day. A notice that reached the person is in their own lists,
 *     never here.
 * A withdrawn notice leaves every list.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { istDayOf } from "@/lib/admissions/status-view";
import { formatDate } from "@/lib/dates";
import { repliesCloseOn } from "@/lib/notices/compose";
import { REMINDER_WORDS, remindedStartsBefore } from "@/lib/notices/reminder";
import { INFO_DAYS, type InfoItem } from "@/lib/waiting/information";
import { BELL_DAYS, type WaitingItem } from "@/lib/waiting/items";

/** One row of staff_notices() (migrations 20261029180000 and 20261110190000). */
export type StaffNoticeRow = {
  notice_id: string;
  audience: string;
  audience_label: string;
  sender_name: string;
  sent_by_me: boolean;
  title: string;
  body: string | null;
  sent_at: string;
  due_on: string | null;
  lead_days: number | null;
  level: string;
  withdrawn_at: string | null;
  for_me: boolean;
  done_at: string | null;
  /** Whom "Reply to" writes to (migration 20261110190000); null for a notice no staff record sent. */
  sender_staff_id: string | null;
  /** When its sender reminded those not done, once (migration 20261110190000). */
  reminded_at: string | null;
  /** Who withdrew it (migration 20261202170000, #1149); null when its sender did before Rahat kept it. */
  withdrawn_by_name: string | null;
};

/** A member of staff whose first or last day is near, from School set-up. */
export type StaffChange = {
  staffId: string;
  name: string;
  /** Their designation, such as "PGT", or null. */
  designation: string | null;
  joinedOn: string | null;
  leftOn: string | null;
  /** When the row was added: when a join became news. */
  createdAt: string;
  /** When the row last changed: when a last day became news. */
  updatedAt: string;
};

export const NOTICE_ITEM_COPY = {
  action: "Read notice",
  /** "From Ritu Sharma, to Teachers of Class VI". */
  from: (sender: string, to: string) => `From ${sender}, to ${to}`,
  lead: (days: number) => `About ${days} ${days === 1 ? "day" : "days"} of work`,
  /** Before the detail of one that only gave news, once they have opened it. */
  readOn: (day: string) => `Read on ${day}`,
  joins: (name: string, day: string, as: string | null) => `${name} joins on ${day}${as ? ` as ${as}` : ""}`,
  joined: (name: string, day: string, as: string | null) => `${name} joined on ${day}${as ? ` as ${as}` : ""}`,
  lastDayIs: (name: string, day: string) => `${name}'s last day is ${day}`,
  lastDayWas: (name: string, day: string) => `${name}'s last day was ${day}`,
  newStaff: "New to the staff",
  leaving: "Leaving the staff",
  replied: (who: string) => `${who} replied`,
  noReply: (who: string) => `No reply from ${who}`,
  closedOn: (day: string) => `Replies closed on ${day}`,
  readReply: "Read reply",
  openNotice: "Open notice",
} as const;

/** A notice the person sent that asked one child's parents for a reply, and when the family replied. */
export type AskedReply = {
  noticeId: string;
  title: string;
  /** "Aarav Sharma's parents". */
  audienceLabel: string;
  sentAt: string;
  dueOn: string | null;
  /** When the family replied, or null while none has. */
  repliedAt: string | null;
};

const href = (slug: string, row: StaffNoticeRow) => `/${slug}/notices/${row.notice_id}`;

const detailOf = (row: StaffNoticeRow) =>
  [NOTICE_ITEM_COPY.from(row.sender_name, row.audience_label), row.lead_days ? NOTICE_ITEM_COPY.lead(row.lead_days) : null]
    .filter(Boolean)
    .join(" · ");

/** Whether the notice reached the person and still stands. */
const standsForMe = (row: StaffNoticeRow) => row.for_me && row.withdrawn_at === null;

/** Whether it asks something of them: anything but "for information". */
export const needsThem = (row: Pick<StaffNoticeRow, "level">) => row.level === "urgent" || row.level === "waiting";

/**
 * Whether opening the notice is all it asks of them: it needs them, with no
 * deadline, so there is nothing to press (Harsh, 22 December 2026). Its page
 * marks it read as it opens (app/[school]/notices/[noticeId]/NoticeRead.tsx).
 */
export const readByOpening = (row: StaffNoticeRow) => standsForMe(row) && needsThem(row) && row.due_on === null;

/**
 * The notices waiting for the person: those that need them, until they press
 * Done, or open one that only gives news. One its sender reminded them about (lib/notices/reminder.ts)
 * says so on its card, and is in the bell from the day of the reminder.
 */
export function noticeWaitingItems(slug: string, rows: readonly StaffNoticeRow[]): WaitingItem[] {
  return rows
    .filter((r) => standsForMe(r) && needsThem(r) && r.done_at === null)
    .map((r) => {
      const lead = r.due_on && r.lead_days ? r.lead_days : undefined;
      const remindedOn = r.reminded_at && r.due_on ? istDayOf(r.reminded_at) : null;
      const sooner = remindedOn && r.due_on ? remindedStartsBefore(remindedOn, r.due_on, lead ?? BELL_DAYS - 1) : undefined;
      const startsBefore = sooner ?? lead;
      return {
        key: `notice:${r.notice_id}`,
        what: r.title,
        detail: remindedOn ? `${REMINDER_WORDS.item(formatDate(remindedOn))} · ${detailOf(r)}` : detailOf(r),
        dueOn: r.due_on,
        arrivedOn: istDayOf(r.sent_at),
        arrived: "Sent" as const,
        urgent: r.level === "urgent",
        ...(startsBefore !== undefined ? { startsBefore } : {}),
        href: href(slug, r),
        action: NOTICE_ITEM_COPY.action,
      };
    });
}

/** Whether an ISO time falls within the 30 days "For your information" keeps an item. */
const lately = (iso: string, today: string) => istDayOf(iso) > addDays(today, -INFO_DAYS);

/**
 * The notices for the person's information: sent to them in the last 30 days,
 * asking nothing; and those that only gave news, once they have opened them,
 * for 30 days from that day.
 */
export function noticeInfoItems(slug: string, rows: readonly StaffNoticeRow[], today: string): InfoItem[] {
  return rows.flatMap((r) => {
    const readAt = readByOpening(r) ? r.done_at : null;
    if (readAt === null && (!standsForMe(r) || needsThem(r))) return [];
    if (!lately(readAt ?? r.sent_at, today)) return [];
    return [
      {
        key: `notice:${r.notice_id}`,
        what: r.title,
        detail: readAt ? `${NOTICE_ITEM_COPY.readOn(formatDate(istDayOf(readAt)))} · ${detailOf(r)}` : detailOf(r),
        arrivedAt: r.sent_at,
        ...(readAt ? { read: true } : {}),
        href: href(slug, r),
        action: NOTICE_ITEM_COPY.action,
      },
    ];
  });
}

/**
 * The sender's side of "Ask for a reply", in their "For your information":
 * the family's reply, from when it came, or that replies closed with none,
 * from the day after they closed; each for 30 days. A withdrawn notice is
 * left out by the caller.
 */
export function replyInfoItems(slug: string, asked: readonly AskedReply[], today: string): InfoItem[] {
  const since = addDays(today, -INFO_DAYS);
  return asked.flatMap((a): InfoItem[] => {
    const href = `/${slug}/notices/${a.noticeId}`;
    if (a.repliedAt) {
      if (istDayOf(a.repliedAt) <= since) return [];
      return [
        {
          key: `notice-reply:${a.noticeId}`,
          what: NOTICE_ITEM_COPY.replied(a.audienceLabel),
          detail: a.title,
          arrivedAt: a.repliedAt,
          href,
          action: NOTICE_ITEM_COPY.readReply,
        },
      ];
    }
    const closeOn = repliesCloseOn(a.sentAt, a.dueOn);
    const closed = addDays(closeOn, 1);
    if (today < closed || closed <= since) return [];
    return [
      {
        key: `notice-no-reply:${a.noticeId}`,
        what: NOTICE_ITEM_COPY.noReply(a.audienceLabel),
        detail: `${a.title} · ${NOTICE_ITEM_COPY.closedOn(formatDate(closeOn))}`,
        // The first moment of the day after the last day to reply, in India.
        arrivedAt: new Date(`${closed}T00:00:00+05:30`).toISOString(),
        href,
        action: NOTICE_ITEM_COPY.openNotice,
      },
    ];
  });
}

/** An item of "What's happening in school": like one of "For your information", with a link only where there is more to read. */
export type NewsItem = Omit<InfoItem, "href" | "action"> & { href: string | null };

/**
 * "What's happening in school", the newest first: what the school told the
 * parents of the whole school in the last 30 days, unless the person sent it,
 * and whose first or last day is within the last 30 days or still to come.
 * The admin's account is not a person joining or leaving (the caller leaves
 * it out), and nor is the person themselves. The school calendar's days
 * coming up (app/[school]/calendar-news.ts) join them as `calendar`.
 */
export function schoolNewsItems(
  slug: string,
  rows: readonly StaffNoticeRow[],
  changes: readonly StaffChange[],
  me: string,
  today: string,
  calendar: readonly NewsItem[] = [],
): NewsItem[] {
  const since = addDays(today, -INFO_DAYS);
  const notices = rows
    .filter((r) => r.audience === "school" && !r.for_me && !r.sent_by_me && r.withdrawn_at === null && lately(r.sent_at, today))
    .map(
      (r): NewsItem => ({
        key: `school-notice:${r.notice_id}`,
        what: r.title,
        detail: NOTICE_ITEM_COPY.from(r.sender_name, r.audience_label),
        arrivedAt: r.sent_at,
        href: href(slug, r),
      }),
    );
  const people = changes
    .filter((c) => c.staffId !== me)
    .flatMap((c): NewsItem[] => {
      const items: NewsItem[] = [];
      if (c.joinedOn && c.joinedOn > since) {
        const day = formatDate(c.joinedOn);
        items.push({
          key: `staff-joins:${c.staffId}:${c.joinedOn}`,
          what: (c.joinedOn > today ? NOTICE_ITEM_COPY.joins : NOTICE_ITEM_COPY.joined)(c.name, day, c.designation),
          detail: NOTICE_ITEM_COPY.newStaff,
          arrivedAt: c.createdAt,
          href: null,
        });
      }
      if (c.leftOn && c.leftOn > since) {
        const day = formatDate(c.leftOn);
        items.push({
          key: `staff-leaves:${c.staffId}:${c.leftOn}`,
          what: (c.leftOn >= today ? NOTICE_ITEM_COPY.lastDayIs : NOTICE_ITEM_COPY.lastDayWas)(c.name, day),
          detail: NOTICE_ITEM_COPY.leaving,
          arrivedAt: c.updatedAt,
          href: null,
        });
      }
      return items;
    });
  return [...notices, ...people, ...calendar].sort(
    (a, b) => Date.parse(b.arrivedAt) - Date.parse(a.arrivedAt) || a.what.localeCompare(b.what, "en", { numeric: true }) || a.key.localeCompare(b.key),
  );
}
