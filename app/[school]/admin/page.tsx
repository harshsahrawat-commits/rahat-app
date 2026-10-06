import Link from "next/link";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { GUIDE_PARTS, isWritten } from "@/lib/school/welcome-guide-rules";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY, setUpAreas } from "./copy";
import { requireAdminSchool } from "./guard";
import { schoolWords } from "./school-words";

// Overview: what a school sets up in Rahat, in the order it is done, with each
// built area's state in one line (step 3 built Session and terms, Classes and
// Sections, Subjects and Settings; step 4a built Staff; step 4b built Who
// teaches what). The lines say where each area stands, with no ticks: the owner
// removed them on 2 October 2026 to keep the page simple (#202).
export default async function AdminOverview({
  params,
}: {
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { settings, terms } = await schoolWords(found.id);
  const copy = ADMIN_COPY.overview;
  const status = copy.status;
  const supabase = await createClient();

  // Plain queries, no embeds: schools and academic_sessions point at each
  // other both ways, so an embed between them would be ambiguous.
  const [schoolRes, sessionsRes, classCountRes, subjectCountRes, staffCountRes, noSignInRes, guideRes, bookListsRes] = await Promise.all([
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
    supabase.from("academic_sessions").select("id, name").eq("school_id", found.id),
    supabase.from("class_levels").select("id", { count: "exact", head: true }).eq("school_id", found.id),
    supabase
      .from("subjects")
      .select("id", { count: "exact", head: true })
      .eq("school_id", found.id)
      .is("archived_at", null),
    supabase.from("staff").select("id", { count: "exact", head: true }).eq("school_id", found.id),
    // People on a kind with no sign-in: on the record, never in the app.
    supabase
      .from("staff")
      .select("id", { count: "exact", head: true })
      .eq("school_id", found.id)
      .is("user_id", null),
    // The welcome guide (docs/admissions.md, step 10): its parts written, and the Classes with a book list.
    supabase.from("school_welcome_guides").select("timings, first_day, uniform, contacts").eq("school_id", found.id).maybeSingle(),
    supabase.from("class_book_lists").select("class_level_id").eq("school_id", found.id),
  ]);
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const sessions = readData(sessionsRes) ?? [];
  const classCount = readCount(classCountRes);
  const subjectCount = readCount(subjectCountRes);
  const staffCount = readCount(staffCountRes);
  const withoutSignIn = readCount(noSignInRes);
  const guide = readData(guideRes);
  const partsWritten = guide ? GUIDE_PARTS.filter((p) => isWritten(guide[p])).length : 0;
  const classesWithLists = new Set((readData(bookListsRes) ?? []).map((r) => r.class_level_id)).size;
  const current = sessions.find((s) => s.id === currentId) ?? null;

  let termCount = 0;
  let sectionCount = 0;
  let classesWithSubjects = 0;
  // Who teaches what: Sections with a Class teacher, and Rahat's whole-Section
  // groups with nobody teaching them, both in the current session.
  let sectionsWithClassTeacher = 0;
  let subjectsWithoutTeacher = 0;
  if (current) {
    const [termsRes, sectionsRes, classSubjectsRes, classSectionsRes, classTeachersRes, groupsRes, assignmentsRes] = await Promise.all([
      supabase
        .from("session_terms")
        .select("id", { count: "exact", head: true })
        .eq("school_id", found.id)
        .eq("session_id", current.id),
      supabase
        .from("sections")
        .select("id", { count: "exact", head: true })
        .eq("school_id", found.id)
        .eq("session_id", current.id),
      supabase.from("class_subjects").select("class_level_id").eq("school_id", found.id).eq("session_id", current.id),
      supabase.from("sections").select("id, class_level_id").eq("school_id", found.id).eq("session_id", current.id),
      supabase
        .from("responsibility_assignments")
        .select("section_id")
        .eq("school_id", found.id)
        .eq("code", "class_teacher")
        .is("valid_to", null),
      supabase
        .from("teaching_groups")
        .select("id")
        .eq("school_id", found.id)
        .eq("session_id", current.id)
        .eq("kind", "whole_section")
        .is("closed_on", null),
      supabase.from("teaching_assignments").select("teaching_group_id").eq("school_id", found.id).is("valid_to", null),
    ]);
    termCount = readCount(termsRes);
    sectionCount = readCount(sectionsRes);
    classesWithSubjects = new Set((readData(classSubjectsRes) ?? []).map((r) => r.class_level_id)).size;
    const sectionRows = readData(classSectionsRes) ?? [];
    const sectionIds = new Set(sectionRows.map((r) => r.id));
    const withClassTeacher = new Set(
      (readData(classTeachersRes) ?? []).map((r) => r.section_id).filter((id): id is string => id !== null && sectionIds.has(id)),
    );
    sectionsWithClassTeacher = withClassTeacher.size;
    const taught = new Set((readData(assignmentsRes) ?? []).map((r) => r.teaching_group_id));
    subjectsWithoutTeacher = (readData(groupsRes) ?? []).filter((g) => !taught.has(g.id)).length;
  }

  const statusFor: Record<string, { parts: string[] }> = {
    session: current
      ? { parts: [status.currentSession(current.name), status.termCount(termCount)] }
      : { parts: [sessions.length === 0 ? status.noSession : status.noCurrentSession] },
    classes:
      classCount === 0
        ? { parts: [status.noClasses(terms)] }
        : {
            parts: [
              status.classCount(terms, classCount),
              ...(current ? [status.sectionCount(terms, sectionCount, current.name)] : []),
            ],
          },
    subjects:
      subjectCount === 0
        ? { parts: [status.noSubjects] }
        : {
            parts: [
              status.subjectCount(subjectCount),
              ...(current && classCount > 0
                ? [status.classesWithSubjects(terms, classesWithSubjects, classCount, current.name)]
                : []),
            ],
          },
    staff: {
      parts: [status.staffCount(staffCount), ...(withoutSignIn > 0 ? [status.withoutSignIn(withoutSignIn)] : [])],
    },
    teaching: !current
      ? { parts: [status.noCurrentSession] }
      : sectionCount === 0
        ? { parts: [status.sectionCount(terms, 0, current.name)] }
        : {
            parts: [
              status.sectionsWithClassTeacher(terms, sectionsWithClassTeacher, sectionCount),
              status.subjectsWithoutTeacher(subjectsWithoutTeacher),
            ],
          },
    settings: { parts: [status.words(terms), status.passMark(settings.passMarkPercent)] },
    guide: {
      parts: [
        status.guideParts(partsWritten, GUIDE_PARTS.length),
        ...(classCount > 0 ? [status.bookLists(terms, classesWithLists, classCount)] : []),
      ],
    },
  };

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[17px] sm:text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro(terms)}</p>

      <h2 className="mt-12 font-heading font-semibold text-text text-[22px] sm:text-[24px] leading-[1.2] tracking-tight">
        {copy.listTitle}
      </h2>
      <ol className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-3">
        {setUpAreas(terms).map((area, i) => {
          const state = area.ready ? statusFor[area.slug] : null;
          return (
            <li key={area.slug}>
              <Link
                href={`/${found.slug}/admin/${area.slug}`}
                className="group flex h-full flex-col bg-surface border border-border rounded-md px-5 py-4 hover:border-muted/50 transition-colors"
              >
                <span className="font-mono text-[12px] text-muted uppercase tracking-[0.08em]">
                  {copy.stepLabel(i + 1)}
                </span>
                <span className="mt-1 font-heading font-semibold text-text text-[18px] sm:text-[20px] leading-[1.25] group-hover:underline underline-offset-4 decoration-muted">
                  {area.title}
                </span>
                <span className="mt-2 text-muted text-[15px] leading-[1.5]">{area.summary}</span>
                <span className="mt-4 text-[14px] text-text">
                  {state ? (
                    <>
                      {state.parts.map((part, j) => (
                        <span key={part}>
                          {j > 0 ? (
                            <>
                              <span aria-hidden="true" className="text-muted">
                                {" · "}
                              </span>
                              <span className="sr-only">, </span>
                            </>
                          ) : null}
                          {part}
                        </span>
                      ))}
                    </>
                  ) : (
                    <span className="text-muted">{copy.notReady}</span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>

      <p className={`mt-10 text-muted text-[15px] leading-[1.55] ${PROSE}`}>{copy.note}</p>
    </div>
  );
}
