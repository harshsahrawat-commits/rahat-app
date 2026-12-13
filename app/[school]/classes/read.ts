/**
 * What Classes reads (Harsh, 3 November 2026): the principal's and the
 * admin's place in the side menu for every Class's live view, with each
 * Section's report cards inside it rather than in a menu row of their own.
 * Two steps, as Harsh chose (option B, "option A would crowd the entire
 * page"): the Classes in order, then one Class's Sections, each with a live
 * line.
 *
 * Every read goes through the person's own sign-in, so row-level security
 * decides what comes back: every member of staff sees the Classes, the
 * Sections, who is placed where and who is Class teacher; the admin sees all
 * of the attendance, and the principal what the access rule gives the
 * Principal kind. Reads that can pass the API's thousand rows (a school's
 * places) go page by page in pieces of ids (forChildren). A failed read
 * throws (readData), so the page shows "couldn't load", never an empty
 * school. Server-only.
 */

import { compareRoll, countDay, isAttendanceStatus, type AttendanceStatus, type DayCounts } from "@/lib/attendance/register";
import { schoolDayIn } from "@/lib/calendar/days";
import { forChildren } from "@/lib/documents/section-cards";
import { roleSatisfies } from "@/lib/roles";
import { sectionLabel } from "@/lib/school/labels";
import { onePlacePerChild } from "@/lib/school/one-place";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { schoolCalendars } from "../calendar-reads";
import { readSchoolCalendars } from "@/lib/calendar/read";

/** Classes is the principal's and the admin's (an admin passes every role list). */
export function seesClasses(role: string | null | undefined): boolean {
  return typeof role === "string" && roleSatisfies(role, ["principal"]);
}

/**
 * Who opens a Section's read-only attendance page: the principal and the
 * admin, who reach it from Classes, and the office's kind of account, who
 * reach it only by a link someone sends them (audit F-035; Harsh, 5
 * December 2026: "Menu item for principal, admin and in-charges; office
 * reaches read-only attendance by link"). The office has no Classes in its
 * menu and opens no other page of it. What the page then shows is the
 * database's to say: it reads through the person's own sign-in, and the
 * office reads attendance school-wide by the kind's attendance.see tick.
 */
export function readsSectionAttendance(role: string | null | undefined): boolean {
  return seesClasses(role) || role === "office";
}

/** A Class on the Classes page: its Sections this session and the children placed in them today. */
export type ClassTile = { id: string; name: string; sections: number; children: number };

/** The school's current session; null when none is set. */
async function currentSession(actor: StaffActor): Promise<string | null> {
  const school = readData(await actor.supabase.from("schools").select("current_session_id").eq("id", actor.schoolId).maybeSingle());
  return school?.current_session_id ?? null;
}

/** The children placed today in these Sections: each one's Section, once per child and Section. */
async function placedToday(actor: StaffActor, sectionIds: readonly string[], today: string) {
  const { supabase: db, schoolId } = actor;
  return forChildren(sectionIds, (piece, from, to) =>
    db
      .from("enrollments")
      .select("id, section_id, student_id")
      .eq("school_id", schoolId)
      .in("section_id", piece)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("id")
      .range(from, to),
  );
}

const byOrder = (a: { sort_order: number; name: string }, b: { sort_order: number; name: string }) =>
  a.sort_order - b.sort_order || a.name.localeCompare(b.name, "en-IN", { numeric: true });

/**
 * Every Class of the school in its order (Nursery before Class 1), with how
 * many Sections it has this session and how many children are placed in them
 * today; null when the school has no current session. A Class with no
 * Section this session is listed with none.
 */
export async function readClasses(actor: StaffActor, today: string): Promise<ClassTile[] | null> {
  const { supabase: db, schoolId } = actor;
  const sessionId = await currentSession(actor);
  if (!sessionId) return null;
  const [levelsRead, sectionsRead] = await Promise.all([
    db.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId),
    db.from("sections").select("id, class_level_id").eq("school_id", schoolId).eq("session_id", sessionId),
  ]);
  const levels = readData(levelsRead) ?? [];
  const sections = readData(sectionsRead) ?? [];
  const classOf = new Map(sections.map((s) => [s.id, s.class_level_id] as const));
  const children = new Map<string, Set<string>>();
  for (const p of await placedToday(
    actor,
    sections.map((s) => s.id),
    today,
  )) {
    const level = classOf.get(p.section_id);
    if (!level) continue;
    const seen = children.get(level) ?? new Set<string>();
    seen.add(p.student_id);
    children.set(level, seen);
  }
  return [...levels].sort(byOrder).map((l) => ({
    id: l.id,
    name: l.name,
    sections: sections.filter((s) => s.class_level_id === l.id).length,
    children: children.get(l.id)?.size ?? 0,
  }));
}

/** A Section on its Class's page: its Class teacher, and its children and attendance today. */
export type SectionLine = {
  id: string;
  label: string;
  /** Today's Class teachers, by name (usually one). */
  classTeachers: string[];
  /** The children placed today, and how today's register stands for them. */
  counts: DayCounts;
};

export type ClassView = {
  id: string;
  name: string;
  /** The school's current session, whose Sections these are; null when none is set. */
  sessionId: string | null;
  /** Whether today is a school day for this Class (the school calendar); attendance means nothing on a day off. */
  openToday: boolean;
  sections: SectionLine[];
};

/** One Class and its Sections this session, in their names' order; null when the Class isn't the school's. */
export async function readClass(actor: StaffActor, classId: string, today: string): Promise<ClassView | null> {
  const { supabase: db, schoolId } = actor;
  const [levelRead, sessionId, calendars] = await Promise.all([
    db.from("class_levels").select("id, name, short_name").eq("school_id", schoolId).eq("id", classId).maybeSingle(),
    currentSession(actor),
    schoolCalendars(schoolId),
  ]);
  const level = readData(levelRead);
  if (!level) return null;
  const openToday = schoolDayIn(calendars, today, level.id).open;
  if (!sessionId) return { id: level.id, name: level.name, sessionId: null, openToday, sections: [] };

  const sections = (
    readData(
      await db.from("sections").select("id, name").eq("school_id", schoolId).eq("session_id", sessionId).eq("class_level_id", level.id),
    ) ?? []
  ).sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "en-IN", { numeric: true }));
  if (sections.length === 0) return { id: level.id, name: level.name, sessionId, openToday, sections: [] };
  const ids = sections.map((s) => s.id);

  const [placed, marks, teachersRead] = await Promise.all([
    placedToday(actor, ids, today),
    forChildren(ids, (piece, from, to) =>
      db.from("attendance").select("id, section_id, student_id, status").eq("school_id", schoolId).in("section_id", piece).eq("day", today).order("id").range(from, to),
    ),
    db
      .from("responsibility_assignments")
      .select("section_id, valid_from, staff(full_name)")
      .eq("school_id", schoolId)
      .eq("code", "class_teacher")
      .in("section_id", ids)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: true }),
  ]);

  const statusOf = new Map(marks.map((m) => [`${m.section_id}|${m.student_id}`, m.status] as const));
  const teachers = new Map<string, string[]>();
  for (const t of readData(teachersRead) ?? []) {
    const name = (t.staff as { full_name: string | null } | null)?.full_name;
    if (!t.section_id || !name) continue;
    const names = teachers.get(t.section_id) ?? [];
    if (!names.includes(name)) names.push(name);
    teachers.set(t.section_id, names);
  }

  return {
    id: level.id,
    name: level.name,
    sessionId,
    openToday,
    sections: sections.map((s) => {
      const children = [...new Set(placed.filter((p) => p.section_id === s.id).map((p) => p.student_id))];
      return {
        id: s.id,
        label: sectionLabel({ name: level.name, shortName: level.short_name }, s.name),
        classTeachers: teachers.get(s.id) ?? [],
        counts: countDay(
          children.map((child) => {
            const status = statusOf.get(`${s.id}|${child}`);
            return status && isAttendanceStatus(status) ? status : null;
          }),
        ),
      };
    }),
  };
}

/** A child of the Section, by roll number, with today's mark (null: not marked). */
export type SectionChild = { studentId: string; name: string; rollNo: string | null; status: AttendanceStatus | null };

export type SectionView = {
  id: string;
  label: string;
  classId: string;
  className: string;
  /** The session the Section belongs to, whose terms its attendance is counted in. */
  sessionId: string;
  /** Today's Class teachers, by name (usually one). */
  classTeachers: string[];
  /** Whether today is a school day for the Section's Class (the school calendar). */
  openToday: boolean;
  children: SectionChild[];
  counts: DayCounts;
  /** Who took today's register, earliest first; a mark nobody signed in made names nobody. */
  takenBy: string[];
};

/**
 * One Section of the school, for its page in Classes: its Class, its Class
 * teachers today, the children placed in it today by roll number with
 * today's register; null when the Section isn't the school's. A Section of an
 * earlier session still opens (a pinned page), with whoever is placed in it
 * today, usually nobody.
 */
export async function readSectionView(actor: StaffActor, sectionId: string, today: string): Promise<SectionView | null> {
  const { supabase: db, schoolId } = actor;
  const section = readData(
    await db.from("sections").select("id, name, session_id, class_levels(id, name, short_name)").eq("school_id", schoolId).eq("id", sectionId).maybeSingle(),
  );
  const level = section?.class_levels as { id: string; name: string; short_name: string } | null | undefined;
  if (!section || !level) return null;

  const [placesRead, marksRead, teachersRead, calendars] = await Promise.all([
    db
      .from("enrollments")
      .select("student_id, roll_no, valid_from, valid_to, students(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    db
      .from("attendance")
      .select("student_id, status, marked_at, marker:staff!attendance_marked_by_fkey(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .eq("day", today),
    db
      .from("responsibility_assignments")
      .select("valid_from, staff(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .eq("code", "class_teacher")
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: true }),
    // Read as the caller's own client, not the request's cookies: the
    // handover PDF route (app/api/handover/[staffId]/pdf) reaches this read
    // with a bearer-token session, where a cookie read goes out signed out.
    readSchoolCalendars(db, schoolId),
  ]);

  const marks = readData(marksRead) ?? [];
  const statusOf = new Map(marks.map((m) => [m.student_id, m.status] as const));
  const children = onePlacePerChild(readData(placesRead) ?? [])
    .map((p) => {
      const status = statusOf.get(p.student_id);
      return {
        studentId: p.student_id,
        name: (p.students as { full_name: string } | null)?.full_name ?? "",
        rollNo: p.roll_no,
        status: status && isAttendanceStatus(status) ? status : null,
      };
    })
    .sort(compareRoll);
  const placed = new Set(children.map((c) => c.studentId));
  const takenBy = marks
    .filter((m) => placed.has(m.student_id) && m.marked_at && (m.marker as { full_name: string | null } | null)?.full_name)
    .sort((a, b) => (a.marked_at! < b.marked_at! ? -1 : 1))
    .map((m) => (m.marker as { full_name: string }).full_name)
    .filter((name, i, all) => all.indexOf(name) === i);
  const classTeachers = (readData(teachersRead) ?? [])
    .map((t) => (t.staff as { full_name: string | null } | null)?.full_name)
    .filter((name, i, all): name is string => Boolean(name) && all.indexOf(name) === i);

  return {
    id: section.id,
    label: sectionLabel({ name: level.name, shortName: level.short_name }, section.name),
    classId: level.id,
    className: level.name,
    sessionId: section.session_id,
    classTeachers,
    openToday: schoolDayIn(calendars, today, level.id).open,
    children,
    counts: countDay(children.map((c) => c.status)),
    takenBy,
  };
}
