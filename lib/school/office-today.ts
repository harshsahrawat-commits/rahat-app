/**
 * "The office today" (the office and Accounts plan, A1; the owner, 30
 * November and 2 December 2026): one box at the top of the home page of
 * whoever is in the school's Office department today, the office's own
 * "at a glance", so Mrs Gupta sees at 8:45 what waits for the office
 * without opening each list:
 *   - "4 families' messages not taken": families' open messages to the
 *     Office that nobody is handling yet, opening exactly those in Messages
 *     ("Nobody handling yet", narrowed to families and the Office). Only
 *     what reached the office is counted: a parent's simple question (the
 *     bus, a holiday, an exam) is answered by Rahat from what the parent
 *     can already see and never becomes a message (the owner, 2 December
 *     2026, Rahat's core rule; docs/rahat-bar.md, "look first");
 *   - "2 applications to decide": new applications nobody has moved on yet,
 *     for whoever admits children, as "Waiting for you" counts them
 *     (lib/waiting/admissions-items.ts);
 *   - "Riya Sharma joins 5-A on Monday 7 December": each child whose first
 *     place at the school begins in the next seven days, opening the record.
 * Certificate requests, early collections and visitors still inside join it
 * as those pieces are built (A3, A5b, A9a).
 *
 * This file is the pure half: which messages count, which places are a
 * child joining, and the words. app/[school]/office-today-read.ts reads.
 */

import { addDays } from "@/lib/attendance/register";
import { isDepartmentRequest } from "@/lib/requests/messages";
import type { RequestSummary } from "@/lib/requests/read";

/** A child joining the school soon. */
export type JoiningChild = { studentId: string; name: string; sectionLabel: string; firstDay: string };

export type OfficeToday = {
  /** Families' open messages to the Office nobody is handling yet. */
  familiesNotTaken: number;
  /** The Office department's id, which the link narrows Messages to. */
  officeDepartmentId: string;
  /** New applications to decide; null for someone who does not admit children. */
  applications: number | null;
  /** Children whose first day at the school is in the next seven days, the soonest first. */
  joining: JoiningChild[];
};

/** How far ahead "joins" looks: the next seven days. */
export const JOINING_DAYS = 7;

export const OFFICE_TODAY_WORDS = {
  heading: "The office today",
  none: "Nothing is waiting for the office right now.",
  failed: "Couldn't read what is waiting for the office. Reload the page to try again.",
  families: (n: number) => (n === 1 ? "1 family's message not taken" : `${n} families' messages not taken`),
  applications: (n: number) => (n === 1 ? "1 application to decide" : `${n} applications to decide`),
  joins: (name: string, section: string, when: string) => `${name} joins ${section} ${when}`,
  tomorrow: "tomorrow",
  on: (day: string) => `on ${day}`,
  /** Messages' line when it shows only these. */
  narrowed: "Only families' messages to the office that nobody is handling yet.",
  showAll: "Show every message nobody is handling",
};

/**
 * The messages "4 families' messages not taken" counts: open, sent by a
 * family to the Office department, read on its receiving side, and nobody
 * handling it yet. A colleague's message, one to another department, one
 * someone took and a closed one are not.
 */
export function familiesWaitingForOffice(list: readonly RequestSummary[], officeDepartmentId: string): RequestSummary[] {
  return list.filter(
    (r) =>
      isDepartmentRequest(r) &&
      r.state === "open" &&
      r.askerKind === "family" &&
      r.recipient!.kind === "office" &&
      r.recipient!.departmentId === officeDepartmentId &&
      r.recipient!.claimedBy === null,
  );
}

/** Where the families' line opens: Messages' "Nobody handling yet", narrowed to families and the Office. */
export function familiesWaitingHref(slug: string, officeDepartmentId: string): string {
  return `/${slug}/messages?view=waiting&from=families&to=${officeDepartmentId}`;
}

/** "Monday 7 December": a day close enough that its year goes without saying. */
function dayWithoutYear(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" }).format(d);
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })} ${part({ month: "long" })}`;
}

/** The box's lines, each with where it opens, in the order above; none when nothing waits. */
export function officeTodayLines(today: OfficeToday, slug: string, day: string): { text: string; href: string }[] {
  const w = OFFICE_TODAY_WORDS;
  const lines: { text: string; href: string }[] = [];
  if (today.familiesNotTaken > 0) lines.push({ text: w.families(today.familiesNotTaken), href: familiesWaitingHref(slug, today.officeDepartmentId) });
  if (today.applications !== null && today.applications > 0) lines.push({ text: w.applications(today.applications), href: `/${slug}/admissions?status=submitted` });
  const joining = [...today.joining].sort((a, b) => a.firstDay.localeCompare(b.firstDay) || a.name.localeCompare(b.name, "en"));
  for (const c of joining) {
    const when = c.firstDay === addDays(day, 1) ? w.tomorrow : w.on(dayWithoutYear(c.firstDay));
    lines.push({ text: w.joins(c.name, c.sectionLabel, when), href: `/${slug}/students/${c.studentId}` });
  }
  return lines;
}

type Place = { student_id: string; admission_id: string; section_id: string; valid_from: string };
type AdmissionPlace = { admission_id: string; section_id: string; valid_from: string; status: string };

/**
 * Of the places beginning after today and within the next seven days, those
 * that are a child joining the school: the first place of their admission.
 * A move from another Section, or a promotion, is a later place of the same
 * admission and is left out.
 */
export function joiningPlaces<P extends Place>(places: readonly P[], admissionPlaces: readonly AdmissionPlace[], today: string): P[] {
  const horizon = addDays(today, JOINING_DAYS);
  const firstOf = new Map<string, AdmissionPlace>();
  for (const p of admissionPlaces) {
    const known = firstOf.get(p.admission_id);
    if (!known || p.valid_from < known.valid_from) firstOf.set(p.admission_id, p);
  }
  return places.filter((p) => {
    if (p.valid_from <= today || p.valid_from > horizon) return false;
    const first = firstOf.get(p.admission_id);
    return first !== undefined && first.valid_from === p.valid_from && first.section_id === p.section_id;
  });
}
