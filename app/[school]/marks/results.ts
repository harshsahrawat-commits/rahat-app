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
 * A child with years of marks has hundreds of tests, so no request names more
 * than IDS_PER_READ ids (a longer address is refused, "URI too long": #442,
 * #456), lists of marks are read a page at a time past PostgREST's cap of
 * 1,000 rows, and the class averages are asked for a few tests at a time.
 *
 * Server-only.
 */

import { compareRoll, todayInIndia } from "@/lib/attendance/register";
import { markValue, type MarkValue } from "@/lib/marks/sheet";
import { sectionLabel } from "@/lib/school/labels";
import { onePlacePerChild } from "@/lib/school/one-place";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

/** What the reads of a Section's results need of the person: their own sign-in and the school (a page's StaffActor, or the Rahat bar's context). */
export type ResultsReader = Pick<StaffActor, "supabase" | "schoolId">;

export type ResultTest = {
  id: string;
  name: string;
  conductedOn: string | null;
  maxMarks: number;
  /** The class average from the database (test_average); null below five marks, or when it wasn't asked for. */
  average: number | null;
  /** The term the teacher put the test in; a test with none counts in the term its date falls in (testInTerm). */
  termId: string | null;
  /** The subject of the test's group, which the Section's "How it is doing" pages are addressed by. */
  subjectId: string | null;
};

export type ResultSubject = { subject: string; tests: ResultTest[] };

export type ResultChild = { studentId: string; name: string; rollNo: string | null };

export type SectionResults = {
  sectionId: string;
  label: string;
  children: ResultChild[];
  subjects: ResultSubject[];
  /**
   * Each test's marks, child by child; a child the person may not see is simply
   * absent from it. A child who was in the test's group on its day and has no
   * mark (published with gaps, audit F-268) is there as "none".
   */
  marks: Map<string, Map<string, MarkValue>>;
};

/** Ids one request names: a short enough address (#442, #456). */
export const IDS_PER_READ = 50;
/** Class averages asked for at once: one call each, so a child's hundreds of tests are not hundreds of calls together. */
const AVERAGES_AT_ONCE = 20;
// What we ask PostgREST for in one response; it may hand back fewer.
const PAGE_SIZE = 1000;

/** A list cut into pieces of at most `size`. */
export function inPieces<T>(list: readonly T[], size = IDS_PER_READ): T[][] {
  const pieces: T[][] = [];
  for (let i = 0; i < list.length; i += size) pieces.push(list.slice(i, i + size));
  return pieces;
}

/**
 * Every row of a read, page by page until an empty page (lib/register.ts says
 * why a short page proves nothing). `page` builds the same ordered query for
 * the rows from..to.
 */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const got = readData(await page(from, from + PAGE_SIZE - 1)) ?? [];
    if (got.length === 0) break;
    rows.push(...got);
    from += got.length;
  }
  return rows;
}

async function averages(actor: ResultsReader, testIds: readonly string[]): Promise<Map<string, number | null>> {
  const answers: (readonly [string, number | null])[] = [];
  for (const piece of inPieces(testIds, AVERAGES_AT_ONCE)) {
    answers.push(
      ...(await Promise.all(
        piece.map(async (id) => {
          const row = (readData(await actor.supabase.rpc("test_average", { p_test: id })) ?? [])[0];
          return [id, row?.class_average === null || row?.class_average === undefined ? null : Number(row.class_average)] as const;
        }),
      )),
    );
  }
  return new Map(answers);
}

/** The subject of each group named. */
async function subjectsOfGroups(actor: ResultsReader, groupIds: readonly string[]): Promise<Map<string, { id: string; name: string }>> {
  if (groupIds.length === 0) return new Map();
  const { supabase, schoolId } = actor;
  const [groups, subjectsRes] = await Promise.all([
    Promise.all(
      inPieces(groupIds).map(
        async (ids) => readData(await supabase.from("teaching_groups").select("id, subject_id").eq("school_id", schoolId).in("id", ids)) ?? [],
      ),
    ),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
  ]);
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  return new Map(groups.flat().map((g) => [g.id, { id: g.subject_id, name: subjectName.get(g.subject_id) ?? "" }] as const));
}

/** A Section's label, or null when the address names no Section of the school. */
export async function readSectionLabel(actor: ResultsReader, sectionId: string): Promise<string | null> {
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

/**
 * A Section's published results, or null when the address names no Section of
 * the school. `averages: false` skips the class averages (one call per test)
 * for a page that works out its own from the marks.
 */
export async function readSectionResults(actor: ResultsReader, sectionId: string, opts: { averages?: boolean } = {}): Promise<SectionResults | null> {
  const { supabase, schoolId } = actor;
  const label = await readSectionLabel(actor, sectionId);
  if (label === null) return null;
  const today = todayInIndia();

  const [linksRes, placesRes] = await Promise.all([
    supabase.from("teaching_group_sections").select("teaching_group_id").eq("school_id", schoolId).eq("section_id", sectionId),
    supabase
      .from("enrollments")
      .select("student_id, roll_no, valid_from, valid_to, students(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
  ]);
  const groupIds = [...new Set((readData(linksRes) ?? []).map((l) => l.teaching_group_id))];
  // One entry per child, the newer place's roll number (#1076).
  const children: ResultChild[] = onePlacePerChild(readData(placesRes) ?? [])
    .map((p) => ({ studentId: p.student_id, name: p.students?.full_name ?? "", rollNo: p.roll_no }))
    .sort(compareRoll);

  const tests =
    groupIds.length === 0
      ? []
      : (readData(
          await supabase
            .from("assessments")
            .select("id, name, conducted_on, max_marks, teaching_group_id, term_id")
            .eq("school_id", schoolId)
            .in("teaching_group_id", groupIds)
            .not("published_at", "is", null)
            .is("archived_at", null)
            .order("conducted_on", { ascending: true, nullsFirst: false })
            .order("name"),
        ) ?? []);
  const childIds = children.map((c) => c.studentId);
  const testGroupIds = [...new Set(tests.map((t) => t.teaching_group_id))];
  const [marksRows, members, subjectOf, average] = await Promise.all([
    tests.length === 0 || childIds.length === 0
      ? Promise.resolve([])
      : Promise.all(
          inPieces(tests.map((t) => t.id)).map((ids) =>
            allRows((from, to) =>
              supabase
                .from("marks")
                .select("assessment_id, student_id, status, obtained_marks")
                .eq("school_id", schoolId)
                .in("assessment_id", ids)
                .in("student_id", childIds)
                .order("id", { ascending: true })
                .range(from, to),
            ),
          ),
        ).then((pieces) => pieces.flat()),
    // Who was in each test's group, so a child left blank reads "No mark yet"
    // and a child who joined later a dash (Harsh, 22 December 2026, audit F-268).
    // Rows the person may not read (subject_enrollments_read) are simply missing,
    // and those children read the dash.
    testGroupIds.length === 0 || childIds.length === 0
      ? Promise.resolve([])
      : Promise.all(
          inPieces(testGroupIds).flatMap((groups) =>
            inPieces(childIds).map((kids) =>
              allRows((from, to) =>
                supabase
                  .from("subject_enrollments")
                  .select("teaching_group_id, student_id, valid_from, valid_to")
                  .eq("school_id", schoolId)
                  .eq("status", "active")
                  .in("teaching_group_id", groups)
                  .in("student_id", kids)
                  .order("id", { ascending: true })
                  .range(from, to),
              ),
            ),
          ),
        ).then((pieces) => pieces.flat()),
    subjectsOfGroups(actor, testGroupIds),
    opts.averages === false
      ? Promise.resolve(new Map<string, number | null>())
      : averages(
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
  for (const t of tests) {
    const day = t.conducted_on;
    if (day === null) continue;
    const byChild = marks.get(t.id) ?? new Map<string, MarkValue>();
    for (const r of members) {
      if (r.teaching_group_id !== t.teaching_group_id || byChild.has(r.student_id)) continue;
      if (r.valid_from <= day && (r.valid_to === null || r.valid_to >= day)) byChild.set(r.student_id, { kind: "none" });
    }
    if (byChild.size > 0) marks.set(t.id, byChild);
  }
  const bySubject = new Map<string, ResultTest[]>();
  for (const t of tests) {
    const of = subjectOf.get(t.teaching_group_id);
    const subject = of?.name ?? "";
    bySubject.set(subject, [
      ...(bySubject.get(subject) ?? []),
      {
        id: t.id,
        name: t.name,
        conductedOn: t.conducted_on,
        maxMarks: Number(t.max_marks),
        average: average.get(t.id) ?? null,
        termId: t.term_id,
        subjectId: of?.id ?? null,
      },
    ]);
  }
  const subjects = [...bySubject.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([subject, list]) => ({ subject, tests: list }));
  return { sectionId, label, children, subjects, marks };
}

export type ChildResult = ResultTest & { subject: string; mark: MarkValue };

/**
 * One child's published results the person may see, newest first. A test the
 * child was left blank on is not one of them, as on the parent's page
 * (parent_child_results; Harsh, 22 December 2026, audit F-268): a mark row
 * holding only the teacher's note is skipped.
 */
export async function readChildResults(actor: StaffActor, studentId: string): Promise<ChildResult[]> {
  const { supabase, schoolId } = actor;
  const marks = await allRows((from, to) =>
    supabase
      .from("marks")
      .select("assessment_id, status, obtained_marks")
      .eq("school_id", schoolId)
      .eq("student_id", studentId)
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (marks.length === 0) return [];
  const tests = (
    await Promise.all(
      inPieces([...new Set(marks.map((m) => m.assessment_id))]).map(
        async (ids) =>
          readData(
            await supabase
              .from("assessments")
              .select("id, name, conducted_on, max_marks, teaching_group_id, term_id")
              .eq("school_id", schoolId)
              .in("id", ids)
              .not("published_at", "is", null)
              .is("archived_at", null),
          ) ?? [],
      ),
    )
  ).flat();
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
      termId: t.term_id,
      subjectId: subjectOf.get(t.teaching_group_id)?.id ?? null,
      subject: subjectOf.get(t.teaching_group_id)?.name ?? "",
      mark: markValue(markOf.get(t.id)),
    }))
    .filter((r) => r.mark.kind !== "none")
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
 *
 * The database finds them (result_sections_i_see): listing the groups here
 * put thousands of ids in one request for a Principal, which the API refused
 * as too long (#442).
 */
export async function readResultSections(actor: StaffActor, leaveOut: readonly string[]): Promise<ResultSection[]> {
  const { supabase, schoolId } = actor;
  const found = readData(await supabase.rpc("result_sections_i_see", { p_school_id: schoolId })) ?? [];
  const ids = [...new Set(found)].filter((id) => !leaveOut.includes(id));
  if (ids.length === 0) return [];
  const sections =
    readData(
      await supabase
        .from("sections")
        .select("id, name, class_levels(name, short_name, sort_order)")
        .eq("school_id", schoolId)
        .in("id", ids),
    ) ?? [];
  return sections
    .filter((s) => s.class_levels)
    .map((s) => ({
      id: s.id,
      label: sectionLabel({ name: s.class_levels!.name, shortName: s.class_levels!.short_name }, s.name),
      order: s.class_levels!.sort_order,
      name: s.name ?? "",
    }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "en", { numeric: true }))
    .map(({ id, label }) => ({ id, label }));
}
