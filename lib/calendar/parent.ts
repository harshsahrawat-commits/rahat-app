/**
 * A child's school calendar as their parent reads it (parent_child_calendar(),
 * migrations 20261030140000 and 20261030160000), shaped for
 * lib/calendar/days.ts, so the parent's line on a closed day and the parent's
 * School calendar page decide a day by the same rule as the staff pages.
 *
 * The read returns, for each of the child's places in a Section, the place,
 * the week that holds for the place's Class (its own Saturdays, or the
 * school's) and the days for the whole school or that Class. So each place
 * becomes one calendar asked about one Class, PLACE_CLASS, which every day
 * for chosen Classes names: the narrowing (chosen Classes before the whole
 * school, then the shorter, then the later added) works as on staff pages.
 *
 * familyCalendar() is the parent's School calendar: every day of each child's
 * places in the sessions that have not ended, each once, naming the children
 * it is for.
 *
 * Where the school gives parent-teacher meeting times by roll number (audit
 * F-286; parent_child_ptm_times(), migration 20261224175000), each place
 * carries its roll number and the school's times, and a meeting day names
 * each child's slot (lib/calendar/ptm-times.ts).
 *
 * Pure: no Supabase, no React. Tested in parent.test.ts.
 */

import { isValidSettingValue, type PtmTimes } from "@/lib/settings/registry";
import { isDayKind, isSaturdays, schoolDay, type CalendarDay, type DayAnswer, type DayKind, type Saturdays, type SessionCalendar } from "./days";
import { ptmSlot, type PtmSlot } from "./ptm-times";

/** One row of parent_child_calendar(). */
export type ParentCalendarRow = {
  place_from: string;
  place_to: string | null;
  session_starts: string;
  session_ends: string;
  kind: string;
  name: string | null;
  starts_on: string | null;
  ends_on: string | null;
  saturdays: string | null;
  day_id: string | null;
  whole_school: boolean | null;
  created_at: string | null;
};

/** One row of parent_child_ptm_times(): a place of the child, its roll number and the school's times. */
export type ParentPtmRow = {
  place_from: string;
  place_to: string | null;
  session_starts: string;
  roll_no: string | null;
  ptm_times: unknown;
};

/** The one Class each place's calendar is asked about. */
export const PLACE_CLASS = "place";

/** A place of the child in a Section, with the calendar that holds for it. */
export type ChildPlace = {
  from: string;
  /** The place's last day: its own, or its session's for an open place. */
  to: string;
  sessionStarts: string;
  sessionEnds: string;
  calendar: SessionCalendar;
  /** The place's roll number and the school's meeting times; absent when the school gives no times. */
  ptm?: { rollNo: string | null; times: PtmTimes };
};

/** Each of the child's places with its calendar, in the order they start; with its meeting times when the school gives them. */
export function childPlaces(rows: readonly ParentCalendarRow[], ptmRows: readonly ParentPtmRow[] = []): ChildPlace[] {
  const places = new Map<string, { place: ChildPlace; saturdays: Saturdays | null; days: CalendarDay[] }>();
  const keyOf = (r: { place_from: string; place_to: string | null; session_starts: string }) => `${r.place_from} ${r.place_to ?? ""} ${r.session_starts}`;
  for (const r of rows) {
    if (r.kind !== "place") continue;
    places.set(keyOf(r), {
      place: {
        from: r.place_from,
        to: r.place_to ?? r.session_ends,
        sessionStarts: r.session_starts,
        sessionEnds: r.session_ends,
        calendar: { saturdays: null, classSaturdays: new Map(), days: [] },
      },
      saturdays: null,
      days: [],
    });
  }
  for (const r of ptmRows) {
    const p = places.get(keyOf(r));
    if (p && isValidSettingValue("ptm_times", r.ptm_times)) p.place.ptm = { rollNo: r.roll_no, times: r.ptm_times as PtmTimes };
  }
  for (const r of rows) {
    const p = places.get(keyOf(r));
    if (!p) continue;
    if (r.kind === "week" && isSaturdays(r.saturdays)) p.saturdays = r.saturdays;
    if (isDayKind(r.kind) && r.day_id && r.name && r.starts_on && r.ends_on) {
      p.days.push({
        id: r.day_id,
        kind: r.kind,
        name: r.name,
        startsOn: r.starts_on,
        endsOn: r.ends_on,
        wholeSchool: r.whole_school === true,
        classLevelIds: r.whole_school === true ? [] : [PLACE_CLASS],
        marksDueOn: null,
        createdAt: r.created_at ?? "",
      });
    }
  }
  return [...places.values()]
    .map((p) => ({ ...p.place, calendar: { saturdays: p.saturdays, classSaturdays: new Map(), days: p.days } }))
    .sort((a, b) => a.from.localeCompare(b.from));
}

/** The child's place on a date, or null when they have none. */
export function placeOn(places: readonly ChildPlace[], date: string): ChildPlace | null {
  return places.find((p) => p.from <= date && date <= p.to && p.sessionStarts <= date && date <= p.sessionEnds) ?? null;
}

/** Whether the school is open on a date for the child; null when the child has no place that day. */
export function childDay(places: readonly ChildPlace[], date: string): DayAnswer | null {
  const place = placeOn(places, date);
  return place ? schoolDay(place.calendar, date, PLACE_CLASS) : null;
}

/** A day of the family's School calendar. */
export type FamilyDay = {
  id: string;
  kind: DayKind;
  name: string;
  startsOn: string;
  endsOn: string;
  /** The children it is for, in the family's order. */
  studentIds: string[];
  /** A parent-teacher meeting's time for each child the school gives times to, in the family's order; a null slot is "ask the Class teacher". */
  ptmTimes?: { studentId: string; slot: PtmSlot | null }[];
};

export type FamilyCalendarChild = {
  studentId: string;
  fullName: string;
  /** The Saturdays of the child's Class today, or of their next place; null while the session has no calendar. */
  saturdays: Saturdays | null;
};

export type FamilyCalendar = {
  /** Today in India, the day it was read for. */
  today: string;
  children: FamilyCalendarChild[];
  /** In the order they start; a day several children share appears once. */
  days: FamilyDay[];
};

/**
 * The family's School calendar: for each child, the days of every place in a
 * session that has not ended, kept to the days the place lasts, each day once
 * however many places or children share it. A parent-teacher meeting names
 * each child's time when the school gives times by roll number.
 */
export function familyCalendar(
  children: readonly { id: string; fullName: string }[],
  rows: ReadonlyMap<string, readonly ParentCalendarRow[]>,
  today: string,
  ptmRows: ReadonlyMap<string, readonly ParentPtmRow[]> = new Map(),
): FamilyCalendar {
  const days = new Map<string, FamilyDay>();
  const out: FamilyCalendarChild[] = [];
  for (const child of children) {
    const places = childPlaces(rows.get(child.id) ?? [], ptmRows.get(child.id) ?? []).filter((p) => p.sessionEnds >= today);
    const now = placeOn(places, today) ?? places.find((p) => p.from > today) ?? null;
    out.push({ studentId: child.id, fullName: child.fullName, saturdays: now?.calendar.saturdays ?? null });
    for (const place of places) {
      for (const d of place.calendar.days) {
        if (d.endsOn < place.from || d.startsOn > place.to) continue;
        const known = days.get(d.id) ?? { id: d.id, kind: d.kind, name: d.name, startsOn: d.startsOn, endsOn: d.endsOn, studentIds: [] };
        days.set(d.id, known);
        if (known.studentIds.includes(child.id)) continue;
        known.studentIds.push(child.id);
        // The roll number of the place the meeting falls in, counted in that Section.
        if (d.kind === "ptm" && place.ptm) {
          known.ptmTimes = [...(known.ptmTimes ?? []), { studentId: child.id, slot: ptmSlot(place.ptm.rollNo, place.ptm.times) }];
        }
      }
    }
  }
  return {
    today,
    children: out,
    days: [...days.values()].sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn) || a.name.localeCompare(b.name)),
  };
}
