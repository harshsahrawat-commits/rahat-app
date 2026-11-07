/**
 * A change to the school calendar the admin chose to tell people about, as an
 * item of "For your information" (the owner's answer 3 of 30 October 2026:
 * for a change in the next seven days Rahat asks the admin "Tell staff and
 * families?"; if yes, it reaches their "For your information"). Every member
 * of staff, and the families of the children whose Class the day is for, read
 * the sentence the admin agreed to ("School is closed on Tue, 4 Nov 2026:
 * Heavy rain") for 30 days, or until they clear it. It opens the School
 * calendar.
 *
 * The announcements come from calendar_announcements for staff and from
 * parent_child_calendar_news() for a parent, one row per child; a change that
 * reached two of the family's children is one item for both, as a notice is.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { INFO_DAYS, type InfoItem } from "./information";

export const CALENDAR_ITEM_COPY = {
  detail: "School calendar",
  forChildren: (names: string) => `School calendar · For ${names}`,
  action: "See the calendar",
} as const;

/** One announcement: what the admin agreed to say, and when. */
export type CalendarNews = { id: string; what: string; createdAt: string };

/** The same piece of news keeps its key, so a clear holds. */
export const calendarNewsKey = (id: string) => `calendar-news:${id}`;

/** Whether an announcement is still within its 30 days. */
const recent = (news: CalendarNews, today: string) => istDayOf(news.createdAt) > addDays(today, -INFO_DAYS);

/** The school's announcements as staff items, opening the staff School calendar. */
export function staffCalendarItems(slug: string, news: readonly CalendarNews[], today: string): InfoItem[] {
  return news
    .filter((n) => recent(n, today))
    .map((n) => ({
      key: calendarNewsKey(n.id),
      what: n.what,
      detail: CALENDAR_ITEM_COPY.detail,
      arrivedAt: n.createdAt,
      href: `/${slug}/calendar?tab=school`,
      action: CALENDAR_ITEM_COPY.action,
    }));
}

/** One row of parent_child_calendar_news(), with the child it was read for. */
export type ChildCalendarNews = CalendarNews & { studentId: string; schoolId: string };

/** An announcement as the family has it: the children it reached, in the family's order. */
export type FamilyCalendarNews = CalendarNews & { schoolId: string; studentIds: string[] };

/** Each announcement once, however many of the children it reached. */
export function familyCalendarNews(rows: readonly ChildCalendarNews[], order: readonly string[]): FamilyCalendarNews[] {
  const byId = new Map<string, FamilyCalendarNews>();
  for (const r of rows) {
    const known = byId.get(r.id);
    if (known) {
      if (!known.studentIds.includes(r.studentId)) known.studentIds.push(r.studentId);
    } else {
      byId.set(r.id, { id: r.id, what: r.what, createdAt: r.createdAt, schoolId: r.schoolId, studentIds: [r.studentId] });
    }
  }
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? order.length : i;
  };
  return [...byId.values()].map((n) => ({ ...n, studentIds: [...n.studentIds].sort((a, b) => rank(a) - rank(b)) }));
}

/** "Riya", "Riya and Aman", "Riya, Aman and Isha". */
function names(list: readonly string[]): string {
  return list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/**
 * The family's announcements as items, opening the parent's School calendar.
 * The second line names the children it reached, as a notice's does.
 */
export function parentCalendarItems(
  news: readonly FamilyCalendarNews[],
  childNames: ReadonlyMap<string, string>,
  today: string,
): (InfoItem & { studentId: string; studentIds: string[]; schoolId: string })[] {
  return news
    .filter((n) => recent(n, today) && n.studentIds.length > 0)
    .map((n) => ({
      key: calendarNewsKey(n.id),
      what: n.what,
      detail: CALENDAR_ITEM_COPY.forChildren(names(n.studentIds.map((id) => childNames.get(id) ?? "").filter(Boolean))),
      arrivedAt: n.createdAt,
      href: "/parent/calendar?tab=school",
      action: CALENDAR_ITEM_COPY.action,
      studentId: n.studentIds[0]!,
      studentIds: n.studentIds,
      schoolId: n.schoolId,
    }));
}
