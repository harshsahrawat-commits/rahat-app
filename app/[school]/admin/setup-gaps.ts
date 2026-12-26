/**
 * The reads behind the admin's set-up gaps (lib/waiting/setup-items.ts): the
 * current session and whether its successor is set up, the Sections with no
 * Class teacher today, the subjects nobody teaches today, the teachers
 * leaving with nobody after them, the sessions with no calendar, and the
 * switched-on departments with one person in them today. The School set-up overview reads its two
 * teaching counts from here too, so its lines and the admin's waiting items
 * can never disagree. Cached per request; read with the admin's own client,
 * which row-level security lets read the school's set-up.
 *
 * WHO HOLDS SOMETHING ON A DAY: an assignment holds from its first day to its
 * last, both included, so one with an end date still ahead holds until then
 * (#400). Its last day is the earlier of its end date and the person's own
 * last day at the school (staff.left_on). Since #323 a last day set or moved
 * earlier ends the person's assignments in the database, so the two agree;
 * the earlier of them still counts an assignment written for someone who had
 * already left (an import's first load), because nobody who has left teaches.
 *
 * A failed read throws (readData), as every page read does: a safeguard that
 * silently came back empty would tell the admin nothing is missing.
 */

import { cache } from "react";
import { addDays } from "@/lib/attendance/register";
import { choosingIsOver } from "@/lib/school/club-choices";
import { staffsOn } from "@/lib/school/departments";
import { BUILT_IN_RESPONSIBILITIES } from "@/lib/school/responsibilities";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import type { AloneInDepartment, Leaving, SetupFacts } from "@/lib/waiting/setup-items";
import { readSectionsWithLabels } from "./structure-reads";
import { readAssignments, readGroupSections, readGroups } from "./teaching/read";

export type SetupGaps = {
  facts: SetupFacts;
  /** For the overview's line: the current session's Sections that have a Class teacher today. */
  sectionsWithClassTeacher: number;
};

type Held = { id: string; staffId: string; from: string; last: string | null };

/** Whether an assignment holds on a day: started, and its last day not yet passed. */
export function holdsOn(a: Pick<Held, "from" | "last">, day: string): boolean {
  return a.from <= day && (a.last === null || a.last >= day);
}

/** The earlier of two last days, either of which may be open. */
export function earlierOf(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a < b ? a : b;
}

/**
 * The assignments of one Section or group that end with nobody after them:
 * held today, with a last day before the session's own, and no assignment of
 * the same place holding the day after.
 */
export function endingAlone<T extends Held>(held: readonly T[], today: string, sessionEnds: string): T[] {
  return held.filter((a) => {
    if (!holdsOn(a, today) || a.last === null || a.last >= sessionEnds) return false;
    const next = addDays(a.last, 1);
    return !held.some((b) => b !== a && holdsOn(b, next));
  });
}

/** The school's set-up gaps today; with no current session, only that. */
export const readSetupGaps = cache(async (schoolId: string, today: string): Promise<SetupGaps> => {
  const supabase = await createClient();
  const [schoolRes, sessionsRes, staffRes, subjectsRes, kindsRes] = await Promise.all([
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase.from("academic_sessions").select("id, name, starts_on, ends_on, archived_at").eq("school_id", schoolId),
    supabase.from("staff").select("id, full_name, email, kind_id, joined_on, left_on").eq("school_id", schoolId),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
    supabase.from("staff_kinds").select("id, no_sign_in").eq("school_id", schoolId),
  ]);
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const sessions = readData(sessionsRes) ?? [];
  const current = sessions.find((s) => s.id === currentId) ?? null;
  const none: SetupGaps = {
    facts: { current: null, nextSetUp: false, noClassTeacher: [], untaught: [], leaving: [], noCalendar: [], alone: [], clubPlaces: null },
    sectionsWithClassTeacher: 0,
  };
  if (!current) return none;

  const next = sessions
    .filter((s) => s.archived_at === null && s.starts_on > current.starts_on)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0];
  const nextSetUp = next !== undefined;
  const staff = new Map((readData(staffRes) ?? []).map((s) => [s.id, s] as const));
  const nameOf = (staffId: string) => staff.get(staffId)?.full_name || staff.get(staffId)?.email || "";
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const lastOf = (staffId: string, validTo: string | null) => earlierOf(validTo, staff.get(staffId)?.left_on ?? null);

  const [sections, dutyRes, groups, groupSections, assignments, weeksRes, departmentsRes, membersRes, clubRoundRes] = await Promise.all([
    readSectionsWithLabels(supabase, schoolId, current.id),
    // Every Class teacher assignment not yet ended; the Sections are matched below.
    supabase
      .from("responsibility_assignments")
      .select("id, staff_id, section_id, valid_from, valid_to")
      .eq("school_id", schoolId)
      .in("code", [...BUILT_IN_RESPONSIBILITIES])
      .not("section_id", "is", null)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    readGroups(supabase, schoolId, current.id),
    readGroupSections(supabase, schoolId, current.id),
    readAssignments(supabase, schoolId),
    // The sessions whose calendar is started: those with the school's week.
    supabase
      .from("calendar_weeks")
      .select("session_id")
      .eq("school_id", schoolId)
      .is("class_level_id", null)
      .is("removed_at", null),
    // The switched-on departments, and every place in one that holds today (docs/departments.md).
    supabase
      .from("departments")
      .select("id, name")
      .eq("school_id", schoolId)
      .eq("is_on", true)
      .order("sort_order")
      .order("name"),
    supabase
      .from("department_members")
      .select("department_id, staff_id, valid_from, valid_to")
      .eq("school_id", schoolId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    // The families' choice of clubs, until its places are given (one at a time in a school).
    supabase
      .from("club_choice_rounds")
      .select("id, last_day")
      .eq("school_id", schoolId)
      .is("stopped_at", null)
      .is("placed_at", null)
      .maybeSingle(),
  ]);
  // Its places wait from the day after its last day, the day Club choices says that choosing is over.
  const going = readData(clubRoundRes);
  const clubRound = going && choosingIsOver(going.last_day, today) ? going : null;
  const withCalendar = new Set((readData(weeksRes) ?? []).map((w) => w.session_id));
  const noCalendar = [
    ...(withCalendar.has(current.id) ? [] : [{ name: current.name, startsOn: current.starts_on, current: true }]),
    ...(next && !withCalendar.has(next.id) ? [{ name: next.name, startsOn: next.starts_on, current: false }] : []),
  ];

  // Class teachers, Section by Section in the school's order.
  const dutiesOf = new Map<string, Held[]>();
  for (const d of readData(dutyRes) ?? []) {
    if (!d.section_id) continue;
    const list = dutiesOf.get(d.section_id) ?? [];
    list.push({ id: d.id, staffId: d.staff_id, from: d.valid_from, last: lastOf(d.staff_id, d.valid_to) });
    dutiesOf.set(d.section_id, list);
  }
  const noClassTeacher: string[] = [];
  const leaving: Leaving[] = [];
  let sectionsWithClassTeacher = 0;
  for (const s of sections) {
    const held = dutiesOf.get(s.id) ?? [];
    if (held.some((a) => holdsOn(a, today))) sectionsWithClassTeacher += 1;
    else noClassTeacher.push(s.label);
    for (const a of endingAlone(held, today, current.ends_on)) {
      leaving.push({ id: a.id, name: nameOf(a.staffId), kind: "class_teacher", where: s.label, lastDay: a.last! });
    }
  }

  // Rahat's whole-Section groups still open, in the order of their Sections, then by subject.
  const order = new Map(sections.map((s, i) => [s.id, i] as const));
  const label = new Map(sections.map((s) => [s.id, s.label] as const));
  const sectionOf = new Map(groupSections.map((gs) => [gs.teaching_group_id, gs.section_id] as const));
  const teachersOf = new Map<string, Held[]>();
  for (const a of assignments) {
    if (a.valid_to !== null && a.valid_to < today) continue;
    const list = teachersOf.get(a.teaching_group_id) ?? [];
    list.push({ id: a.id, staffId: a.staff_id, from: a.valid_from, last: lastOf(a.staff_id, a.valid_to) });
    teachersOf.set(a.teaching_group_id, list);
  }
  const whole = groups
    .filter((g) => g.kind === "whole_section" && g.closed_on === null)
    .map((g) => {
      const sectionId = sectionOf.get(g.id) ?? null;
      return {
        id: g.id,
        what: `${subjectName.get(g.subject_id) ?? ""} in ${sectionId ? (label.get(sectionId) ?? "") : ""}`,
        place: sectionId !== null ? (order.get(sectionId) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER,
        subject: subjectName.get(g.subject_id) ?? "",
      };
    })
    .sort((a, b) => a.place - b.place || a.subject.localeCompare(b.subject));
  const untaught: string[] = [];
  for (const g of whole) {
    const held = teachersOf.get(g.id) ?? [];
    if (!held.some((a) => holdsOn(a, today))) untaught.push(g.what);
    for (const a of endingAlone(held, today, current.ends_on)) {
      leaving.push({ id: a.id, name: nameOf(a.staffId), kind: "subject", where: g.what, lastDay: a.last! });
    }
  }

  leaving.sort((a, b) => a.lastDay.localeCompare(b.lastDay) || a.name.localeCompare(b.name));

  // Who keeps each switched-on department staffed today, counted as the
  // database counts for its never-empty rule (staffsOn): from their joining
  // day, up to their last day at the school, on a kind of account that signs
  // in (#901).
  const noSignIn = new Set((readData(kindsRes) ?? []).filter((k) => k.no_sign_in).map((k) => k.id));
  const peopleIn = new Map<string, Set<string>>();
  for (const m of readData(membersRes) ?? []) {
    const person = staff.get(m.staff_id);
    const days = {
      from: m.valid_from,
      to: m.valid_to,
      joinedOn: person?.joined_on ?? null,
      leftOn: person?.left_on ?? null,
      signsIn: person !== undefined && person.kind_id !== null && !noSignIn.has(person.kind_id),
    };
    if (!staffsOn(days, today)) continue;
    peopleIn.set(m.department_id, (peopleIn.get(m.department_id) ?? new Set()).add(m.staff_id));
  }
  const alone: AloneInDepartment[] = [];
  for (const d of readData(departmentsRes) ?? []) {
    const people = [...(peopleIn.get(d.id) ?? [])];
    if (people.length === 1) alone.push({ id: d.id, department: d.name, name: nameOf(people[0]!) });
  }

  return {
    facts: { current: { name: current.name, endsOn: current.ends_on }, nextSetUp, noClassTeacher, untaught, leaving, noCalendar, alone, clubPlaces: clubRound ? { round: clubRound.id, lastDay: clubRound.last_day } : null },
    sectionsWithClassTeacher,
  };
});
