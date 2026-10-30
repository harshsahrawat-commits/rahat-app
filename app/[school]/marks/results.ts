/**
 * Published results, read for the people who see them (step 1's marks flow):
 * a Section's, subject by subject and child by child, for "Your Class" and for
 * "Results you can see" under Marks; and one child's, for the Marks part of
 * their page under Students.
 *
 * Only published tests are read here, and the table rules decide which of
 * their marks come back: a Class teacher gets her Section's children in every
 * subject, the principal, office and counsellor every child, a head of
 * department their subject (assessments_read, marks_read; #64). The class
 * average is the whole group's, from the database (test_average), empty below
 * five marks. A failed read throws (readData; #75).
 *
 * Server-only.
 */

import { compareRoll, todayInIndia } from "@/lib/attendance/register";
import { markValue, type MarkValue } from "@/lib/marks/sheet";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

export type ResultTest = {
  id: string;
  name: string;
  conductedOn: string | null;
  maxMarks: number;
  average: number | null;
};

export type ResultSubject = { subject: string; tests: ResultTest[] };

export type ResultChild = { studentId: string; name: string; rollNo: string | null };

export type SectionResults = {
  sectionId: string;
  label: string;
  children: ResultChild[];
  subjects: ResultSubject[];
  /** Each test's marks, child by child; a child the person may not see is simply absent from it. */
  marks: Map<string, Map<string, MarkValue>>;
};

async function averages(actor: StaffActor, testIds: readonly string[]): Promise<Map<string, number | null>> {
  const answers = await Promise.all(
    testIds.map(async (id) => {
      const row = (readData(await actor.supabase.rpc("test_average", { p_test: id })) ?? [])[0];
      return [id, row?.class_average === null || row?.class_average === undefined ? null : Number(row.class_average)] as const;
    }),
  );
  return new Map(answers);
}

/** The subject of each group named. */
async function subjectsOfGroups(actor: StaffActor, groupIds: readonly string[]): Promise<Map<string, string>> {
  if (groupIds.length === 0) return new Map();
  const { supabase, schoolId } = actor;
  const [groupsRes, subjectsRes] = await Promise.all([
    supabase.from("teaching_groups").select("id, subject_id").eq("school_id", schoolId).in("id", [...groupIds]),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
  ]);
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  return new Map((readData(groupsRes) ?? []).map((g) => [g.id, subjectName.get(g.subject_id) ?? ""] as const));
}

/** A Section's label, or null when the address names no Section of the school. */
export async function readSectionLabel(actor: StaffActor, sectionId: string): Promise<string | null> {
  const section = readData(
    await actor.supabase
      .from("sections")
      .select("id, name, class_levels(name, short_name)")
      .eq("school_id", actor.schoolId)
      .eq("id", sectionId)
      .maybeSingle(),
  );
  if (!section?.class_levels) return null;
  return sectionLabel({ name: section.class_levels.name, shortName: section.class_levels.short_name }, section.name);
}

/** A Section's published results, or null when the address names no Section of the school. */
export async function readSectionResults(actor: StaffActor, sectionId: string): Promise<SectionResults | null> {
  const { supabase, schoolId } = actor;
  const label = await readSectionLabel(actor, sectionId);
  if (label === null) return null;
  const today = todayInIndia();

  const [linksRes, placesRes] = await Promise.all([
    supabase.from("teaching_group_sections").select("teaching_group_id").eq("school_id", schoolId).eq("section_id", sectionId),
    supabase
      .from("enrollments")
      .select("student_id, roll_no, students(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
  ]);
  const groupIds = [...new Set((readData(linksRes) ?? []).map((l) => l.teaching_group_id))];
  const children: ResultChild[] = (readData(placesRes) ?? [])
    .map((p) => ({ studentId: p.student_id, name: p.students?.full_name ?? "", rollNo: p.roll_no }))
    .sort(compareRoll);

  const tests =
    groupIds.length === 0
      ? []
      : (readData(
          await supabase
            .from("assessments")
            .select("id, name, conducted_on, max_marks, teaching_group_id")
            .eq("school_id", schoolId)
            .in("teaching_group_id", groupIds)
            .not("published_at", "is", null)
            .is("archived_at", null)
            .order("conducted_on", { ascending: true, nullsFirst: false })
            .order("name"),
        ) ?? []);
  const childIds = children.map((c) => c.studentId);
  const [marksRows, subjectOf, average] = await Promise.all([
    tests.length === 0 || childIds.length === 0
      ? Promise.resolve([])
      : supabase
          .from("marks")
          .select("assessment_id, student_id, status, obtained_marks")
          .eq("school_id", schoolId)
          .in(
            "assessment_id",
            tests.map((t) => t.id),
          )
          .in("student_id", childIds)
          .then((r) => readData(r) ?? []),
    subjectsOfGroups(actor, [...new Set(tests.map((t) => t.teaching_group_id))]),
    averages(
      actor,
      tests.map((t) => t.id),
    ),
  ]);

  const marks = new Map<string, Map<string, MarkValue>>();
  for (const m of marksRows) {
    const byChild = marks.get(m.assessment_id) ?? new Map<string, MarkValue>();
    byChild.set(m.student_id, markValue(m));
    marks.set(m.assessment_id, byChild);
  }
  const bySubject = new Map<string, ResultTest[]>();
  for (const t of tests) {
    const subject = subjectOf.get(t.teaching_group_id) ?? "";
    bySubject.set(subject, [
      ...(bySubject.get(subject) ?? []),
      { id: t.id, name: t.name, conductedOn: t.conducted_on, maxMarks: Number(t.max_marks), average: average.get(t.id) ?? null },
    ]);
  }
  const subjects = [...bySubject.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([subject, list]) => ({ subject, tests: list }));
  return { sectionId, label, children, subjects, marks };
}

export type ChildResult = ResultTest & { subject: string; mark: MarkValue };

/** One child's published results the person may see, newest first. */
export async function readChildResults(actor: StaffActor, studentId: string): Promise<ChildResult[]> {
  const { supabase, schoolId } = actor;
  const marks = readData(await supabase.from("marks").select("assessment_id, status, obtained_marks").eq("school_id", schoolId).eq("student_id", studentId)) ?? [];
  if (marks.length === 0) return [];
  const tests =
    readData(
      await supabase
        .from("assessments")
        .select("id, name, conducted_on, max_marks, teaching_group_id")
        .eq("school_id", schoolId)
        .in(
          "id",
          marks.map((m) => m.assessment_id),
        )
        .not("published_at", "is", null)
        .is("archived_at", null),
    ) ?? [];
  const [subjectOf, average] = await Promise.all([
    subjectsOfGroups(actor, [...new Set(tests.map((t) => t.teaching_group_id))]),
    averages(
      actor,
      tests.map((t) => t.id),
    ),
  ]);
  const markOf = new Map(marks.map((m) => [m.assessment_id, m] as const));
  return tests
    .map((t) => ({
      id: t.id,
      name: t.name,
      conductedOn: t.conducted_on,
      maxMarks: Number(t.max_marks),
      average: average.get(t.id) ?? null,
      subject: subjectOf.get(t.teaching_group_id) ?? "",
      mark: markValue(markOf.get(t.id)),
    }))
    .sort(
      (a, b) =>
        (b.conductedOn ?? "").localeCompare(a.conductedOn ?? "") || a.subject.localeCompare(b.subject, "en") || a.name.localeCompare(b.name, "en"),
    );
}

export type ResultSection = { id: string; label: string };

/**
 * The Sections whose published results the person sees, in the school's
 * order, this session's only: every group the database lets them see
 * published tests of (groups_i_see_published), through the Sections it draws
 * on. The Sections they are Class teacher of are left out, being in "Your
 * Class" (the owner, 29 October 2026).
 */
export async function readResultSections(actor: StaffActor, leaveOut: readonly string[]): Promise<ResultSection[]> {
  const { supabase, schoolId } = actor;
  const groupIds = readData(await supabase.rpc("groups_i_see_published")) ?? [];
  if (groupIds.length === 0) return [];
  const links =
    readData(await supabase.from("teaching_group_sections").select("section_id").eq("school_id", schoolId).in("teaching_group_id", groupIds)) ?? [];
  const ids = [...new Set(links.map((l) => l.section_id))].filter((id) => !leaveOut.includes(id));
  if (ids.length === 0) return [];
  const today = todayInIndia();
  const sections =
    readData(
      await supabase
        .from("sections")
        .select("id, name, class_levels(name, short_name, sort_order), academic_sessions(starts_on, ends_on)")
        .eq("school_id", schoolId)
        .in("id", ids),
    ) ?? [];
  return sections
    .filter((s) => s.class_levels && s.academic_sessions && s.academic_sessions.starts_on <= today && s.academic_sessions.ends_on >= today)
    .map((s) => ({
      id: s.id,
      label: sectionLabel({ name: s.class_levels!.name, shortName: s.class_levels!.short_name }, s.name),
      order: s.class_levels!.sort_order,
      name: s.name ?? "",
    }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "en", { numeric: true }))
    .map(({ id, label }) => ({ id, label }));
}
