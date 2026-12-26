/**
 * Every child's report card for one Section and term (the documents' core,
 * pull request 11, part a: "Your Class › Report cards"), the cards the
 * Class teacher looks over before she sends them to the principal. Each card
 * is made from the same records, by the same code, as the admin's page
 * (cardRecordsOf in card-records.ts), so a child never prints differently
 * on the two; here the Section's records are read together, a dozen reads
 * for forty children rather than five hundred.
 *
 * The children are those placed in the Section today, by roll number: the
 * same children the share after the parent-teacher meeting reaches
 * (share_with_families(), report_cards_to_show()). Each card
 * prints the place the child held during the term, the latest if they moved
 * Section in it, as readCardRecords does; a child with no place during the
 * term (one who joined after it) has no card for it.
 *
 * Read through the caller's own sign-in, so the database decides what comes
 * back: the Class teacher reads her Section's children's details, family,
 * attendance, published results and every remark about them (the 3 October
 * rule, #64; the remarks rule). A failed read throws (readData), so an error
 * is never shown as an empty card. Reads that can pass the API's thousand
 * rows (a term's attendance, a Section's marks) are read page by page.
 *
 * Server-only.
 */

import { ADMISSION_COLUMNS, cardRecordsOf, groupsOfTerm, testsOfTerm, type AdmissionRow } from "./card-records";
import { firstAdmission, joinedClassId, rahatStartOf } from "@/lib/admissions/first-admission";
import type { CardRecords } from "./fill";
import { bandsFor, readSchoolGrades } from "./grade-bands";
import { stageForLevel } from "./hpc";
import { compareRoll } from "@/lib/attendance/register";
import { onePlacePerChild } from "@/lib/school/one-place";
import { sectionLabel } from "@/lib/school/labels";
import type { AdminActor } from "@/lib/school/admin-action";
import { readData } from "@/lib/supabase/read-guard";

type Db = AdminActor["supabase"];

/** Ids one request names: a short enough address (#442, #456). */
const IDS_PER_READ = 50;
/** The API's own limit on the rows one request answers (supabase/config.toml, max_rows). */
const PAGE_SIZE = 1000;

function inPieces<T>(list: readonly T[]): T[][] {
  const pieces: T[][] = [];
  for (let i = 0; i < list.length; i += IDS_PER_READ) pieces.push(list.slice(i, i + IDS_PER_READ));
  return pieces;
}

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** Every row a read matches, a page at a time (ordered by id, so no page repeats or skips a row). */
async function everyRow<T>(read: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const page = (readData((await read(from, from + PAGE_SIZE - 1)) as never) ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/** Every row for these children, read in pieces of ids and pages of rows. */
export async function forChildren<T>(ids: readonly string[], read: (ids: string[], from: number, to: number) => Page<T>): Promise<T[]> {
  return (await Promise.all(inPieces(ids).map((piece) => everyRow((from, to) => read(piece, from, to))))).flat();
}

/** One child of the Section and their card; `records` is null when they had no place during the term. */
export type SectionCard = { studentId: string; name: string; rollNo: string | null; records: CardRecords | null };

export type SectionCards = {
  term: { id: string; name: string };
  section: { id: string; label: string; standardLevel: number | null };
  children: SectionCard[];
};

/** The Section's cards for the term; null when the term or the Section is not this school's. */
export async function readSectionCards(
  db: Db,
  schoolId: string,
  input: { sectionId: string; termId: string; today: string },
): Promise<SectionCards | null> {
  const { sectionId, termId, today } = input;
  const [termRead, sectionRead, placedRead, schoolRead, principalRead, grades] = await Promise.all([
    db.from("session_terms").select("id, name, starts_on, ends_on, session_id").eq("school_id", schoolId).eq("id", termId).maybeSingle(),
    db.from("sections").select("id, name, class_levels(name, short_name, standard_level)").eq("school_id", schoolId).eq("id", sectionId).maybeSingle(),
    // The children placed in the Section today.
    db
      .from("enrollments")
      .select("student_id, roll_no, valid_from, valid_to, students(full_name, admission_no)")
      .eq("school_id", schoolId)
      .eq("section_id", sectionId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    // Its name, and when it came to Rahat: an admission older than that came from its old list (#1873).
    db.from("schools").select("name, created_at").eq("id", schoolId).maybeSingle(),
    db
      .from("staff")
      .select("full_name, staff_designations!inner(built_in_key)")
      .eq("school_id", schoolId)
      .eq("staff_designations.built_in_key", "principal")
      .is("left_on", null)
      .limit(1),
    readSchoolGrades(db, schoolId),
  ]);
  const term = readData(termRead);
  const sectionRow = readData(sectionRead);
  if (!term || !sectionRow) return null;
  const level = sectionRow.class_levels as { name: string; short_name: string; standard_level: number | null } | null;
  const section = {
    id: sectionRow.id,
    label: level ? sectionLabel({ name: level.name, shortName: level.short_name }, sectionRow.name) : (sectionRow.name ?? ""),
    standardLevel: level?.standard_level ?? null,
  };
  const schoolRow = readData(schoolRead);
  const schoolName = schoolRow?.name ?? null;
  const rahatStart = rahatStartOf(schoolRow?.created_at);
  const principal = (readData(principalRead) ?? [])[0]?.full_name ?? null;
  // Every card here prints the Section's stage's card (card-layout.ts), so its grades too.
  const bands = bandsFor(grades, stageForLevel(section.standardLevel));

  const placed = onePlacePerChild(readData(placedRead) ?? [])
    .map((p) => {
      const child = p.students as { full_name: string; admission_no: string | null } | null;
      return { studentId: p.student_id, name: child?.full_name ?? "", admissionNo: child?.admission_no ?? null, rollNo: p.roll_no };
    })
    .sort(compareRoll);
  const result = { term: { id: term.id, name: term.name }, section };
  if (placed.length === 0) return { ...result, children: [] };
  const ids = placed.map((c) => c.studentId);

  // The term so far: cards looked at mid-term count the days marked until today.
  const until = today < term.ends_on ? today : term.ends_on;

  const [sessionRead, details, places, links, attendance, studies, remarks, admissions, progress] = await Promise.all([
    db.from("academic_sessions").select("name").eq("school_id", schoolId).eq("id", term.session_id).maybeSingle(),
    // The date of birth and the admission's parents, each only when the access rule shows it (#64).
    Promise.all(
      ids.map(async (id) => {
        const rows = readData(await db.rpc("child_record", { p_student: id })) ?? [];
        return [id, rows[0] ?? null] as const;
      }),
    ),
    // Every place the children have held in this session or any other: the place each held during the term.
    forChildren(ids, (piece, from, to) =>
      db
        .from("enrollments")
        .select("student_id, section_id, session_id, roll_no, valid_from, valid_to")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
    forChildren(ids, (piece, from, to) =>
      db
        .from("student_guardians")
        .select("student_id, relation, is_primary_contact, guardians(full_name)")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .is("denied_at", null)
        .order("id")
        .range(from, to),
    ),
    forChildren(ids, (piece, from, to) =>
      db
        .from("attendance")
        .select("student_id, day, status")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .gte("day", term.starts_on)
        .lte("day", until)
        .order("id")
        .range(from, to),
    ),
    forChildren(ids, (piece, from, to) =>
      db
        .from("subject_enrollments")
        .select("student_id, teaching_group_id, valid_from, valid_to, subjects(id, name)")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .eq("session_id", term.session_id)
        .eq("status", "active")
        .order("id")
        .range(from, to),
    ),
    forChildren(ids, (piece, from, to) =>
      db
        .from("remarks")
        .select("student_id, subject_id, body, written_at")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .gte("written_at", `${term.starts_on}T00:00:00+05:30`)
        .lte("written_at", `${term.ends_on}T23:59:59+05:30`)
        .order("id")
        .range(from, to),
    ),
    // Each child's admissions, as readCardRecords reads them: the date of admission and its Class (#1873), the day and the reason of their leaving (#749).
    forChildren(ids, (piece, from, to) =>
      db
        .from("student_admissions")
        .select(`student_id, ${ADMISSION_COLUMNS}`)
        .eq("school_id", schoolId)
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
    // Each child's progress card for the term, in a Class that keeps one (audit F-162), once shared,
    // so the Class teacher's preview shows what the principal, who reads only shared cards, issues.
    forChildren(ids, (piece, from, to) =>
      db
        .from("progress_cards")
        .select("student_id, areas")
        .eq("school_id", schoolId)
        .eq("term_id", term.id)
        .not("shared_at", "is", null)
        .in("student_id", piece)
        .order("id")
        .range(from, to),
    ),
  ]);
  const sessionName = readData(sessionRead)?.name ?? "";
  const detailsOf = new Map(details);

  // Each child's place during the term, the latest if they moved Section in it.
  const heldOf = new Map<string, { section_id: string; roll_no: string | null; valid_from: string }>();
  for (const p of places) {
    if (p.session_id !== term.session_id || p.valid_from > term.ends_on || (p.valid_to !== null && p.valid_to < term.starts_on)) continue;
    const held = heldOf.get(p.student_id);
    if (!held || p.valid_from > held.valid_from) heldOf.set(p.student_id, p);
  }

  // The Sections those places are in (nearly always this one), and each one's Class teacher during the term.
  const sectionIds = [...new Set([...heldOf.values()].map((p) => p.section_id))];
  const byChild = <T extends { student_id: string }>(rows: readonly T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) map.set(r.student_id, [...(map.get(r.student_id) ?? []), r]);
    return (id: string) => map.get(id) ?? [];
  };
  const admissionsOf = byChild<AdmissionRow & { student_id: string }>(admissions);

  // The Classes the children's first real admissions were into, for the date of admission: only those Rahat saw (#1873).
  const joinedClassIds = [...new Set(ids.map((id) => joinedClassId(firstAdmission(admissionsOf(id)), rahatStart)).filter((id): id is string => !!id))];
  const [sectionsRead, teachersRead, classNamesRead] = await Promise.all([
    db.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).in("id", sectionIds),
    db
      .from("responsibility_assignments")
      .select("section_id, valid_from, staff(full_name)")
      .eq("school_id", schoolId)
      .eq("code", "class_teacher")
      .in("section_id", sectionIds)
      .lte("valid_from", term.ends_on)
      .or(`valid_to.is.null,valid_to.gte.${term.starts_on}`),
    joinedClassIds.length > 0 ? db.from("class_levels").select("id, short_name").eq("school_id", schoolId).in("id", joinedClassIds) : null,
  ]);
  // Short names, as "Class" prints them: the certificate prints the word itself.
  const classNames = new Map((classNamesRead ? (readData(classNamesRead) ?? []) : []).map((c) => [c.id, c.short_name] as const));
  const sectionOf = new Map((readData(sectionsRead) ?? []).map((s) => [s.id, s] as const));
  const teacherOf = new Map<string, { valid_from: string; name: string | null }>();
  for (const t of readData(teachersRead) ?? []) {
    const had = teacherOf.get(t.section_id!);
    const name = (t.staff as { full_name: string | null } | null)?.full_name ?? null;
    if (!had || t.valid_from > had.valid_from) teacherOf.set(t.section_id!, { valid_from: t.valid_from, name });
  }

  // The term's published tests in every group that teaches these children, and their marks.
  const groupIds = groupsOfTerm(studies, term);
  const tests = (
    await Promise.all(
      inPieces(groupIds).map((piece) =>
        everyRow((from, to) =>
          db
            .from("assessments")
            .select("id, name, conducted_on, max_marks, teaching_group_id")
            .eq("school_id", schoolId)
            .or(testsOfTerm(term))
            .in("teaching_group_id", piece)
            .not("published_at", "is", null)
            .is("archived_at", null)
            .order("id")
            .range(from, to),
        ),
      ),
    )
  ).flat();
  const testIds = tests.map((t) => t.id);
  const marks = (
    await Promise.all(
      inPieces(testIds).map((tests) =>
        forChildren(ids, (piece, from, to) =>
          db
            .from("marks")
            .select("student_id, assessment_id, status, obtained_marks")
            .eq("school_id", schoolId)
            .in("student_id", piece)
            .in("assessment_id", tests)
            .order("id")
            .range(from, to),
        ),
      ),
    )
  ).flat();

  const linksOf = byChild(links);
  const attendanceOf = byChild(attendance);
  const studiesOf = byChild(studies);
  const remarksOf = byChild(remarks);
  const progressOf = new Map(progress.map((r) => [r.student_id, r.areas] as const));
  const marksOf = byChild(marks);

  const children = placed.map((c): SectionCard => {
    const held = heldOf.get(c.studentId);
    if (!held) return { studentId: c.studentId, name: c.name, rollNo: c.rollNo, records: null };
    const at = sectionOf.get(held.section_id);
    return {
      studentId: c.studentId,
      name: c.name,
      rollNo: c.rollNo,
      // A Section's cards are read and issued as they are, with nobody there to check a day against the admission
      // register, so the notes a certificate's draft carries for an old-list admission stay off them (#1873).
      records: {
        ...cardRecordsOf({
          term,
          sessionName,
          schoolName,
          child: { full_name: c.name, admission_no: c.admissionNo },
          details: detailsOf.get(c.studentId) ?? null,
          admissions: admissionsOf(c.studentId),
          classNames,
          rahatStart,
          rollNo: held.roll_no,
          section: at ? { name: at.name, classLevel: at.class_levels as { name: string; short_name: string } | null } : null,
          classTeacher: teacherOf.get(held.section_id)?.name ?? null,
          principal,
          links: linksOf(c.studentId),
          attendance: attendanceOf(c.studentId),
          studies: studiesOf(c.studentId),
          tests,
          marks: marksOf(c.studentId),
          remarks: remarksOf(c.studentId),
          progress: progressOf.get(c.studentId) ?? null,
          bands,
          today,
        }),
        whyEmpty: undefined,
        checkBeside: undefined,
      },
    };
  });
  return { ...result, children };
}
