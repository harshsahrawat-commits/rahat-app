/**
 * One child's records for a term, as a report card prints them (the
 * documents' core, pull request 9, part 2: the admin sees the card filled
 * for a real child; pull request 11 reads every child of a Section the same
 * way). The page fills the layout with them in the browser (fill.ts), so
 * what the admin sees is the draft as it stands, unsaved changes included.
 *
 * Everything is read through the caller's own sign-in, so the database
 * decides what comes back: the admin reads every child's records and only
 * published tests' marks (docs/school-architecture.md, part 10). A child's
 * date of birth and the parents' names on the admission are no signed-in
 * person's to select from `students`: they come through child_record(), by
 * the access rule (#64), as on the child's page. A failed read throws
 * (readData), so an error is never shown as an empty card.
 * supabase/rls.integration.test.ts reads each of these as the admin (#513).
 *
 * - The card: the session, the term, the Section's Class teacher during the
 *   term, and the principal.
 * - The child: name, admission number, Class and Section (and the Class
 *   alone), roll number, date of birth, the day they joined the school and the
 *   Class they joined (their first real admission, #1873), the parents or guardians the school confirmed (else the
 *   father's and mother's names on the admission), and each parent by name
 *   (the admission's, else the confirmed parent of that relation).
 * - Today's date and the school's name, for a certificate or a letter.
 * - Attendance: the term's school days so far, folded to one answer a day as
 *   the parents' page folds it (lib/parent/attendance.ts).
 * - Subjects: every subject the child studies in the session, its term's
 *   published tests added up with the grade (card-marks.ts, on the bands of
 *   the stage whose card the child's Class prints, grade-bands.ts; a test
 *   saved with no term belongs to the term its date falls in, testsOfTerm),
 *   and its teacher's latest remark of the term; the assessment record lists
 *   each test. The Class teacher's latest remark of the term is the card's.
 * - Learning areas: in a Class that keeps a progress card in place of tests
 *   (audit F-162), the child's card for the term, each area with a level as
 *   "Beginner (Stream)" (lib/progress-card/areas.ts), once the Class teacher
 *   has shared it (migration 20261224080000). Only a shared card is read,
 *   though she can read her open one, so her preview shows what the
 *   principal, who reads only shared cards, issues. Elsewhere the list stays
 *   empty.
 * - Not kept by Rahat yet, so empty: the child's own words, the parent's
 *   feedback and the result of the year.
 *
 * readCardTerms gives the page the current session's terms to choose from.
 *
 * Server-only.
 */

import { gradeOn, markNumber, marksInWords, termMarks, type GradeBand, type TestMark } from "./card-marks";
import { FILL_WORDS, type CardRecords, type FilledValue } from "./fill";
import { bandsFor, readSchoolGrades } from "./grade-bands";
import { stageForLevel, type HpcStage } from "./hpc";
import { firstAdmission, joinedClassId, madeInRahat, rahatStartOf, type AdmissionStart } from "@/lib/admissions/first-admission";
import { recordedLeaving, type AdmissionLeaving } from "@/lib/admissions/leaving";
import { percentDown, shownPercent } from "@/lib/attendance-rules/count";
import { collapseToDays } from "@/lib/parent/attendance";
import { dayInWords } from "@/lib/school/dates";
import { sectionLabel } from "@/lib/school/labels";
import type { AdminActor } from "@/lib/school/admin-action";
import { areaItems, readAreas } from "@/lib/progress-card/areas";
import { readCount, readData } from "@/lib/supabase/read-guard";

type Db = AdminActor["supabase"];

/** Ids one request names: a short enough address (#442, #456). */
const IDS_PER_READ = 50;

function inPieces<T>(list: readonly T[]): T[][] {
  const pieces: T[][] = [];
  for (let i = 0; i < list.length; i += IDS_PER_READ) pieces.push(list.slice(i, i + IDS_PER_READ));
  return pieces;
}

/**
 * The tests of a term, as a filter: those the teacher put in it, and those
 * saved with no term whose date falls inside it (the owner, 3 November 2026:
 * a term the teacher picked always wins, else the date says which term).
 */
export function testsOfTerm(term: { id: string; starts_on: string; ends_on: string }): string {
  return `term_id.eq.${term.id},and(term_id.is.null,conducted_on.gte.${term.starts_on},conducted_on.lte.${term.ends_on})`;
}

/** The newest of these by when it was written, or null. */
function newest<T extends { written_at: string }>(rows: readonly T[]): T | null {
  return rows.reduce<T | null>((best, r) => (best === null || r.written_at > best.written_at ? r : best), null);
}

/** A term the admin can fill the card for; `marks` is whether any of its tests has been published. */
export type CardTermChoice = { id: string; name: string; marks: boolean };

/**
 * The current session's terms, for the term picker, and the one it starts
 * at: the latest term begun that has published marks, else the latest term
 * begun, else the first (the brief's "the latest term with marks comes
 * first"). No current session, or one without terms, gives none.
 *
 * For a child who has left (`leaver`), the terms are those they had a place in,
 * of their last session: none of the next session's is theirs, nor a term that
 * began after their last day, and their family still asks for a certificate
 * for 90 days.
 */
export async function readCardTerms(db: Db, schoolId: string, today: string, leaver?: string): Promise<{ terms: CardTermChoice[]; first: string | null }> {
  const places = leaver
    ? (readData(
        await db.from("enrollments").select("session_id, valid_from, valid_to").eq("school_id", schoolId).eq("student_id", leaver).lte("valid_from", today).order("valid_from", { ascending: false }),
      ) ?? [])
    : [];
  const sessionId = places[0]?.session_id ?? readData(await db.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle())?.current_session_id;
  if (!sessionId) return { terms: [], first: null };
  const all =
    readData(
      await db
        .from("session_terms")
        .select("id, name, starts_on, ends_on")
        .eq("school_id", schoolId)
        .eq("session_id", sessionId)
        .order("starts_on"),
    ) ?? [];
  // The terms they held a place in, as readCardRecords() asks: a card for any other has no place to print.
  const rows = places.length > 0 ? all.filter((t) => places.some((p) => p.session_id === sessionId && p.valid_from <= t.ends_on && (p.valid_to === null || p.valid_to >= t.starts_on))) : all;
  const begun = rows.filter((t) => t.starts_on <= today);
  const counts = await Promise.all(
    begun.map(async (t) =>
      readCount(
        await db
          .from("assessments")
          .select("id", { count: "exact", head: true })
          .eq("school_id", schoolId)
          .or(testsOfTerm(t))
          .not("published_at", "is", null)
          .is("archived_at", null),
      ),
    ),
  );
  const marked = new Set(begun.filter((_, i) => counts[i]! > 0).map((t) => t.id));
  const terms = rows.map((t) => ({ id: t.id, name: t.name, marks: marked.has(t.id) }));
  const first = [...begun].reverse().find((t) => marked.has(t.id)) ?? begun[begun.length - 1] ?? rows[0] ?? null;
  return { terms, first: first?.id ?? null };
}

/** One child's records for a term; null when the term or the child is not this school's, or the child has no place in that session. */
type GuardianLink = { relation: string | null; is_primary_contact: boolean; guardians: unknown };
type AdmissionParents = { father_name?: string | null; mother_name?: string | null } | null;

/**
 * The child's parents or guardians as a page prints them: the ones the
 * school confirmed, the main contact first, else the admission's names; and
 * each parent by name, as written on the admission, else the confirmed
 * parent of that relation.
 */
function parentsOf(details: AdmissionParents, links: GuardianLink[]): { guardians: string | null; father: string | null; mother: string | null } {
  const confirmed = links
    .slice()
    .sort((a, b) => Number(b.is_primary_contact) - Number(a.is_primary_contact))
    .map((l) => ({ relation: l.relation, name: (l.guardians as { full_name: string | null } | null)?.full_name?.trim() }))
    .filter((g): g is { relation: string | null; name: string } => !!g.name);
  const fromAdmission = [details?.father_name, details?.mother_name].map((n) => n?.trim()).filter((n): n is string => !!n);
  const parent = (admission: string | null | undefined, relation: string) =>
    admission?.trim() || confirmed.find((g) => g.relation === relation)?.name || null;
  const guardians = confirmed.map((g) => g.name);
  return {
    guardians: (guardians.length > 0 ? guardians : fromAdmission).join(", ") || null,
    father: parent(details?.father_name, "father"),
    mother: parent(details?.mother_name, "mother"),
  };
}

/**
 * One row for each of the child's admissions: their leaving as
 * recordedLeaving() reads it (#749), and their first real admission with the
 * Class it was into, as firstAdmission() reads it (#1873).
 */
export const ADMISSION_COLUMNS = "admitted_on, class_level_id, left_on, leaving_reason, entered_in_error_at";

export type AdmissionRow = AdmissionLeaving & AdmissionStart;

/**
 * The day and the reason the office recorded when the child left, for a
 * transfer certificate (#749), in words as a certificate prints them; both
 * empty for a child who has not left. The admissions are read through the
 * caller's own sign-in, so someone who may not read them gets both empty.
 */
function leavingValues(rows: readonly AdmissionLeaving[]): Record<"child.left_on" | "child.leaving_reason", FilledValue> {
  const leaving = recordedLeaving(rows);
  return { "child.left_on": leaving ? dayInWords(leaving.leftOn) : null, "child.leaving_reason": leaving?.reason ?? null };
}

/**
 * The date of admission and the Class it was into, from the child's first
 * real admission (#1873), in words as a certificate prints them, and the
 * draft's words beside them. The Class is its short name ("6"), as "Class"
 * (child.class) prints it, because a certificate prints the word itself
 * ("with Class ____"). `rahatStart` is the school's first day in Rahat:
 * an admission from before it came from the school's old list, so its Class
 * is left empty with the reason, and its day carries a note to check it
 * against the admission register (the coordinator's option A, 26 December
 * 2026; first-admission.ts). `classNames` holds the school's Classes' short
 * names by id, as read for that admission; a Class it does not hold, or an admission that
 * names none, leaves the Class empty. Both empty for someone who may not read
 * the child's admissions.
 */
export function joinedValues(
  rows: readonly AdmissionStart[],
  classNames: ReadonlyMap<string, string>,
  rahatStart: string | null,
): Pick<CardRecords, "whyEmpty" | "checkBeside"> & { values: Record<"child.joined" | "child.joined_class", FilledValue> } {
  const first = firstAdmission(rows);
  const classId = joinedClassId(first, rahatStart);
  const values = {
    "child.joined": first ? dayInWords(first.admittedOn) : null,
    "child.joined_class": classId ? (classNames.get(classId) ?? null) : null,
  };
  // With no first day known, Rahat cannot tell where the admission came from: the Class stays empty, with no note.
  if (!first || rahatStart === null || madeInRahat(first, rahatStart)) return { values };
  return { values, whyEmpty: { "child.joined_class": FILL_WORDS.beforeRahat }, checkBeside: { "child.joined": FILL_WORDS.fromOldList } };
}

/** The short name of the school's Class of a child's first real admission, by its id, when Rahat saw that admission and it names one (#1873). */
async function readJoinedClass(db: Db, schoolId: string, rows: readonly AdmissionStart[], rahatStart: string | null): Promise<Map<string, string>> {
  const id = joinedClassId(firstAdmission(rows), rahatStart);
  if (!id) return new Map();
  const level = readData(await db.from("class_levels").select("short_name").eq("school_id", schoolId).eq("id", id).maybeSingle());
  return level ? new Map([[id, level.short_name]]) : new Map();
}

/**
 * One child's records for a term. `stage` is the stage whose card they fill,
 * whose grade bands the card prints (a Section's cards and issuing print the
 * Section's stage, the admin's page its own); left out, as for one of the
 * school's own documents, the stage of the Class the child was in.
 */
export async function readCardRecords(
  db: Db,
  schoolId: string,
  input: { studentId: string; termId: string; today: string; stage?: HpcStage | null },
): Promise<CardRecords | null> {
  const term = readData(
    await db.from("session_terms").select("id, name, starts_on, ends_on, session_id").eq("school_id", schoolId).eq("id", input.termId).maybeSingle(),
  );
  if (!term) return null;
  const [session, school, student, record, places, admissions] = await Promise.all([
    db.from("academic_sessions").select("name").eq("school_id", schoolId).eq("id", term.session_id).maybeSingle(),
    // Its name, and when it came to Rahat: an admission older than that came from its old list (#1873).
    db.from("schools").select("name, created_at").eq("id", schoolId).maybeSingle(),
    db.from("students").select("full_name, admission_no").eq("school_id", schoolId).eq("id", input.studentId).maybeSingle(),
    db.rpc("child_record", { p_student: input.studentId }),
    db
      .from("enrollments")
      .select("section_id, roll_no, valid_from, valid_to")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .eq("session_id", term.session_id)
      .order("valid_from", { ascending: false }),
    // The child's admissions: the date of admission and its Class (#1873), and the day and the reason of their leaving, once the office has recorded it.
    db.from("student_admissions").select(ADMISSION_COLUMNS).eq("school_id", schoolId).eq("student_id", input.studentId),
  ]);
  const child = readData(student);
  // The date of birth and the admission's parents, each only when the access rule shows it (the admin sees both).
  const details = (readData(record) ?? [])[0] ?? null;
  const admissionRows = readData(admissions) ?? [];
  const rahatStart = rahatStartOf(readData(school)?.created_at);
  // The place the child held during the term, the latest if they moved Section in it.
  const held = (readData(places) ?? []).filter((p) => p.valid_from <= term.ends_on && (p.valid_to === null || p.valid_to >= term.starts_on));
  const place = held[0];
  if (!child || !place) return null;

  // The term so far: a card looked at mid-term counts the days marked until today.
  const until = input.today < term.ends_on ? input.today : term.ends_on;

  const [section, teacher, principal, links, marked, studies, remarks, grades, classNames, progress] = await Promise.all([
    db.from("sections").select("name, class_levels(name, short_name, standard_level)").eq("school_id", schoolId).eq("id", place.section_id).maybeSingle(),
    db
      .from("responsibility_assignments")
      .select("valid_from, staff(full_name)")
      .eq("school_id", schoolId)
      .eq("code", "class_teacher")
      .eq("section_id", place.section_id)
      .lte("valid_from", term.ends_on)
      .or(`valid_to.is.null,valid_to.gte.${term.starts_on}`)
      .order("valid_from", { ascending: false }),
    db
      .from("staff")
      .select("full_name, staff_designations!inner(built_in_key)")
      .eq("school_id", schoolId)
      .eq("staff_designations.built_in_key", "principal")
      .is("left_on", null)
      .limit(1),
    db
      .from("student_guardians")
      .select("relation, is_primary_contact, guardians(full_name)")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .is("denied_at", null),
    db
      .from("attendance")
      .select("day, status")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .gte("day", term.starts_on)
      .lte("day", until),
    db
      .from("subject_enrollments")
      .select("teaching_group_id, valid_from, valid_to, subjects(id, name)")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .eq("session_id", term.session_id)
      .eq("status", "active"),
    db
      .from("remarks")
      .select("subject_id, body, written_at")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .gte("written_at", `${term.starts_on}T00:00:00+05:30`)
      .lte("written_at", `${term.ends_on}T23:59:59+05:30`),
    readSchoolGrades(db, schoolId),
    readJoinedClass(db, schoolId, admissionRows, rahatStart),
    // The child's progress card for the term, in a Class that keeps one (audit F-162), once shared:
    // the Class teacher can read her open card, the principal who issues the report card cannot.
    db
      .from("progress_cards")
      .select("areas")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .eq("term_id", term.id)
      .not("shared_at", "is", null)
      .maybeSingle(),
  ]);

  const sectionRow = readData(section);
  const classLevel = (sectionRow?.class_levels ?? null) as ClassLevel | null;
  const studyRows = readData(studies) ?? [];

  // The term's published tests in the groups that teach the child, and the child's mark in each.
  const groupIds = groupsOfTerm(studyRows, term);
  const tests = (
    await Promise.all(
      inPieces(groupIds).map(async (ids) =>
        readData(
          await db
            .from("assessments")
            .select("id, name, conducted_on, max_marks, teaching_group_id")
            .eq("school_id", schoolId)
            .or(testsOfTerm(term))
            .in("teaching_group_id", ids)
            .not("published_at", "is", null)
            .is("archived_at", null),
        ) ?? [],
      ),
    )
  ).flat();
  const marks = (
    await Promise.all(
      inPieces(tests.map((t) => t.id)).map(async (ids) =>
        readData(
          await db.from("marks").select("assessment_id, status, obtained_marks").eq("school_id", schoolId).eq("student_id", input.studentId).in("assessment_id", ids),
        ) ?? [],
      ),
    )
  ).flat();

  return cardRecordsOf({
    term,
    sessionName: readData(session)?.name ?? "",
    schoolName: readData(school)?.name ?? null,
    child,
    details,
    admissions: admissionRows,
    classNames,
    rahatStart,
    rollNo: place.roll_no ?? null,
    section: sectionRow ? { name: sectionRow.name, classLevel } : null,
    classTeacher: ((readData(teacher) ?? [])[0]?.staff as { full_name: string | null } | null | undefined)?.full_name ?? null,
    principal: (readData(principal) ?? [])[0]?.full_name ?? null,
    links: readData(links) ?? [],
    attendance: readData(marked) ?? [],
    studies: studyRows,
    tests,
    marks,
    remarks: readData(remarks) ?? [],
    progress: readData(progress)?.areas ?? null,
    // The grades of the card's stage: the one asked for, else the one the child's Class prints.
    bands: bandsFor(grades, input.stage !== undefined ? input.stage : stageForLevel(classLevel?.standard_level ?? null)),
    today: input.today,
  });
}

/** The Class a Section belongs to, as a card prints it; its place in the standard list says which stage's grades it prints. */
type ClassLevel = { name: string; short_name: string; standard_level?: number | null };

/** The rows a card is made of, as the reads hand them over. */
type StudyRow = { teaching_group_id: string | null; valid_from: string; valid_to: string | null; subjects: unknown };
type TestRow = { id: string; name: string; conducted_on: string | null; max_marks: number | string; teaching_group_id: string };
type MarkRow = { assessment_id: string; status: string; obtained_marks: number | string | null };
type RemarkRow = { subject_id: string | null; body: string; written_at: string };
type ChildDetails = { date_of_birth?: string | null; father_name?: string | null; mother_name?: string | null } | null;
type TermDates = { name: string; starts_on: string; ends_on: string };

/** The groups that teach the child a subject at some time during the term. */
export function groupsOfTerm(studies: readonly StudyRow[], term: { starts_on: string; ends_on: string }): string[] {
  const groups = new Set<string>();
  for (const s of studies) {
    if (s.valid_from > term.ends_on || (s.valid_to !== null && s.valid_to < term.starts_on)) continue;
    if (s.teaching_group_id && s.subjects) groups.add(s.teaching_group_id);
  }
  return [...groups];
}

/**
 * Everything one child's card is made of, once read: the same for one child
 * (readCardRecords, the admin's page) and for every child of a Section
 * (section-cards.ts, a Class teacher's report cards), so the two never print
 * a child differently. `tests` may hold other children's tests too (a
 * Section's are read together): only those of the child's own groups count,
 * and `marks` are the child's own.
 */
export type CardParts = {
  term: TermDates;
  sessionName: string;
  schoolName: string | null;
  child: { full_name: string; admission_no: string | null };
  details: ChildDetails;
  /** The child's admissions: the date of admission and its Class (#1873), the day and the reason of their leaving (#749). */
  admissions: readonly AdmissionRow[];
  /** The school's Classes by id, holding at least the one the child's first real admission was into (#1873). */
  classNames: ReadonlyMap<string, string>;
  /** The school's first day in Rahat (first-admission.ts, rahatStartOf): an older admission came from its old list (#1873). */
  rahatStart: string | null;
  rollNo: string | number | null;
  section: { name: string | null; classLevel: ClassLevel | null } | null;
  classTeacher: string | null;
  principal: string | null;
  links: GuardianLink[];
  attendance: ReadonlyArray<{ day: string; status: unknown }>;
  studies: readonly StudyRow[];
  tests: readonly TestRow[];
  marks: readonly MarkRow[];
  remarks: readonly RemarkRow[];
  /** The areas of the child's progress card for the term, as stored, in a Class that keeps one (audit F-162); else none. */
  progress?: unknown;
  /** The grade bands of the stage whose card is printed (grade-bands.ts). */
  bands: readonly GradeBand[];
  today: string;
};

/** One child's card records from what was read for them. Pure. */
export function cardRecordsOf(p: CardParts): CardRecords {
  const { term } = p;
  const { values: joined, ...drafting } = joinedValues(p.admissions, p.classNames, p.rahatStart);
  const klass = p.section?.classLevel ?? null;
  const parents = parentsOf(p.details, p.links);

  // Attendance, one answer a day.
  const days = collapseToDays(p.attendance);
  const present = days.filter((d) => d.status === "present").length;
  const leave = days.filter((d) => d.status === "approved_leave" || d.status === "medical_leave").length;
  const absent = days.filter((d) => d.status === "absent").length;

  // The subjects the child studies during the term, and the groups that teach them.
  const subjects = new Map<string, { name: string; groups: Set<string> }>();
  for (const s of p.studies) {
    if (s.valid_from > term.ends_on || (s.valid_to !== null && s.valid_to < term.starts_on)) continue;
    const subject = s.subjects as { id: string; name: string } | null;
    if (!subject) continue;
    const entry = subjects.get(subject.id) ?? { name: subject.name, groups: new Set<string>() };
    if (s.teaching_group_id) entry.groups.add(s.teaching_group_id);
    subjects.set(subject.id, entry);
  }
  const subjectOfGroup = new Map<string, string>();
  for (const [id, s] of subjects) for (const g of s.groups) subjectOfGroup.set(g, id);

  // The term's published tests in those groups, and the child's mark in each.
  const tests = p.tests.filter((t) => subjectOfGroup.has(t.teaching_group_id));
  const markOf = new Map(p.marks.map((m) => [m.assessment_id, m] as const));

  const remarkRows = p.remarks;
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en");
  const subjectItems = [...subjects.entries()]
    .map(([id, s]) => ({ id, ...s }))
    .sort(byName)
    .map((s): Record<string, FilledValue> => {
      const own: TestMark[] = tests
        .filter((t) => subjectOfGroup.get(t.teaching_group_id) === s.id)
        .map((t) => {
          const m = markOf.get(t.id);
          return { maxMarks: Number(t.max_marks), obtained: m?.obtained_marks == null ? null : Number(m.obtained_marks), absent: m?.status === "absent" };
        });
      const total = termMarks(own);
      return {
        "subjects.name": s.name,
        "subjects.marks": total ? marksInWords(total) : null,
        "subjects.grade": total ? gradeOn(total.percent, p.bands) : null,
        "subjects.remark": newest(remarkRows.filter((r) => r.subject_id === s.id))?.body ?? null,
      };
    });

  const assessmentItems = tests
    .slice()
    .sort((a, b) => (a.conducted_on ?? "").localeCompare(b.conducted_on ?? "") || a.name.localeCompare(b.name, "en"))
    .map((t): Record<string, FilledValue> => {
      const m = markOf.get(t.id);
      const subjectId = subjectOfGroup.get(t.teaching_group_id);
      return {
        "assessments.subject": subjectId ? (subjects.get(subjectId)?.name ?? null) : null,
        "assessments.name": t.name,
        "assessments.date": t.conducted_on ? dayInWords(t.conducted_on) : null,
        "assessments.marks":
          m?.status === "absent" ? "Absent" : m?.obtained_marks == null ? null : `${markNumber(Number(m.obtained_marks))} / ${markNumber(Number(t.max_marks))}`,
      };
    });

  return {
    values: {
      "card.report": term.name,
      "card.session": p.sessionName || null,
      "card.period": term.name,
      "card.class_teacher": p.classTeacher,
      "card.principal": p.principal,
      "card.today": dayInWords(p.today),
      "card.school": p.schoolName,
      "child.name": p.child.full_name,
      "child.admission_no": p.child.admission_no,
      "child.class_section": klass ? sectionLabel({ name: klass.name, shortName: klass.short_name }, p.section?.name ?? null) : null,
      "child.roll_no": p.rollNo === null ? null : String(p.rollNo),
      "child.date_of_birth": p.details?.date_of_birth ? dayInWords(p.details.date_of_birth) : null,
      "child.guardians": parents.guardians,
      "child.father": parents.father,
      "child.mother": parents.mother,
      "child.class": klass?.short_name ?? null,
      ...joined,
      ...leavingValues(p.admissions),
      "attendance.school_days": days.length > 0 ? String(days.length) : null,
      "attendance.present": days.length > 0 ? String(present) : null,
      "attendance.leave": days.length > 0 ? String(leave) : null,
      "attendance.absent": days.length > 0 ? String(absent) : null,
      // One decimal, cut down, as the Section's "Attendance this term" shows it (Harsh, 8 December 2026, #1237).
      "attendance.percent": days.length > 0 ? shownPercent(percentDown(present, days.length)!) : null,
      "words.class_teacher": newest(remarkRows.filter((r) => r.subject_id === null))?.body ?? null,
      "words.child": null,
      "words.parent": null,
      "words.result": null,
    },
    lists: { subjects: subjectItems, assessments: assessmentItems, areas: areaItems(readAreas(p.progress ?? null)) },
    ...drafting,
  };
}

/**
 * One child's records as they stand today, for one of the school's documents
 * that names a child but no term (a bonafide or character certificate, a
 * consent form; "Show Rahat your document"): who the child is, their parents,
 * the place they hold today, or else their latest place (a child who has
 * left, for a transfer certificate), the session of that place, the day of
 * their first real admission and the Class it was into (#1873), the day they
 * left and why once the office has recorded it (#749),
 * and the school's own records. Nothing depends on a term, so a child
 * who joined mid-session, or a school with no terms set yet, is filled the
 * same way. Null when the child is not found or has never had a place.
 * Through the caller's own sign-in, as readCardRecords.
 */
export async function readChildRecords(db: Db, schoolId: string, input: { studentId: string; today: string }): Promise<CardRecords | null> {
  const [school, student, record, placesRead, links, principal, admissions] = await Promise.all([
    // Its name, and when it came to Rahat: an admission older than that came from its old list (#1873).
    db.from("schools").select("name, created_at").eq("id", schoolId).maybeSingle(),
    db.from("students").select("full_name, admission_no").eq("school_id", schoolId).eq("id", input.studentId).maybeSingle(),
    db.rpc("child_record", { p_student: input.studentId }),
    db
      .from("enrollments")
      .select("section_id, session_id, roll_no, valid_from, valid_to")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .order("valid_from"),
    db
      .from("student_guardians")
      .select("relation, is_primary_contact, guardians(full_name)")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .is("denied_at", null),
    db
      .from("staff")
      .select("full_name, staff_designations!inner(built_in_key)")
      .eq("school_id", schoolId)
      .eq("staff_designations.built_in_key", "principal")
      .is("left_on", null)
      .limit(1),
    // The child's admissions: the date of admission and its Class (#1873), the day and the reason of their leaving, for a transfer certificate.
    db.from("student_admissions").select(ADMISSION_COLUMNS).eq("school_id", schoolId).eq("student_id", input.studentId),
  ]);
  const child = readData(student);
  const places = readData(placesRead) ?? [];
  // The place held today, else the latest one (a child who has left, or who joins later).
  const place =
    places.filter((p) => p.valid_from <= input.today && (p.valid_to === null || p.valid_to >= input.today)).at(-1) ?? places.at(-1);
  if (!child || !place) return null;
  const details = (readData(record) ?? [])[0] ?? null;
  const admissionRows = readData(admissions) ?? [];
  const rahatStart = rahatStartOf(readData(school)?.created_at);
  const [section, session, classNames] = await Promise.all([
    db.from("sections").select("name, class_levels(name, short_name)").eq("school_id", schoolId).eq("id", place.section_id).maybeSingle(),
    db.from("academic_sessions").select("name").eq("school_id", schoolId).eq("id", place.session_id).maybeSingle(),
    readJoinedClass(db, schoolId, admissionRows, rahatStart),
  ]);
  const sectionRow = readData(section);
  const klass = sectionRow?.class_levels as { name: string; short_name: string } | null | undefined;
  const parents = parentsOf(details, readData(links) ?? []);
  const { values: joined, ...drafting } = joinedValues(admissionRows, classNames, rahatStart);

  return {
    values: {
      "card.session": readData(session)?.name || null,
      "card.principal": (readData(principal) ?? [])[0]?.full_name ?? null,
      "card.today": dayInWords(input.today),
      "card.school": readData(school)?.name ?? null,
      "child.name": child.full_name,
      "child.admission_no": child.admission_no,
      "child.class_section": klass ? sectionLabel({ name: klass.name, shortName: klass.short_name }, sectionRow?.name ?? null) : null,
      "child.roll_no": place.roll_no === null || place.roll_no === undefined ? null : String(place.roll_no),
      "child.date_of_birth": details?.date_of_birth ? dayInWords(details.date_of_birth) : null,
      "child.guardians": parents.guardians,
      "child.father": parents.father,
      "child.mother": parents.mother,
      "child.class": klass?.short_name ?? null,
      ...joined,
      ...leavingValues(admissionRows),
    },
    lists: { subjects: [], assessments: [], areas: [] },
    ...drafting,
  };
}

/**
 * The school's own records, for a page that names no child (a circular, a
 * notice): its name, the current session, its principal and today's date.
 * Nothing about any child is read.
 */
export async function readSchoolRecords(db: Db, schoolId: string, today: string): Promise<CardRecords> {
  const school = readData(await db.from("schools").select("name, current_session_id").eq("id", schoolId).maybeSingle());
  const [session, principal] = await Promise.all([
    school?.current_session_id
      ? db.from("academic_sessions").select("name").eq("school_id", schoolId).eq("id", school.current_session_id).maybeSingle()
      : null,
    db
      .from("staff")
      .select("full_name, staff_designations!inner(built_in_key)")
      .eq("school_id", schoolId)
      .eq("staff_designations.built_in_key", "principal")
      .is("left_on", null)
      .limit(1),
  ]);
  return {
    values: {
      "card.session": (session ? readData(session)?.name : null) || null,
      "card.principal": (readData(principal) ?? [])[0]?.full_name ?? null,
      "card.today": dayInWords(today),
      "card.school": school?.name ?? null,
    },
    lists: { subjects: [], assessments: [], areas: [] },
  };
}
