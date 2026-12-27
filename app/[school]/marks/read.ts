/**
 * The reads behind Marks (step 1's marks flow): the groups a person keeps the
 * marks of, a group's tests, and one test's mark sheet with its history.
 *
 * Who sees what is the database's answer, never this file's: groups_i_mark()
 * names the groups whose tests the person keeps by teaching (they teach the
 * group today and hold "enter marks" for one of its Sections; #64), which is
 * what Marks lists and what is put to them; groups_i_may_mark(), which a
 * group's page, a test's page and the marks actions accept, is the same list
 * (the admin keeps none since audit F-073; #1051 had added every open group);
 * and the table rules on
 * assessments, marks and assessment_releases hand back only what the person
 * may read. A failed read throws (readData), so a page never
 * shows an empty list for a read that failed (#75).
 *
 * A child whose marks the school has taken away from the person (for their
 * Section, or its Class) is left out of a sheet and its counts, which say how
 * many are: the database hands back no mark of theirs and refuses one, so a
 * row would read as a child still to be marked (readClosedAmong() and
 * test_children_closed_to_me(), #1672).
 *
 * Server-only. Each read takes only the person's sign-in and school, so
 * Rahat reads a mark sheet with them too (lib/agent/tools/marks.ts).
 */

import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { compareRoll, todayInIndia } from "@/lib/attendance/register";
import { countSheet, isReleaseStep, markValue, type MarkValue, type ReleaseStep, type SheetCounts } from "@/lib/marks/sheet";

/** What these reads need of the person: their sign-in and school. */
export type Reader = Pick<StaffActor, "supabase" | "schoolId">;

export type MarkGroup = {
  id: string;
  sessionId: string;
  subjectId: string;
  subject: string;
  /** "Mathematics, 8-B"; a group of the school's own by its name: "Physics practical, 11-A and 11-B". */
  label: string;
  /** The Classes its Sections belong to, for "Also add it for" (same subject, same Class). */
  classLevelIds: string[];
  /** Its Sections, in the school's order: "8-B". */
  sections: { id: string; label: string }[];
  /** Where it comes in the school's order of Classes and Sections. */
  place: number;
};

/** "A", "A and B", "A, B and C". */
function andList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The most rows one read returns (PostgREST's cap), so a longer list is read a page at a time. */
const ROWS_PAGE = 1000;

/** Ids in lists short enough for one request's address. */
const ID_CHUNK = 100;
function chunks(ids: readonly string[]): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) out.push(ids.slice(i, i + ID_CHUNK));
  return out;
}

/** The groups named, with their subject, Sections and place in the school's order. */
/** Closed classes are left out unless asked for (closedToo), as when the database already chose which count. */
export async function describeGroups(actor: Reader, ids: readonly string[], o: { closedToo?: boolean } = {}): Promise<MarkGroup[]> {
  if (ids.length === 0) return [];
  const { supabase, schoolId } = actor;
  const parts = chunks([...new Set(ids)]);
  const [groupsRes, linksRes, classesRes, subjectsRes] = await Promise.all([
    Promise.all(
      parts.map((part) =>
        supabase.from("teaching_groups").select("id, name, kind, subject_id, session_id, closed_on").eq("school_id", schoolId).in("id", part),
      ),
    ),
    Promise.all(
      parts.map((part) =>
        supabase.from("teaching_group_sections").select("teaching_group_id, section_id").eq("school_id", schoolId).in("teaching_group_id", part),
      ),
    ),
    supabase.from("class_levels").select("id, name, short_name, sort_order").eq("school_id", schoolId).order("sort_order"),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
  ]);
  const groups = groupsRes.flatMap((r) => readData(r) ?? []);
  const links = linksRes.flatMap((r) => readData(r) ?? []);
  const classes = readData(classesRes) ?? [];
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  const sectionIds = [...new Set(links.map((l) => l.section_id))];
  const sections = (
    await Promise.all(
      chunks(sectionIds).map((part) => supabase.from("sections").select("id, name, class_level_id").eq("school_id", schoolId).in("id", part)),
    )
  ).flatMap((r) => readData(r) ?? []);
  const classOf = new Map(classes.map((c, i) => [c.id, { ...c, order: i }] as const));
  const sectionOf = new Map(
    sections.flatMap((s) => {
      const k = classOf.get(s.class_level_id);
      if (!k) return [];
      return [
        [
          s.id,
          {
            id: s.id,
            label: sectionLabel({ name: k.name, shortName: k.short_name }, s.name),
            classLevelId: k.id,
            rank: k.order * 1000,
            name: s.name ?? "",
          },
        ] as const,
      ];
    }),
  );
  return groups
    .filter((g) => o.closedToo || g.closed_on === null)
    .map((g) => {
      const mine = links
        .filter((l) => l.teaching_group_id === g.id)
        .map((l) => sectionOf.get(l.section_id))
        .filter((s): s is NonNullable<typeof s> => !!s)
        .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "en", { numeric: true }));
      const subject = subjectName.get(g.subject_id) ?? "";
      const where = andList(mine.map((s) => s.label));
      const label = g.kind === "custom" && g.name ? (where ? `${g.name}, ${where}` : g.name) : where ? `${subject}, ${where}` : subject;
      return {
        id: g.id,
        sessionId: g.session_id,
        subjectId: g.subject_id,
        subject,
        label,
        classLevelIds: [...new Set(mine.map((s) => s.classLevelId))],
        sections: mine.map((s) => ({ id: s.id, label: s.label })),
        place: mine[0]?.rank ?? Number.MAX_SAFE_INTEGER,
      };
    })
    .sort((a, b) => a.place - b.place || a.label.localeCompare(b.label, "en", { numeric: true }));
}

/** The groups whose tests and marks the signed-in person keeps, in the school's order. */
export async function readMarkGroups(actor: Reader): Promise<MarkGroup[]> {
  const ids = readData(await actor.supabase.rpc("groups_i_mark")) ?? [];
  return describeGroups(actor, ids);
}

/**
 * Of some groups, those whose tests and marks the person may keep: the groups
 * they teach with "enter marks" (the admin none; audit F-073). Asked of the
 * groups a page is about (groups_i_may_mark_among()).
 */
export async function readMayMarkAmong(actor: Reader, ids: readonly string[]): Promise<string[]> {
  const asked = [...new Set(ids)];
  if (asked.length === 0) return [];
  return readData(await actor.supabase.rpc("groups_i_may_mark_among", { p_groups: asked })) ?? [];
}

/**
 * One group the person may keep the marks of, with the others of theirs in
 * the same subject and session, for "Also add it for"; null when it is not
 * one of them. Only that subject's groups are described.
 */
export async function readMayMarkGroup(actor: Reader, groupId: string): Promise<{ group: MarkGroup; sameSubject: MarkGroup[]; own: boolean; keepsOthers: boolean } | null> {
  const [row, own] = await Promise.all([
    actor.supabase.from("teaching_groups").select("subject_id, session_id").eq("school_id", actor.schoolId).eq("id", groupId).maybeSingle().then(readData),
    actor.supabase.rpc("groups_i_mark").then(readData),
  ]);
  if (!row) return null;
  const ofSubject =
    readData(await actor.supabase.from("teaching_groups").select("id").eq("school_id", actor.schoolId).eq("subject_id", row.subject_id).eq("session_id", row.session_id)) ?? [];
  const may = await readMayMarkAmong(actor, [groupId, ...ofSubject.map((g) => g.id)]);
  if (!may.includes(groupId)) return null;
  const sameSubject = await describeGroups(actor, may);
  const group = sameSubject.find((g) => g.id === groupId);
  if (!group) return null;
  const mine = own ?? [];
  return { group, sameSubject, own: mine.includes(groupId), keepsOthers: mine.some((id) => id !== groupId) };
}

export type Membership = { student_id: string; valid_from: string; valid_to: string | null };

/** The children of a group on a day, from its memberships. */
function membersOn(rows: readonly Membership[], day: string): string[] {
  return [...new Set(rows.filter((r) => r.valid_from <= day && (r.valid_to === null || r.valid_to >= day)).map((r) => r.student_id))];
}

/**
 * Of the children of the person's own groups, those whose marks the school has taken
 * away from them, whichever groups they teach (children_closed_to_me_among(); #1672).
 */
export async function readClosedAmong(actor: Reader, children: readonly string[]): Promise<Set<string>> {
  const asked = [...new Set(children)];
  if (asked.length === 0) return new Set();
  return new Set(readData(await actor.supabase.rpc("children_closed_to_me_among", { p_code: "marks.enter", p_children: asked })) ?? []);
}

/**
 * How far one test's marks have got: the children on the group's list on its day (today
 * for a test with no day yet), each counted by their mark, and those of `closed` with no
 * mark to show counted apart. handover_class_tests_on() counts the same way in the
 * database (all of them); supabase/rls.integration.test.ts compares the two.
 */
export function countTest(
  test: { id: string; conducted_on: string | null },
  memberships: readonly Membership[],
  marks: readonly { assessment_id: string; student_id: string; status: string; obtained_marks: number | null }[],
  today: string,
  closed: ReadonlySet<string> = new Set(),
): SheetCounts {
  const byChild = new Map(marks.filter((m) => m.assessment_id === test.id).map((m) => [m.student_id, m] as const));
  const children = membersOn(memberships, test.conducted_on ?? today);
  const listed = children.filter((c) => byChild.has(c) || !closed.has(c));
  return countSheet(
    listed.map((c) => markValue(byChild.get(c))),
    children.length - listed.length,
  );
}

async function readMemberships(actor: Reader, groupId: string): Promise<Membership[]> {
  return (
    readData(
      await actor.supabase
        .from("subject_enrollments")
        .select("student_id, valid_from, valid_to")
        .eq("school_id", actor.schoolId)
        .eq("teaching_group_id", groupId)
        .eq("status", "active"),
    ) ?? []
  );
}

/** A child of one of a person's groups on a day, as the Rahat bar weighs a name over them all. */
export type GroupChild = { groupId: string; studentId: string; name: string; rollNo: string | null };

/**
 * The children of these groups on a day, each with their roll number in
 * their Section that day: the Rahat bar judges a name said for a mark over
 * every group the teacher keeps, not only the test's own (the coordinator, 22
 * December 2026, for #1550).
 */
export async function readGroupChildren(actor: Reader, groupIds: readonly string[], day: string): Promise<GroupChild[]> {
  if (groupIds.length === 0) return [];
  const { supabase, schoolId } = actor;
  // Only the day's memberships, a page at a time: a hundred groups hold thousands of children, past PostgREST's
  // 1,000 rows, and a list cut short would leave out a child the teacher may mean.
  const on = (
    await Promise.all(
      chunks(groupIds).map(async (ids) => {
        const rows: { teaching_group_id: string | null; student_id: string }[] = [];
        for (let from = 0; ; ) {
          const got =
            readData(
              await supabase
                .from("subject_enrollments")
                .select("teaching_group_id, student_id")
                .eq("school_id", schoolId)
                .in("teaching_group_id", ids)
                .eq("status", "active")
                .lte("valid_from", day)
                .or(`valid_to.is.null,valid_to.gte.${day}`)
                .order("id", { ascending: true })
                .range(from, from + ROWS_PAGE - 1),
            ) ?? [];
          rows.push(...got);
          if (got.length < ROWS_PAGE) break;
          from += got.length;
        }
        return rows;
      }),
    )
  ).flat();
  const ids = [...new Set(on.map((r) => r.student_id))];
  if (ids.length === 0) return [];
  const nameOf = new Map<string, string>();
  const rollOf = new Map<string, string | null>();
  for (const part of chunks(ids)) {
    const [students, places] = await Promise.all([
      supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", part).is("archived_at", null),
      supabase
        .from("enrollments")
        .select("student_id, roll_no")
        .eq("school_id", schoolId)
        .in("student_id", part)
        .lte("valid_from", day)
        .or(`valid_to.is.null,valid_to.gte.${day}`),
    ]);
    for (const s of readData(students) ?? []) nameOf.set(s.id, s.full_name);
    for (const p of readData(places) ?? []) rollOf.set(p.student_id, p.roll_no);
  }
  return on.flatMap((r) => {
    const name = nameOf.get(r.student_id);
    return name === undefined || r.teaching_group_id === null ? [] : [{ groupId: r.teaching_group_id, studentId: r.student_id, name, rollNo: rollOf.get(r.student_id) ?? null }];
  });
}

export type TestRow = {
  id: string;
  name: string;
  conductedOn: string | null;
  maxMarks: number;
  marksDueOn: string | null;
  termId: string | null;
  component: string | null;
  publishedAt: string | null;
  sharedAt: string | null;
  counts: SheetCounts;
};

/** A group's tests, newest first, each with how far its marks have got, for someone who keeps the group's marks. */
export async function readGroupTests(actor: Reader, groupId: string): Promise<TestRow[]> {
  const { supabase, schoolId } = actor;
  const [testsRes, memberships] = await Promise.all([
    supabase
      .from("assessments")
      .select("id, name, conducted_on, max_marks, marks_due_on, term_id, component, published_at, shared_with_parents_at, created_at")
      .eq("school_id", schoolId)
      .eq("teaching_group_id", groupId)
      .is("archived_at", null)
      .order("conducted_on", { ascending: false, nullsFirst: true })
      .order("created_at", { ascending: false }),
    readMemberships(actor, groupId),
  ]);
  const tests = readData(testsRes) ?? [];
  if (tests.length === 0) return [];
  const [marksRes, closed] = await Promise.all([
    supabase
      .from("marks")
      .select("assessment_id, student_id, status, obtained_marks")
      .eq("school_id", schoolId)
      .in(
        "assessment_id",
        tests.map((t) => t.id),
      ),
    readClosedAmong(
      actor,
      memberships.map((m) => m.student_id),
    ),
  ]);
  const marks = readData(marksRes) ?? [];
  const today = todayInIndia();
  return tests.map((t) => {
    return {
      id: t.id,
      name: t.name,
      conductedOn: t.conducted_on,
      maxMarks: Number(t.max_marks),
      marksDueOn: t.marks_due_on,
      termId: t.term_id,
      component: t.component,
      publishedAt: t.published_at,
      sharedAt: t.shared_with_parents_at,
      counts: countTest(t, memberships, marks, today, closed),
    };
  });
}

export type SheetRow = {
  studentId: string;
  name: string;
  rollNo: string | null;
  mark: MarkValue;
  note: string | null;
  /**
   * The database names this child as left blank on this published test
   * (blank_marks_i_see), so a read-only sheet says "No mark yet"; a child
   * with no mark it does not name is out of the reader's reach, and reads as
   * a dash (Harsh, 22 December 2026, audit F-268).
   */
  blank: boolean;
};

/** A child of the class who isn't a row, because someone else enters their marks (#1672). */
export type LeftOut = { studentId: string; name: string; rollNo: string | null };

export type ReleaseLine = { step: ReleaseStep; by: string | null; at: string };

export type Choice = { value: string; label: string };

export type TestPage = {
  group: MarkGroup;
  test: TestRow;
  /** Whether the signed-in person keeps this group's marks (adds, changes, publishes). */
  mine: boolean;
  rows: SheetRow[];
  /**
   * The children `test.counts.elsewhere` counts, by name, while the person can still enter marks here: "Aarav" said
   * or typed for a mark may mean one of them, so every reader of names asks instead of taking the Aarav who is a row.
   * Empty once the test is published, and for someone who doesn't keep its marks: no name is given a mark then.
   */
  leftOut: LeftOut[];
  steps: ReleaseLine[];
  average: { entered: number; value: number | null };
  terms: Choice[];
  parts: Choice[];
};

/** One test's page, or null when the person may not read it. */
export async function readTestPage(actor: Reader, testId: string): Promise<TestPage | null> {
  const { supabase, schoolId } = actor;
  const test = readData(
    await supabase
      .from("assessments")
      .select("id, name, conducted_on, max_marks, marks_due_on, term_id, component, published_at, shared_with_parents_at, teaching_group_id, archived_at")
      .eq("school_id", schoolId)
      .eq("id", testId)
      .maybeSingle(),
  );
  if (!test || test.archived_at) return null;
  const [groups, myGroups] = await Promise.all([
    describeGroups(actor, [test.teaching_group_id]),
    // Whether the person may keep this group (the admin keeps none; audit F-073).
    readMayMarkAmong(actor, [test.teaching_group_id]),
  ]);
  const group = groups[0];
  if (!group) return null;
  const mine = myGroups.includes(group.id);
  const day = test.conducted_on ?? todayInIndia();

  const [memberships, closedRes, marksRes, stepsRes, averageRes, choices] = await Promise.all([
    readMemberships(actor, group.id),
    supabase.rpc("test_children_closed_to_me", { p_test: testId }),
    supabase.from("marks").select("student_id, status, obtained_marks, notes").eq("school_id", schoolId).eq("assessment_id", testId),
    supabase.from("assessment_releases").select("step, at, by_staff").eq("school_id", schoolId).eq("assessment_id", testId).order("seq"),
    supabase.rpc("test_average", { p_test: testId }),
    readTestChoices(actor, group.sessionId),
  ]);
  const marks = readData(marksRes) ?? [];
  const markOf = new Map(marks.map((m) => [m.student_id, m] as const));
  // The group's children on the test's day, and anyone with a mark who has
  // since left the group: a mark is never hidden by a later move.
  const members = membersOn(memberships, day);
  // Of those with no mark to show, the ones whose marks someone else enters
  // (or sees) are left out, and the page says how many (#1672). The database
  // names them for the test: a coordinator who doesn't teach the group reads
  // its marks and not who is in it.
  const closed = new Set((readData(closedRes) ?? []).filter((c) => !markOf.has(c)));
  const listed = members.filter((c) => !closed.has(c));
  const ids = [...new Set([...listed, ...marks.map((m) => m.student_id)])];
  // Their names are read too while a name can still be given a mark here.
  const known = mine && !test.published_at ? [...ids, ...closed] : ids;
  const [studentsRes, placesRes, blanksRes] =
    known.length === 0
      ? [null, null, null]
      : await Promise.all([
          supabase.from("students").select("id, full_name").eq("school_id", schoolId).in("id", known),
          supabase
            .from("enrollments")
            .select("student_id, roll_no, valid_from")
            .eq("school_id", schoolId)
            .in("student_id", known)
            .lte("valid_from", day)
            .or(`valid_to.is.null,valid_to.gte.${day}`),
          // Only a published test has children left blank on it; the database tells them from marks out of reach.
          // Asked for this test alone: the function answers for every published test of these children, and one answer stops at 1,000 rows.
          test.published_at ? supabase.rpc("blank_marks_i_see", { p_students: ids }).eq("test_id", testId) : null,
        ]);
  // This sheet keeps its own test's blanks (the filter above already asks for no other).
  const blank = new Set(
    (blanksRes ? (readData(blanksRes) ?? []) : []).filter((b) => b.test_id === testId).map((b) => b.student_id),
  );
  const nameOf = new Map((studentsRes ? (readData(studentsRes) ?? []) : []).map((s) => [s.id, s.full_name] as const));
  const rollOf = new Map<string, string | null>();
  for (const p of placesRes ? (readData(placesRes) ?? []) : []) rollOf.set(p.student_id, p.roll_no);
  const rows: SheetRow[] = ids
    .map((id) => ({
      studentId: id,
      name: nameOf.get(id) ?? "",
      rollNo: rollOf.get(id) ?? null,
      mark: markValue(markOf.get(id)),
      note: markOf.get(id)?.notes ?? null,
      blank: blank.has(id),
    }))
    .sort(compareRoll);
  const leftOut: LeftOut[] = known
    .slice(ids.length)
    .flatMap((id) => (nameOf.has(id) ? [{ studentId: id, name: nameOf.get(id)!, rollNo: rollOf.get(id) ?? null }] : []))
    .sort(compareRoll);

  const rawSteps = readData(stepsRes) ?? [];
  const staffIds = [...new Set(rawSteps.map((s) => s.by_staff).filter((x): x is string => !!x))];
  const staffNames =
    staffIds.length === 0
      ? new Map<string, string>()
      : new Map(
          (readData(await supabase.from("staff").select("id, full_name").eq("school_id", schoolId).in("id", staffIds)) ?? []).map(
            (s) => [s.id, s.full_name] as const,
          ),
        );
  const steps: ReleaseLine[] = rawSteps
    .filter((s) => isReleaseStep(s.step))
    .map((s) => ({ step: s.step as ReleaseStep, by: s.by_staff ? (staffNames.get(s.by_staff) ?? null) : null, at: s.at }));

  const avg = (readData(averageRes) ?? [])[0];

  return {
    group,
    mine,
    test: {
      id: test.id,
      name: test.name,
      conductedOn: test.conducted_on,
      maxMarks: Number(test.max_marks),
      marksDueOn: test.marks_due_on,
      termId: test.term_id,
      component: test.component,
      publishedAt: test.published_at,
      sharedAt: test.shared_with_parents_at,
      // As the sheet counts them: the children it lists.
      counts: countSheet(
        rows.map((r) => r.mark),
        closed.size,
      ),
    },
    rows,
    leftOut,
    steps,
    average: { entered: avg?.marks_entered ?? 0, value: avg?.class_average === null || avg?.class_average === undefined ? null : Number(avg.class_average) },
    ...choices,
  };
}

/** The terms of a session and the school's parts of assessment, for adding a test. */
export async function readTestChoices(actor: Reader, sessionId: string): Promise<{ terms: Choice[]; parts: Choice[] }> {
  const { supabase, schoolId } = actor;
  const [termsRes, partsRes] = await Promise.all([
    supabase.from("session_terms").select("id, name").eq("school_id", schoolId).eq("session_id", sessionId).order("starts_on"),
    supabase
      .from("vocab")
      .select("code, label, school_id, sort_order")
      .eq("domain", "assessment_component")
      .or(`school_id.is.null,school_id.eq.${schoolId}`)
      .order("sort_order"),
  ]);
  // A school's own part of assessment replaces Rahat's of the same code.
  const parts = new Map<string, string>();
  for (const p of readData(partsRes) ?? []) {
    if (!parts.has(p.code) || p.school_id !== null) parts.set(p.code, p.label);
  }
  return {
    terms: (readData(termsRes) ?? []).map((t) => ({ value: t.id, label: t.name })),
    parts: [...parts.entries()].map(([value, label]) => ({ value, label })),
  };
}
