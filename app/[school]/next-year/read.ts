/**
 * What the Next year's Sections pages read (docs/school-architecture.md, part
 * 8; the owner, 22 December 2026): the school year being arranged, how far
 * each Class's list has come, and one Class's list with each child's average
 * of this year's published marks. The rules beside them are pure, in
 * lib/school/next-year.ts.
 *
 * WHO. The database answers which Classes a person may read the list of
 * (next_year_seats(): the admin, the principal, and whoever holds Section
 * allotment for the Class) and which they may arrange (pupils.place for one
 * of the Class's Sections next year, sections_in_scope_list). Marks come back
 * through the everyday rules on tests and marks, and for a child coming up to
 * the list of whoever holds its Section allotment through one function of
 * their own (incoming_published_marks_i_see(), migration 20261227170000): the
 * published mark, its test and its date, never the child's page. A child
 * whose marks are not open to the reader (one repeating, whom only their own Class's holder
 * places) is said to be so, never shown as a child with no marks.
 *
 * A failed read throws (readData), so a page shows "couldn't load", never an
 * empty list. Server-only.
 */

import { dayInIndia } from "@/lib/attendance-rules/section";
import { can } from "@/lib/permissions/check";
import {
  averages,
  balance,
  bandsOf,
  classComingUp,
  namedOnHome,
  waitingClasses,
  yearBefore,
  yearsToArrange,
  type ListStatus,
  type NextYearChild,
  type PublishedMark,
  type SectionBalance,
  type YearRow,
} from "@/lib/school/next-year";
import { markValue, type MarkValue } from "@/lib/marks/sheet";
import { childrenInScope, SCOPE_PAGE } from "@/lib/permissions/children-in-scope";
import { isUuid } from "@/lib/school/sessions";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { readSectionsWithLabels } from "../admin/structure-reads";
import { seesClasses } from "../classes/read";
import { allRows, inPieces } from "../marks/results";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

/** Whether the pages are for this person at all: the principal, the admin, and whoever places children in Sections. */
export function opensNextYear(actor: Pick<StaffActor, "role" | "codes">): boolean {
  return seesClasses(actor.role) || can(actor, "pupils.place");
}

export type Years = {
  /** Every year whose lists can be shown, the one the page opens on first. */
  choices: YearRow[];
  /** The one shown, and the one its children come from. */
  shown: YearRow | null;
  from: YearRow | null;
  /** The school's current year: a list of it saved now is late. */
  currentId: string | null;
  /** The choices Home names to whoever arranges them (namedOnHome). */
  onHome: YearRow[];
};

/** Whether a child the reader sees still has a place in that year, with their leaving not recorded. */
async function childrenStillIn(actor: Reader, yearId: string): Promise<boolean> {
  const rows = readData(
    await actor.supabase
      .from("enrollments")
      .select("id, student_admissions!inner(left_on), students!inner(archived_at)")
      .eq("school_id", actor.schoolId)
      .eq("session_id", yearId)
      .is("valid_to", null)
      .is("student_admissions.left_on", null)
      // An archived child is on no list, so one never keeps a year open.
      .is("students.archived_at", null)
      .limit(1),
  );
  return (rows ?? []).length > 0;
}

/** The school year whose lists the page shows (?session= picks another of the choices). */
export async function readYears(actor: Reader, asked?: unknown): Promise<Years> {
  const { supabase, schoolId } = actor;
  const [sessionsRes, schoolRes, listsRes] = await Promise.all([
    supabase.from("academic_sessions").select("id, name, starts_on, ends_on, archived_at").eq("school_id", schoolId),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase.from("next_year_lists").select("session_id").eq("school_id", schoolId),
  ]);
  const years = (readData(sessionsRes) ?? []).map((y) => ({
    id: y.id,
    name: y.name,
    startsOn: y.starts_on,
    endsOn: y.ends_on,
    archivedAt: y.archived_at,
  }));
  const lists = new Set((readData(listsRes) ?? []).map((l) => l.session_id));
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const beforeCurrent = currentId ? yearBefore(years, currentId) : null;
  const behind = beforeCurrent !== null && (await childrenStillIn(actor, beforeCurrent.id));
  const choices = yearsToArrange(years, currentId, lists, behind);
  const wanted = Array.isArray(asked) ? asked[0] : asked;
  const shown = choices.find((y) => y.id === wanted) ?? choices[0] ?? null;
  return {
    choices,
    shown,
    from: shown ? yearBefore(years, shown.id) : null,
    currentId,
    onHome: choices.filter((y) => namedOnHome(y, currentId, behind)),
  };
}

/** How far a Class's list has come. */
export type ClassState = {
  id: string;
  name: string;
  sections: number;
  /** Whether the person arranges it, or only reads it. */
  arranges: boolean;
  status: "not_started" | ListStatus;
  /** Children on the list, and how many have no Section yet. */
  children: number;
  unplaced: number;
  savedBy: string | null;
  savedOn: string | null;
};

type ListRow = { id: string; class_level_id: string; status: string; filled_at: string | null; saved_by: string | null; saved_at: string | null };

/** A list made only because another Class handed it a child who repeats is not started: Rahat has not filled it. */
const statusOf = (list: ListRow | undefined): ClassState["status"] =>
  !list || (list.filled_at === null && list.status === "open") ? "not_started" : (list.status as ListStatus);

async function linesOf(actor: Reader, listId: string) {
  return allRows((from, to) => actor.supabase.rpc("next_year_list_lines", { p_list: listId }).order("student_id").range(from, to));
}

async function staffNames(actor: Reader, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  const pieces = await Promise.all(
    inPieces(wanted).map(async (piece) => readData(await actor.supabase.from("staff").select("id, full_name").eq("school_id", actor.schoolId).in("id", piece)) ?? []),
  );
  return new Map(pieces.flat().map((s) => [s.id, s.full_name ?? ""] as const));
}

/** The Sections of a year the person places children in. */
async function placesIn(actor: Reader): Promise<Set<string>> {
  return new Set(readData(await actor.supabase.rpc("sections_in_scope_list", { p_code: "pupils.place" })) ?? []);
}

/** Every Class of that year the person may read, in the school's order, each with how far its list has come. */
export async function readClassStates(actor: Reader, yearId: string): Promise<ClassState[]> {
  const { supabase, schoolId } = actor;
  const [seatsRes, classesRes, listsRes, scope] = await Promise.all([
    supabase.rpc("next_year_seats", { p_session: yearId }),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId),
    supabase
      .from("next_year_lists")
      .select("id, class_level_id, status, filled_at, saved_by, saved_at")
      .eq("school_id", schoolId)
      .eq("session_id", yearId),
    placesIn(actor),
  ]);
  const seats = readData(seatsRes) ?? [];
  const lists = new Map((readData(listsRes) ?? []).map((l) => [l.class_level_id, l] as const));
  const [lines, names] = await Promise.all([
    Promise.all([...lists.values()].map(async (l) => [l.class_level_id, await linesOf(actor, l.id)] as const)).then((all) => new Map(all)),
    staffNames(
      actor,
      [...lists.values()].map((l) => l.saved_by),
    ),
  ]);
  return (readData(classesRes) ?? [])
    .filter((c) => seats.some((s) => s.class_level_id === c.id))
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, "en-IN", { numeric: true }))
    .map((c) => {
      const mine = seats.filter((s) => s.class_level_id === c.id);
      const list = lists.get(c.id);
      const here = lines.get(c.id) ?? [];
      const status = statusOf(list);
      return {
        id: c.id,
        name: c.name,
        sections: mine.length,
        arranges: mine.some((s) => scope.has(s.section_id)),
        status,
        children: status === "done" ? mine.reduce((n, s) => n + s.already_placed, 0) : here.length,
        unplaced: here.filter((l) => l.outcome === null).length,
        savedBy: list?.saved_by ? (names.get(list.saved_by) ?? null) : null,
        savedOn: list?.saved_at ? dayInIndia(list.saved_at) : null,
      };
    });
}

/** Whether that year has any Section at all, for someone who may open the list of none: "not yours" is never told as "not set up". */
export async function hasSections(actor: Reader, yearId: string): Promise<boolean> {
  return (readData(await actor.supabase.from("sections").select("id").eq("school_id", actor.schoolId).eq("session_id", yearId).limit(1)) ?? []).length > 0;
}

/** Children on no list yet: the Class they go into, by name, has no Section that year. */
export type Waiting = { forClass: string; fromClass: string; children: number };

/**
 * The children who wait because the Class after theirs has no Section that
 * year yet. The database answers only the admin and the principal, who are
 * the ones to add it or ask for it (the coordinator, 22 December 2026).
 */
export async function readWaiting(actor: Reader & Pick<StaffActor, "role">, yearId: string): Promise<Waiting[]> {
  if (!seesClasses(actor.role)) return [];
  const { supabase, schoolId } = actor;
  const [rows, classesRes] = await Promise.all([
    allRows((from, to) => supabase.rpc("next_year_children_waiting", { p_session: yearId }).order("student_id").range(from, to)),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId),
  ]);
  const classes = readData(classesRes) ?? [];
  const name = new Map(classes.map((c) => [c.id, c.name] as const));
  return waitingClasses(
    rows.map((r) => ({ waitsFor: r.waits_for_class_level_id, from: r.this_year_class_level_id })),
    classes.map((c) => ({ id: c.id, sortOrder: c.sort_order })),
  ).map((w) => ({ forClass: name.get(w.forClassId) ?? "", fromClass: name.get(w.fromClassId) ?? "", children: w.children }));
}

/** A child of the Class below marked as repeating, whom this list's holder may take back. */
export type RepeatingChild = { studentId: string; name: string; fromLabel: string };

export type ClassList = {
  classId: string;
  className: string;
  arranges: boolean;
  status: ClassState["status"];
  listId: string | null;
  savedBy: string | null;
  savedOn: string | null;
  children: NextYearChild[];
  sections: SectionBalance[];
  repeating: RepeatingChild[];
};

/** This year's published marks of these children, as the rules on tests and marks let the reader see them. */
async function publishedMarks(actor: Reader, childIds: readonly string[], yearId: string): Promise<PublishedMark[]> {
  const { supabase, schoolId } = actor;
  const pieces = await Promise.all(
    inPieces(childIds).map((ids) =>
      allRows((from, to) =>
        supabase
          .from("marks")
          .select("id, student_id, obtained_marks, assessments!inner(max_marks, session_id, published_at, archived_at)")
          .eq("school_id", schoolId)
          .in("student_id", ids)
          .eq("status", "submitted")
          .not("obtained_marks", "is", null)
          .eq("assessments.session_id", yearId)
          .not("assessments.published_at", "is", null)
          .is("assessments.archived_at", null)
          .order("id")
          .range(from, to),
      ),
    ),
  );
  return pieces.flat().flatMap((m) => (m.obtained_marks === null || !m.assessments ? [] : [{ studentId: m.student_id, obtained: Number(m.obtained_marks), max: Number(m.assessments.max_marks) }]));
}

/**
 * The published marks and blanks of this year of children coming up to the
 * reader's own list, whom they reach only as its Section allotment holder:
 * the database's one function for it, which names every published test.
 */
async function incomingMarks(actor: Reader, childIds: readonly string[], yearId: string) {
  const pieces = await Promise.all(
    inPieces(childIds).map((ids) =>
      allRows((from, to) =>
        actor.supabase.rpc("incoming_published_marks_i_see", { p_students: ids }).eq("session_id", yearId).order("student_id").order("test_id").range(from, to),
      ),
    ),
  );
  return pieces.flat();
}

/**
 * Of these children, those coming up to the reader's own list, whose
 * published marks open to them here. Read a page at a time, as
 * childrenInScope() reads its list: the answer has no order of its own, so
 * once there was more than one page a child not seen in them counts as coming
 * up when the marks function answers with a test of theirs.
 */
async function childrenComingUp(actor: Reader, ids: readonly string[], yearId: string): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const asked = new Set(ids);
  const mine = new Set<string>();
  let paged = false;
  for (let from = 0; ; from += SCOPE_PAGE) {
    const page = readData(await actor.supabase.rpc("incoming_children_i_see_published").range(from, from + SCOPE_PAGE - 1)) ?? [];
    for (const id of page) if (asked.has(id)) mine.add(id);
    if (page.length < SCOPE_PAGE || mine.size === asked.size) break;
    paged = true;
  }
  const unseen = paged ? ids.filter((id) => !mine.has(id)) : [];
  for (const m of await incomingMarks(actor, unseen, yearId)) mine.add(m.student_id);
  return mine;
}

/** One published test of a child coming up: the mark, absent, or left blank. */
export type IncomingTest = { testId: string; name: string; on: string | null; max: number; mark: MarkValue };
export type IncomingMarks = { studentId: string; subjects: { subject: string; tests: IncomingTest[] }[] };

/** A child's published marks of the year before, by subject and latest first, for the list's holder who can't open them on the child's page. */
export async function readIncomingMarks(actor: Reader, from: Pick<YearRow, "id">, studentId: string): Promise<IncomingMarks> {
  const rows = await incomingMarks(actor, [studentId], from.id);
  const wanted = [...new Set(rows.map((r) => r.subject_id))];
  const names = new Map(
    (wanted.length === 0 ? [] : (readData(await actor.supabase.from("subjects").select("id, name").eq("school_id", actor.schoolId).in("id", wanted)) ?? [])).map((s) => [s.id, s.name] as const),
  );
  const subjects = wanted.map((id) => ({
    subject: names.get(id) ?? "",
    tests: rows
      .filter((r) => r.subject_id === id)
      .sort((a, b) => (b.conducted_on ?? "").localeCompare(a.conducted_on ?? "") || a.test_name.localeCompare(b.test_name, "en-IN", { numeric: true }))
      .map((r): IncomingTest => ({ testId: r.test_id, name: r.test_name, on: r.conducted_on, max: Number(r.max_marks), mark: r.status === null ? { kind: "none" } : markValue({ status: r.status, obtained_marks: r.obtained_marks }) })),
  }));
  return { studentId, subjects: subjects.sort((a, b) => a.subject.localeCompare(b.subject, "en-IN")) };
}

/**
 * The children with a published mark of this year whose test the reader can't
 * open: one taken in another Class before the child came to this one. The
 * mark opens with the child, the test only with its group, so the average on
 * the page would leave it out without saying so. A mark names no year, so one
 * entered before the year began is passed over.
 */
async function testsClosed(actor: Reader, childIds: readonly string[], from: YearRow): Promise<Set<string>> {
  const pieces = await Promise.all(
    inPieces(childIds).map((ids) =>
      allRows((a, b) =>
        actor.supabase
          .from("marks")
          .select("id, student_id, assessments(id)")
          .eq("school_id", actor.schoolId)
          .in("student_id", ids)
          .eq("status", "submitted")
          .not("obtained_marks", "is", null)
          .is("assessments", null)
          .gte("created_at", `${from.startsOn}T00:00:00+05:30`)
          .order("id")
          .range(a, b),
      ),
    ),
  );
  return new Set(pieces.flat().map((m) => m.student_id));
}

async function childNames(actor: Reader, ids: readonly string[]): Promise<Map<string, { name: string; archived: boolean }>> {
  const pieces = await Promise.all(
    inPieces(ids).map(async (piece) => readData(await actor.supabase.from("students").select("id, full_name, archived_at").eq("school_id", actor.schoolId).in("id", piece)) ?? []),
  );
  return new Map(pieces.flat().map((s) => [s.id, { name: s.full_name, archived: s.archived_at !== null }] as const));
}

/**
 * One Class's list for that year, or null when the person may not read it or
 * the Class has no Section that year.
 */
export async function readClassList(actor: Reader, year: YearRow, from: YearRow, classId: string): Promise<ClassList | null> {
  const { supabase, schoolId } = actor;
  if (!isUuid(classId)) return null;
  const [seatsRes, classesRes, listRes, scope, nextSections, nowSections] = await Promise.all([
    supabase.rpc("next_year_seats", { p_session: year.id }),
    supabase.from("class_levels").select("id, name, sort_order").eq("school_id", schoolId),
    supabase
      .from("next_year_lists")
      .select("id, class_level_id, status, filled_at, saved_by, saved_at")
      .eq("school_id", schoolId)
      .eq("session_id", year.id)
      .eq("class_level_id", classId)
      .maybeSingle(),
    placesIn(actor),
    readSectionsWithLabels(supabase, schoolId, year.id),
    readSectionsWithLabels(supabase, schoolId, from.id),
  ]);
  const seats = (readData(seatsRes) ?? []).filter((s) => s.class_level_id === classId);
  const classes = readData(classesRes) ?? [];
  const here = classes.find((c) => c.id === classId);
  if (seats.length === 0 || !here) return null;
  const list = readData(listRes) ?? undefined;
  const status = statusOf(list);
  const lines = list && status !== "not_started" ? await linesOf(actor, list.id) : [];

  // The Class below's children who sit on no line here: each was marked as repeating and is on their own Class's list.
  const feeding = classComingUp(
    classes.map((c) => ({ id: c.id, sortOrder: c.sort_order })),
    new Set(nowSections.map((s) => s.classLevelId)),
    new Set(nextSections.map((s) => s.classLevelId)),
    classId,
  );
  const feedingSections = nowSections.filter((s) => s.classLevelId === feeding).map((s) => s.id);
  const onList = new Set(lines.map((l) => l.student_id));
  const below =
    status === "open" || status === "saved"
      ? (
          await Promise.all(
            inPieces(feedingSections).map((ids) =>
              allRows((a, b) =>
                supabase
                  .from("enrollments")
                  .select("id, student_id, section_id, student_admissions!inner(left_on)")
                  .eq("school_id", schoolId)
                  .in("section_id", ids)
                  .is("valid_to", null)
                  .is("student_admissions.left_on", null)
                  .order("id")
                  .range(a, b),
              ),
            ),
          )
        )
          .flat()
          .filter((e) => !onList.has(e.student_id))
      : [];
  const placedNext = new Set(
    (
      await Promise.all(
        inPieces(below.map((e) => e.student_id)).map(
          async (ids) => readData(await supabase.from("enrollments").select("student_id").eq("school_id", schoolId).eq("session_id", year.id).in("student_id", ids)) ?? [],
        ),
      )
    )
      .flat()
      .map((e) => e.student_id),
  );
  const away = below.filter((e) => !placedNext.has(e.student_id));

  const ids = lines.map((l) => l.student_id);
  const [names, staff, reached, comingUp] = await Promise.all([
    childNames(actor, [...ids, ...away.map((e) => e.student_id)]),
    staffNames(actor, [...lines.map((l) => l.set_by), list?.saved_by ?? null]),
    // Each child whose published marks the reader may open.
    childrenInScope(actor.supabase, "marks.see_published", ids, async (id) =>
      (readData(await actor.supabase.rpc("codes_for_child", { s: actor.schoolId, p_student: id })) ?? []).includes("marks.see_published"),
    ),
    // Those coming up to the reader's own list, every one of whose published tests opens to them here.
    childrenComingUp(actor, ids, from.id),
  ]);
  const open = new Set([...reached, ...comingUp]);
  const [marksReached, marksHere, closed] = await Promise.all([
    publishedMarks(actor, ids.filter((id) => !comingUp.has(id)), from.id),
    incomingMarks(actor, ids.filter((id) => comingUp.has(id)), from.id),
    testsClosed(actor, ids, from),
  ]);
  // The child's own page would leave a test out for them, or not open at all.
  const besideList = (id: string) => comingUp.has(id) && (!reached.has(id) || closed.has(id));
  const tested = new Set(marksHere.map((m) => m.student_id));
  const marks = [
    ...marksReached,
    ...marksHere.flatMap((m) => (m.status !== "submitted" || m.obtained_marks === null ? [] : [{ studentId: m.student_id, obtained: Number(m.obtained_marks), max: Number(m.max_marks) }])),
  ];
  const label = new Map(nowSections.map((s) => [s.id, s.label] as const));
  const average = averages(marks);
  const known = lines.map((l) => ({
    studentId: l.student_id,
    // The last Class's own children start on its list too, so only a person's word makes one repeat.
    repeating: l.this_year_class_level_id === classId && l.filled_by === "by_hand" && l.outcome !== "leaves",
    average: open.has(l.student_id) ? (average.get(l.student_id) ?? null) : null,
    marksOpen: open.has(l.student_id),
    marksHere: besideList(l.student_id) && tested.has(l.student_id),
    testsClosed: open.has(l.student_id) && !comingUp.has(l.student_id) && closed.has(l.student_id),
  }));
  // A child with a test closed to the reader is in no third: the average would place them wrongly.
  const bands = bandsOf(known.filter((_, i) => lines[i]!.this_year_class_level_id !== classId).map((c) => ({ ...c, marksOpen: c.marksOpen && !c.testsClosed })));
  const children = lines.map((l, i): NextYearChild => {
    const c = known[i]!;
    return {
      ...c,
      name: names.get(l.student_id)?.name ?? "",
      fromLabel: label.get(l.this_year_section_id) ?? "",
      outcome: l.outcome as NextYearChild["outcome"],
      toSectionId: l.to_section_id,
      filledBy: l.filled_by as NextYearChild["filledBy"],
      setByName: l.set_by ? (staff.get(l.set_by) ?? null) : null,
      band: bands.get(l.student_id) ?? (c.marksOpen ? "none" : "closed"),
    };
  });
  const seat = new Map(seats.map((s) => [s.section_id, s] as const));
  const sections = nextSections
    .filter((s) => s.classLevelId === classId && seat.has(s.id))
    .map((s) => ({ id: s.id, label: s.label, capacity: (seat.get(s.id)!.capacity as number | null) ?? null, alreadyPlaced: seat.get(s.id)!.already_placed }));
  return {
    classId,
    className: here.name,
    arranges: seats.some((s) => scope.has(s.section_id)),
    status,
    listId: list?.id ?? null,
    savedBy: list?.saved_by ? (staff.get(list.saved_by) ?? null) : null,
    savedOn: list?.saved_at ? dayInIndia(list.saved_at) : null,
    children,
    sections: balance(sections, children),
    repeating: away
      .filter((e) => names.get(e.student_id)?.archived === false)
      .map((e) => ({ studentId: e.student_id, name: names.get(e.student_id)!.name, fromLabel: label.get(e.section_id) ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name, "en-IN")),
  };
}

/**
 * Where a person who arranges a Class of next year finds the page from Home:
 * the first year with a list for them to arrange, else null. Before a year
 * begins, any Class of theirs; once it has, one whose places are not made.
 */
export async function nextYearToArrange(actor: StaffActor): Promise<{ id: string; name: string } | null> {
  if (seesClasses(actor.role) || !can(actor, "pupils.place")) return null;
  const { onHome, currentId } = await readYears(actor);
  if (onHome.length === 0) return null;
  const mine = await placesIn(actor);
  for (const year of onHome) {
    const seats = readData(await actor.supabase.rpc("next_year_seats", { p_session: year.id })) ?? [];
    const classes = new Set(seats.filter((s) => mine.has(s.section_id)).map((s) => s.class_level_id));
    if (year.id === currentId && classes.size > 0) {
      const lists = readData(await actor.supabase.from("next_year_lists").select("class_level_id, status").eq("school_id", actor.schoolId).eq("session_id", year.id)) ?? [];
      for (const l of lists) if (l.status === "done") classes.delete(l.class_level_id);
    }
    if (classes.size > 0) return { id: year.id, name: year.name };
  }
  return null;
}
