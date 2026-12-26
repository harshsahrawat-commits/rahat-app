/**
 * How a list of homework is shown wherever it is read: the teacher's Homework
 * page, a child's page on the staff side and the family's, and Your Class.
 * Under the day each piece is due: today and later first, soonest first, then
 * the days gone by, the newest first (the owner, 22 December 2026).
 *
 * Pure: no Supabase, no React, so a test pins every rule.
 */

import { addDays } from "@/lib/calendar/days";
import { todayInIndia } from "@/lib/attendance/register";
import { dayNamed } from "@/lib/recheck/copy";
import { dayNoYearInWords } from "@/lib/school/dates";

/** One piece as a list shows it. */
export type HomeworkItem = {
  id: string;
  /** What tells it from its neighbours: "Hindi" on a child's page, "Hindi, 4-A" on a teacher's. */
  title: string;
  body: string;
  dueOn: string;
  /** Null when the reader set it. */
  setBy: string | null;
  setAt: string;
  changedAt: string | null;
  /** On one child's page: when he was marked as not having done it. */
  notDoneAt?: string | null;
  /** On one child's page: what his family handed in through Rahat, and when; null or left out for nothing, which never means missing. */
  handedIn?: { at: string; changedAt: string | null; files: readonly { id: string; name: string }[] } | null;
  /** Its worksheets and photos, in the teacher's order; `id` is what each is opened by. */
  files: readonly { id: string; name: string }[];
};

export type HomeworkDay<T extends HomeworkItem = HomeworkItem> = { day: string; heading: string; items: T[] };

/** The day in India of a moment: "4 January". */
const onDay = (at: string) => dayNoYearInWords(todayInIndia(new Date(at))) ?? "";

/** "Today, Thursday 7 January", "Tomorrow, Friday 8 January" or "Monday 11 January". */
export function dueDayHeading(day: string, today: string): string {
  if (day === today) return `Today, ${dayNamed(day)}`;
  if (day === addDays(today, 1)) return `Tomorrow, ${dayNamed(day)}`;
  return dayNamed(day);
}

/** "Set by Mrs Rao on 4 January", and once changed, " · Changed on 5 January". */
export function setLine(item: Pick<HomeworkItem, "setBy" | "setAt" | "changedAt">): string {
  const set = `Set by ${item.setBy ?? "you"} on ${onDay(item.setAt)}`;
  return item.changedAt ? `${set} · Changed on ${onDay(item.changedAt)}` : set;
}

/** "Not done, marked on 7 January", on the page of a child who was marked; null for any other. */
export function notDoneLine(item: Pick<HomeworkItem, "notDoneAt">): string | null {
  return item.notDoneAt ? `Not done, marked on ${onDay(item.notDoneAt)}` : null;
}

/** "Handed in on 6 January", and once its files were replaced, " · Changed on 7 January". */
export function handedInLine(handedIn: { at: string; changedAt: string | null }): string {
  const line = `Handed in on ${onDay(handedIn.at)}`;
  return handedIn.changedAt ? `${line} · Changed on ${onDay(handedIn.changedAt)}` : line;
}

/** The pieces under their due days. Within a day they keep the order given. */
export function homeworkByDay<T extends HomeworkItem>(items: readonly T[], today: string): { ahead: HomeworkDay<T>[]; past: HomeworkDay<T>[] } {
  const days = [...new Set(items.map((i) => i.dueOn))].sort();
  const all = days.map((day) => ({ day, heading: dueDayHeading(day, today), items: items.filter((i) => i.dueOn === day) }));
  return { ahead: all.filter((d) => d.day >= today), past: all.filter((d) => d.day < today).reverse() };
}
