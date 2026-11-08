/**
 * The reads behind the marks items of "Waiting for you" and "For your
 * information" (lib/waiting/marks-items.ts): the tests a teacher still has to
 * mark, and the tests published for a Class teacher's Section in the last 30
 * days. The home page and the bell read them through app/[school]/waiting.ts
 * and app/[school]/information.ts.
 *
 * Who sees what is the database's answer: groups_i_mark() names the groups
 * whose marks the person keeps, and the table rules hand back only the tests
 * and marks the person may read (#64). A failed read throws (readData; #75),
 * so the bell never says nothing is waiting when Rahat does not know.
 *
 * Server-only.
 */

import { addDays } from "@/lib/attendance/register";
import { countSheet, markValue } from "@/lib/marks/sheet";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { INFO_DAYS } from "@/lib/waiting/information";
import type { PublishedTest, TestToMark } from "@/lib/waiting/marks-items";
import { readMyClassSections } from "../your-class/read";
import { describeGroups } from "./read";

/** The person's tests that have been held and are not yet published, with how far their marks have got. */
/**
 * Only the person's sign-in and the school are needed, so the Rahat bar's
 * calendar read (lib/agent/tools/my-calendar.ts) can hand in its own.
 */
export async function readTestsToMark(actor: Pick<StaffActor, "supabase" | "schoolId">, today: string): Promise<TestToMark[]> {
  const { supabase, schoolId } = actor;
  const groupIds = readData(await supabase.rpc("groups_i_mark")) ?? [];
  if (groupIds.length === 0) return [];
  const tests =
    readData(
      await supabase
        .from("assessments")
        .select("id, name, conducted_on, marks_due_on, teaching_group_id")
        .eq("school_id", schoolId)
        .in("teaching_group_id", groupIds)
        .is("published_at", null)
        .is("archived_at", null)
        .lte("conducted_on", today),
    ) ?? [];
  if (tests.length === 0) return [];
  const testIds = tests.map((t) => t.id);
  const ofGroups = [...new Set(tests.map((t) => t.teaching_group_id))];
  const [groups, membershipsRes, marksRes, sharesRes] = await Promise.all([
    describeGroups(actor, ofGroups),
    supabase
      .from("subject_enrollments")
      .select("teaching_group_id, student_id, valid_from, valid_to")
      .eq("school_id", schoolId)
      .in("teaching_group_id", ofGroups)
      .eq("status", "active"),
    supabase.from("marks").select("assessment_id, student_id, status, obtained_marks").eq("school_id", schoolId).in("assessment_id", testIds),
    // A test parents saw before, now unpublished again, is being corrected.
    supabase.from("assessment_releases").select("assessment_id").eq("school_id", schoolId).eq("step", "shared").in("assessment_id", testIds),
  ]);
  const labelOf = new Map(groups.map((g) => [g.id, g.label] as const));
  const classesOf = new Map(groups.map((g) => [g.id, g.classLevelIds] as const));
  const memberships = readData(membershipsRes) ?? [];
  const marks = readData(marksRes) ?? [];
  const sharedBefore = new Set((readData(sharesRes) ?? []).map((r) => r.assessment_id));
  return tests.flatMap((t) => {
    // A closed group drops out of describeGroups, and its tests with it.
    const label = labelOf.get(t.teaching_group_id);
    if (label === undefined) return [];
    const day = t.conducted_on ?? today;
    const children = [
      ...new Set(
        memberships
          .filter((m) => m.teaching_group_id === t.teaching_group_id && m.valid_from <= day && (m.valid_to === null || m.valid_to >= day))
          .map((m) => m.student_id),
      ),
    ];
    const byChild = new Map(marks.filter((m) => m.assessment_id === t.id).map((m) => [m.student_id, m] as const));
    return [
      {
        testId: t.id,
        name: t.name,
        groupLabel: label,
        conductedOn: t.conducted_on,
        marksDueOn: t.marks_due_on,
        classLevelIds: classesOf.get(t.teaching_group_id) ?? [],
        counts: countSheet(children.map((c) => markValue(byChild.get(c)))),
        correcting: sharedBefore.has(t.id),
      },
    ];
  });
}

/** The tests published in the last 30 days for the Sections the person is Class teacher of. */
export async function readPublishedForMyClass(actor: StaffActor, today: string): Promise<PublishedTest[]> {
  const { supabase, schoolId } = actor;
  const sections = await readMyClassSections(actor);
  if (sections.length === 0) return [];
  const links =
    readData(
      await supabase
        .from("teaching_group_sections")
        .select("teaching_group_id, section_id")
        .eq("school_id", schoolId)
        .in(
          "section_id",
          sections.map((s) => s.id),
        ),
    ) ?? [];
  const groupIds = [...new Set(links.map((l) => l.teaching_group_id))];
  if (groupIds.length === 0) return [];
  // Midnight in India on the first of the 30 days, as a moment.
  const since = new Date(`${addDays(today, -(INFO_DAYS - 1))}T00:00:00+05:30`).toISOString();
  const tests =
    readData(
      await supabase
        .from("assessments")
        .select("id, name, max_marks, published_at, published_by, teaching_group_id")
        .eq("school_id", schoolId)
        .in("teaching_group_id", groupIds)
        .gte("published_at", since)
        .is("archived_at", null),
    ) ?? [];
  if (tests.length === 0) return [];
  const staffIds = [...new Set(tests.map((t) => t.published_by).filter((x): x is string => !!x))];
  const [groupsRes, subjectsRes, staffRes, averages] = await Promise.all([
    supabase.from("teaching_groups").select("id, subject_id").eq("school_id", schoolId).in("id", groupIds),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
    staffIds.length === 0
      ? Promise.resolve(null)
      : supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", staffIds),
    Promise.all(
      tests.map(async (t) => {
        const row = (readData(await supabase.rpc("test_average", { p_test: t.id })) ?? [])[0];
        return [t.id, row?.class_average == null ? null : Number(row.class_average)] as const;
      }),
    ),
  ]);
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const subjectOf = new Map((readData(groupsRes) ?? []).map((g) => [g.id, subjectName.get(g.subject_id) ?? ""] as const));
  const staffName = new Map((staffRes ? (readData(staffRes) ?? []) : []).map((s) => [s.id, s.full_name] as const));
  const averageOf = new Map(averages);
  const labelOf = new Map(sections.map((s) => [s.id, s.label] as const));
  return tests.flatMap((t) => {
    if (!t.published_at) return [];
    // The person's own Sections the group draws on, in the school's order: one note for the test.
    const where = sections
      .filter((s) => links.some((l) => l.teaching_group_id === t.teaching_group_id && l.section_id === s.id))
      .map((s) => labelOf.get(s.id)!);
    return [
      {
        testId: t.id,
        name: t.name,
        subject: subjectOf.get(t.teaching_group_id) ?? "",
        sectionLabel: where.join(" and "),
        publishedAt: t.published_at,
        publishedBy: t.published_by ? (staffName.get(t.published_by) ?? null) : null,
        average: averageOf.get(t.id) ?? null,
        maxMarks: Number(t.max_marks),
      },
    ];
  });
}
