/**
 * The reads behind Remarks (step 1's remarks flow): the classes a person
 * writes remarks for, a class's children with who has a remark, the Class
 * teacher's view of her Section, one child's remark with the "About the
 * child" panel, and the remarks on a child's page.
 *
 * Who sees what is the database's answer, never this file's: the table rule
 * on remarks hands back the writer's own, every remark about the children of
 * a Class teacher's Section, and shared remarks to whoever sees the child's
 * details; remark_child_results() and remark_child_siblings() hand the panel
 * only what the writer may see (migration 20261030130000; the brothers and
 * sisters only to the child's Class teacher, the principal and the admin,
 * migration 20261208120000). A failed read
 * throws (readData), so a page never shows "Not written yet" for a read that
 * failed (#75).
 *
 * Server-only.
 */

import { todayInIndia, compareRoll, isAttendanceStatus } from "@/lib/attendance/register";
import { ownNotes, resultsByYear, summariseAttendance, type AttendanceSummary, type ResultYear } from "@/lib/remarks/about";
import { aboutChild } from "@/lib/memory/operations";
import type { NoteView } from "@/components/memory/note-views";
import { sectionLabel } from "@/lib/school/labels";
import { codesForChild, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { forChildren } from "@/lib/documents/section-cards";
import { describeGroups, type MarkGroup } from "../marks/read";
import { siblingFromRow, type Sibling } from "./copy";
import { readMyClassSections, type ClassSection } from "../your-class/read";

/** The groups the person teaches today, in the school's order. */
export async function readRemarkGroups(actor: StaffActor): Promise<MarkGroup[]> {
  const ids = readData(await actor.supabase.rpc("groups_i_teach")) ?? [];
  return describeGroups(actor, ids);
}

/** Whether the person holds "Write remarks about children" anywhere in the school. */
export function writesRemarks(actor: StaffActor): boolean {
  return actor.codes.includes("remarks.write");
}

export type RosterRow = {
  studentId: string;
  name: string;
  rollNo: string | null;
  /** "4-B", for a group that draws on more than one Section. */
  section: string;
};

/** The children placed today, with their roll number and Section, in the order a register calls them. */
async function readPlaces(actor: StaffActor, studentIds: readonly string[]): Promise<RosterRow[]> {
  if (studentIds.length === 0) return [];
  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const [studentsRes, placesRes] = await Promise.all([
    supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", [...studentIds]),
    supabase
      .from("enrollments")
      .select("student_id, roll_no, sections(name, class_levels(name, short_name, sort_order))")
      .eq("school_id", schoolId)
      .in("student_id", [...studentIds])
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
  ]);
  const nameOf = new Map((readData(studentsRes) ?? []).map((s) => [s.id, s.full_name] as const));
  const placeOf = new Map(
    (readData(placesRes) ?? []).map((p) => {
      const k = p.sections?.class_levels;
      return [
        p.student_id,
        {
          rollNo: p.roll_no,
          section: k ? sectionLabel({ name: k.name, shortName: k.short_name }, p.sections?.name ?? null) : "",
          order: k?.sort_order ?? Number.MAX_SAFE_INTEGER,
        },
      ] as const;
    }),
  );
  return studentIds
    .map((id) => {
      const place = placeOf.get(id);
      return { studentId: id, name: nameOf.get(id) ?? "", rollNo: place?.rollNo ?? null, section: place?.section ?? "", order: place?.order ?? 0 };
    })
    .sort((a, b) => a.order - b.order || a.section.localeCompare(b.section, "en", { numeric: true }) || compareRoll(a, b))
    .map(({ studentId, name, rollNo, section }) => ({ studentId, name, rollNo, section }));
}

export type GroupRosterRow = RosterRow & {
  /** How many open remarks the person has written about the child in the group's subject: several through the term (audit F-267). */
  mine: number;
};

/** A group's children today, each with how many open remarks the person has written about them in the group's subject. */
export async function readGroupRoster(actor: StaffActor, group: MarkGroup): Promise<GroupRosterRow[]> {
  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const members =
    readData(
      await supabase
        .from("subject_enrollments")
        .select("student_id")
        .eq("school_id", schoolId)
        .eq("teaching_group_id", group.id)
        .eq("status", "active")
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  const ids = [...new Set(members.map((m) => m.student_id))];
  if (ids.length === 0) return [];
  // A page at a time: with several remarks per subject (audit F-267) they can pass the 1,000 rows one request answers.
  const [rows, mineRows] = await Promise.all([
    readPlaces(actor, ids),
    forChildren(ids, (piece, from, to) =>
      supabase
        .from("remarks")
        .select("id, student_id")
        .eq("school_id", schoolId)
        .eq("writer_staff_id", actor.staffId)
        .eq("subject_id", group.subjectId)
        .is("shared_at", null)
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
  ]);
  const mine = new Map<string, number>();
  for (const r of mineRows) mine.set(r.student_id, (mine.get(r.student_id) ?? 0) + 1);
  return rows.map((r) => ({ ...r, mine: mine.get(r.studentId) ?? 0 }));
}

export type SectionRosterRow = RosterRow & {
  /** How many open remarks the Class teacher has written about the child as a whole. */
  mine: number;
  /** Who else has written: each subject, and anyone's remark about the child as a whole by name. */
  written: string[];
  /** The child's subjects with no remark yet. */
  notYet: string[];
};

export type SectionRoster = {
  rows: SectionRosterRow[];
  /** Every open remark about the Section's children, by every writer: what Share would share. */
  open: number;
  /** How many of the children those remarks are about. */
  openChildren: number;
};

/** The children of a Class teacher's Section today, with who has written about each. */
export async function readSectionRoster(actor: StaffActor, sectionId: string): Promise<SectionRoster> {
  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const placed =
    readData(
      await supabase
        .from("enrollments")
        .select("student_id")
        .eq("school_id", schoolId)
        .eq("section_id", sectionId)
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  const ids = [...new Set(placed.map((p) => p.student_id))];
  if (ids.length === 0) return { rows: [], open: 0, openChildren: 0 };
  const [rows, remarks, takingRes, subjectsRes] = await Promise.all([
    readPlaces(actor, ids),
    // Every open remark of the Section, a page at a time: what Share shares, which several remarks per subject (audit F-267) can take past 1,000 rows.
    forChildren(ids, (piece, from, to) =>
      supabase
        .from("remarks")
        .select("id, student_id, writer_staff_id, writer_name, subject_id")
        .eq("school_id", schoolId)
        .is("shared_at", null)
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("subject_enrollments")
      .select("student_id, subject_id")
      .eq("school_id", schoolId)
      .eq("status", "active")
      .in("student_id", ids)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
  ]);
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const taking = new Map<string, Set<string>>();
  for (const t of readData(takingRes) ?? []) {
    taking.set(t.student_id, (taking.get(t.student_id) ?? new Set()).add(t.subject_id));
  }
  const byName = (a: string, b: string) => a.localeCompare(b, "en");
  return {
    rows: rows.map((r) => {
      const about = remarks.filter((m) => m.student_id === r.studentId);
      const mine = about.filter((m) => m.writer_staff_id === actor.staffId && m.subject_id === null).length;
      const writtenSubjects = new Set(about.flatMap((m) => (m.subject_id ? [m.subject_id] : [])));
      // Anyone else's remarks about the child as a whole, each writer named once however many they wrote.
      const others = [...new Set(about.filter((m) => m.subject_id === null && m.writer_staff_id !== actor.staffId).map((m) => m.writer_name))];
      const subjects = [...(taking.get(r.studentId) ?? [])];
      return {
        ...r,
        mine,
        written: [...[...writtenSubjects].map((s) => subjectName.get(s) ?? "").filter(Boolean).sort(byName), ...others.sort(byName)],
        notYet: subjects
          .filter((s) => !writtenSubjects.has(s))
          .map((s) => subjectName.get(s) ?? "")
          .filter(Boolean)
          .sort(byName),
      };
    }),
    open: remarks.length,
    openChildren: new Set(remarks.map((m) => m.student_id)).size,
  };
}

/** For Your Class: how many children have a remark of the Class teacher's own, and how many remarks others have written. */
export async function readSectionRemarkCounts(actor: StaffActor, studentIds: readonly string[]): Promise<{ mine: number; others: number }> {
  if (studentIds.length === 0) return { mine: 0, others: 0 };
  const remarks = await forChildren(studentIds, (piece, from, to) =>
    actor.supabase
      .from("remarks")
      .select("id, student_id, writer_staff_id, subject_id")
      .eq("school_id", actor.schoolId)
      .is("shared_at", null)
      .in("student_id", piece)
      .order("id")
      .range(from, to),
  );
  const mine = remarks.filter((r) => r.writer_staff_id === actor.staffId && r.subject_id === null);
  return { mine: new Set(mine.map((r) => r.student_id)).size, others: remarks.length - mine.length };
}

/**
 * The names of the children placed in a Section today that the person may
 * see, for writing a child's name spoken into a remark as the school writes
 * it (#1550, the owner, 22 December 2026: only what that teacher can already
 * open). The table rules decide who comes back, never this read; a child who
 * has left the Section, or joins it later, is not among them.
 */
export async function readSectionNames(actor: StaffActor, sectionId: string, today = todayInIndia()): Promise<string[]> {
  const { supabase, schoolId } = actor;
  const placed =
    readData(
      await supabase
        .from("enrollments")
        .select("student_id")
        .eq("school_id", schoolId)
        .eq("section_id", sectionId)
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`),
    ) ?? [];
  const ids = [...new Set(placed.map((p) => p.student_id))];
  if (ids.length === 0) return [];
  const students = readData(await supabase.from("students").select("full_name").eq("school_id", schoolId).in("id", ids)) ?? [];
  return students.map((s) => s.full_name);
}

/**
 * The names a name spoken into a child's remark is written against: the
 * child's own, and the classmates of the child's Section today (`readSectionNames`),
 * so "Savik helped Aadya" becomes "Souvik helped Aadhya" when they are in it.
 */
export async function readKnownNames(actor: StaffActor, child: { name: string; sectionId: string | null }, today = todayInIndia()): Promise<string[]> {
  if (child.sectionId === null) return [child.name];
  return [child.name, ...(await readSectionNames(actor, child.sectionId, today))];
}

/** The child a remark is about, their Section and the names around them, for a name Rahat could not place (lib/speech/meant-page.ts). */
export type RemarkNames = { name: string; section: string | null; classTeacher: boolean; known: string[] };

/** Null when the address names no child of the school, or the person may not write a remark about this one, as `readWritePage` has it. */
export async function readRemarkNames(actor: StaffActor, studentId: string, today = todayInIndia()): Promise<RemarkNames | null> {
  const { supabase, schoolId } = actor;
  const [studentRes, codes] = await Promise.all([
    supabase.from("students").select("full_name").eq("school_id", schoolId).eq("id", studentId).maybeSingle(),
    codesForChild(actor, studentId),
  ]);
  const student = readData(studentRes);
  if (!student || !codes.includes("remarks.write")) return null;
  const [place, mySections] = await Promise.all([readPlaceToday(actor, studentId, today), readMyClassSections(actor)]);
  return {
    name: student.full_name,
    section: place?.label ?? null,
    classTeacher: !!place && mySections.some((s) => s.id === place.sectionId),
    known: await readKnownNames(actor, { name: student.full_name, sectionId: place?.sectionId ?? null }, today),
  };
}

/** The Section a child is placed in on a day, and its name ("3-A"); null when in none. */
async function readPlaceToday(actor: StaffActor, studentId: string, today: string): Promise<{ sectionId: string; label: string | null } | null> {
  const place = readData(
    await actor.supabase
      .from("enrollments")
      .select("section_id, sections(name, class_levels(name, short_name))")
      .eq("school_id", actor.schoolId)
      .eq("student_id", studentId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("valid_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
  if (!place?.section_id) return null;
  const k = place.sections?.class_levels;
  return { sectionId: place.section_id, label: k ? sectionLabel({ name: k.name, shortName: k.short_name }, place.sections?.name ?? null) : null };
}

/** A remark the writer may write about the child: a subject they teach them, or the child as a whole. */
export type RemarkChoice = { subjectId: string | null; label: string };

/** One of the person's shared remarks about the child, with the day it was written and the day it was shared. */
export type EarlierRemark = { id: string; subject: string | null; body: string; writtenAt: string; sharedAt: string };

/**
 * "What you wrote before": the latest meeting first, and within one meeting in
 * the order they were written, so two English remarks of 10 and 17 December
 * read as what changed between them (review of #1614, audit F-267).
 */
export function earlierInOrder(remarks: readonly EarlierRemark[]): EarlierRemark[] {
  const at = (iso: string) => Date.parse(iso) || 0;
  return [...remarks].sort(
    (a, b) => at(b.sharedAt) - at(a.sharedAt) || at(a.writtenAt) - at(b.writtenAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** One of the person's open remarks about the child in the chosen subject, with the day it was written. */
export type OpenRemark = { id: string; body: string; writtenAt: string };

export type AboutChild = {
  /** Results in every subject (staff who see the child's published results), or only the writer's own. */
  seesEverySubject: boolean;
  results: ResultYear[];
  /** Null when the person does not see this child's register. */
  attendance: AttendanceSummary | null;
  earlier: EarlierRemark[];
  /** The teacher's own notes about the child that are still true, newest first; never the notes on record. */
  notes: NoteView[];
  siblings: Sibling[];
};

export type WritePage =
  | { kind: "refused"; name: string }
  | {
      kind: "write";
      name: string;
      firstName: string;
      section: string | null;
      /** The child's Section today, null when the child has none. */
      sectionId: string | null;
      choices: RemarkChoice[];
      chosen: RemarkChoice;
      /** The person's open remarks about the child in the chosen subject, oldest first: several through the term (audit F-267). */
      mine: OpenRemark[];
      /** The one of them being changed (?remark=), or null for the box that writes a new one. */
      remark: { id: string; body: string } | null;
      /** Every remark of the person's about the child not shared yet, in any subject: unsaved words for any other are let go (./draft.ts). */
      openIds: string[];
      /** When openIds was read (the server's clock, in milliseconds): a page the browser's Back button shows is older than words typed since (#1647). */
      drawnAt: number;
      about: AboutChild;
    };

/** The first word of a child's name, as the screens call a child. */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

/**
 * One child's remark page for the signed-in person: which remarks they may
 * write about the child (each subject they teach the child today, and the
 * child as a whole for the child's Class teacher or someone who teaches the
 * child no subject), the one asked for, their open remarks in it, oldest
 * first, the one of them being changed if the address names it (?remark=),
 * which of their remarks about the child in any subject are still open, and
 * the "About the child" panel. Null when the address names no child of the
 * school.
 */
export async function readWritePage(
  actor: StaffActor,
  studentId: string,
  asked: string | undefined,
  changing?: string,
): Promise<WritePage | null> {
  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const student = readData(await supabase.from("students").select("id, full_name").eq("school_id", schoolId).eq("id", studentId).maybeSingle());
  if (!student) return null;
  const codes = await codesForChild(actor, studentId);
  if (!codes.includes("remarks.write")) return { kind: "refused", name: student.full_name };

  const [place, mySections, teachingRes] = await Promise.all([
    readPlaceToday(actor, studentId, today),
    readMyClassSections(actor),
    supabase.rpc("groups_i_teach"),
  ]);
  const section = place?.label ?? null;
  const classTeacher = !!place && mySections.some((s: ClassSection) => s.id === place.sectionId);
  const myGroups = readData(teachingRes) ?? [];
  const taught =
    myGroups.length === 0
      ? []
      : (readData(
          await supabase
            .from("subject_enrollments")
            .select("subject_id, subjects(name)")
            .eq("school_id", schoolId)
            .eq("student_id", studentId)
            .eq("status", "active")
            .in("teaching_group_id", myGroups)
            .lte("valid_from", today)
            .or(`valid_to.is.null,valid_to.gte.${today}`),
        ) ?? []);
  const subjects = new Map<string, string>();
  for (const t of taught) subjects.set(t.subject_id, t.subjects?.name ?? "");
  const subjectChoices: RemarkChoice[] = [...subjects.entries()]
    .map(([subjectId, label]) => ({ subjectId, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "en"));
  const whole: RemarkChoice = { subjectId: null, label: "" };
  const choices = classTeacher || subjectChoices.length === 0 ? [whole, ...subjectChoices] : subjectChoices;
  const chosen = (asked === "whole" ? choices.find((c) => c.subjectId === null) : choices.find((c) => c.subjectId === asked)) ?? choices[0];

  let remarkQuery = supabase
    .from("remarks")
    .select("id, body, written_at")
    .eq("school_id", schoolId)
    .eq("student_id", studentId)
    .eq("writer_staff_id", actor.staffId)
    .is("shared_at", null);
  remarkQuery = (chosen.subjectId === null ? remarkQuery.is("subject_id", null) : remarkQuery.eq("subject_id", chosen.subjectId))
    .order("written_at")
    .order("id");
  const sees = { attendance: codes.includes("attendance.see") || codes.includes("attendance.mark") };

  // Taken before the reads, so the page never counts itself newer than what it read.
  const drawnAt = Date.now();
  const [remarkRes, openRes, resultsRes, earlierRes, siblingsRes, schoolRes, subjectsRes, noteRows] = await Promise.all([
    remarkQuery,
    supabase
      .from("remarks")
      .select("id")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .eq("writer_staff_id", actor.staffId)
      .is("shared_at", null),
    supabase.rpc("remark_child_results", { p_student: studentId }),
    supabase
      .from("remarks")
      .select("id, subject_id, body, written_at, shared_at")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .eq("writer_staff_id", actor.staffId)
      .not("shared_at", "is", null)
      .order("shared_at", { ascending: false })
      .order("written_at")
      .order("id"),
    supabase.rpc("remark_child_siblings", { p_student: studentId }),
    sees.attendance ? supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle() : null,
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
    // The teacher's own diary about the child, and the notes on record,
    // which ownNotes leaves out (the memory plan, Q4).
    aboutChild(supabase, schoolId, studentId),
  ]);
  const sessionId = schoolRes ? (readData(schoolRes)?.current_session_id ?? null) : null;
  const days =
    sees.attendance && sessionId
      ? (readData(
          await supabase
            .from("attendance")
            .select("day, status")
            .eq("school_id", schoolId)
            .eq("student_id", studentId)
            .eq("session_id", sessionId),
        ) ?? [])
      : [];
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const mine = (readData(remarkRes) ?? []).map((r) => ({ id: r.id, body: r.body, writtenAt: r.written_at }));
  const remark = mine.find((r) => r.id === changing) ?? null;

  return {
    kind: "write",
    name: student.full_name,
    firstName: firstName(student.full_name),
    section,
    sectionId: place?.sectionId ?? null,
    choices,
    chosen,
    mine,
    remark: remark ? { id: remark.id, body: remark.body } : null,
    openIds: (readData(openRes) ?? []).map((r) => r.id),
    drawnAt,
    about: {
      seesEverySubject: codes.includes("marks.see_published"),
      results: resultsByYear(readData(resultsRes) ?? []),
      attendance: sees.attendance
        ? summariseAttendance(days.flatMap((d) => (isAttendanceStatus(d.status) ? [{ day: d.day, status: d.status }] : [])))
        : null,
      earlier: earlierInOrder(
        (readData(earlierRes) ?? []).map((r) => ({
          id: r.id,
          subject: r.subject_id ? (subjectName.get(r.subject_id) ?? null) : null,
          body: r.body,
          writtenAt: r.written_at,
          sharedAt: r.shared_at ?? "",
        })),
      ),
      notes: ownNotes(noteRows),
      siblings: (readData(siblingsRes) ?? []).map(siblingFromRow),
    },
  };
}

export type ChildRemark = {
  id: string;
  writer: string;
  subjectId: string | null;
  subject: string | null;
  body: string;
  /** When it was written (an ISO time); a writer may write several in one subject (audit F-267). */
  writtenAt: string;
  /** The person's own open remark: they may change it. */
  mine: boolean;
};

export type ChildRemarks = {
  open: ChildRemark[];
  /** Shared remarks by the day they were shared, newest first. */
  shared: { sharedAt: string; remarks: ChildRemark[] }[];
};

/** The remark about the child as a whole first, then the subjects by name, then each writer's in the order written. */
function wholeFirst(a: ChildRemark, b: ChildRemark): number {
  if (a.subject === null && b.subject !== null) return -1;
  if (a.subject !== null && b.subject === null) return 1;
  return (
    (a.subject ?? "").localeCompare(b.subject ?? "", "en") ||
    a.writer.localeCompare(b.writer, "en") ||
    a.writtenAt.localeCompare(b.writtenAt)
  );
}

/** The remarks about a child the person may read, for the child's page. */
export async function readChildRemarks(actor: StaffActor, studentId: string): Promise<ChildRemarks> {
  const { supabase, schoolId } = actor;
  const [remarkRows, subjectsRes] = await Promise.all([
    // A page at a time: with several remarks per subject (audit F-267) a child's remarks over the years can pass
    // the 1,000 rows one request answers. The open ones and each meeting's are sorted below, so pages go by id.
    forChildren([studentId], (piece, from, to) =>
      supabase
        .from("remarks")
        .select("id, writer_staff_id, writer_name, subject_id, body, written_at, shared_at")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
  ]);
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const open: ChildRemark[] = [];
  const shared = new Map<string, ChildRemark[]>();
  for (const r of remarkRows) {
    const remark: ChildRemark = {
      id: r.id,
      writer: r.writer_name,
      subjectId: r.subject_id,
      subject: r.subject_id ? (subjectName.get(r.subject_id) ?? null) : null,
      body: r.body,
      writtenAt: r.written_at,
      mine: r.shared_at === null && r.writer_staff_id === actor.staffId,
    };
    if (r.shared_at === null) open.push(remark);
    else shared.set(r.shared_at, [...(shared.get(r.shared_at) ?? []), remark]);
  }
  return {
    open: open.sort(wholeFirst),
    shared: [...shared.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([sharedAt, remarks]) => ({ sharedAt, remarks: remarks.sort(wholeFirst) })),
  };
}
