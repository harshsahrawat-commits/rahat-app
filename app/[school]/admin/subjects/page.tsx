import type { Metadata } from "next";
import RememberChoice from "@/components/app/RememberChoice";
import { CONTROLS, oneOf, readChoice } from "@/lib/habits/choices";
import { readLastOpened } from "@/lib/habits/recent";
import { PROSE } from "@/lib/page-frame";
import { shownSession } from "@/lib/school/sessions";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { subjectsCopy } from "./copy";
import {
  byName,
  classCountsBySession,
  sessionNotEnded,
  summariseClassSubjects,
  todayInIndia,
} from "./logic";
import { readTaughtRows } from "./read";
import SubjectsManager, { type ArchivedSubjectView, type SubjectView } from "./SubjectsManager";
import TaughtInEachClass, { type ClassSummaryView } from "./TaughtInEachClass";

/** A Class's own subjects page, as habits keeps it (lib/habits/screens.ts). */
const CLASS_SUBJECTS_SCREEN = "/admin/subjects/[classId]";

// Subjects (docs/school-architecture.md, part 6): on the left the school's own
// list of subjects, on the right which are taught in each Class in the session
// shown (?session=, else the one the admin chose here last, else the current
// one; habits' remembered choices, lib/habits/choices.ts), with "Last opened"
// on the Class whose page the admin opened last. Changes are made by the
// client components and, for one Class, on its own page; this server page only
// reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school))
      ? ADMIN_COPY.titles.forArea(subjectsCopy(DEFAULT_TERMS).title)
      : ADMIN_COPY.titles.refused,
  };
}

export default async function SubjectsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = subjectsCopy(terms);
  const supabase = await createClient();

  // Plain queries, no embeds: schools and academic_sessions are joined twice
  // (current_session_id, and each session's school), which PostgREST cannot
  // tell apart.
  const [subjectsRes, classesRes, sessionsRes, schoolRes, taught, remembered, lastOpened] = await Promise.all([
    supabase.from("subjects").select("id, name, short_name, archived_at").eq("school_id", found.id),
    supabase
      .from("class_levels")
      .select("id, name, sort_order")
      .eq("school_id", found.id)
      .order("sort_order")
      .order("name"),
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", found.id)
      .order("starts_on"),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
    // Every session's rows: whether a subject can be removed or stopped
    // depends on all of them.
    readTaughtRows(supabase, found.id),
    readChoice(supabase, found.id, CONTROLS.subjectsSession),
    readLastOpened(supabase, found.id, [CLASS_SUBJECTS_SCREEN]),
  ]);
  const subjects = (readData(subjectsRes) ?? []).sort(byName);
  const classes = readData(classesRes) ?? [];
  const sessions = readData(sessionsRes) ?? [];
  const currentId = readData(schoolRes)?.current_session_id ?? null;

  const askedOne = Array.isArray(asked) ? asked[0] : asked;
  const askedSession = typeof askedOne === "string" && sessions.some((s) => s.id === askedOne) ? askedOne : null;
  const shown = shownSession(
    sessions.map((s) => ({ ...s, startsOn: s.starts_on })),
    currentId,
    askedSession ??
      oneOf(
        remembered,
        sessions.map((s) => s.id),
      ) ??
      undefined,
  );
  const today = todayInIndia();
  const shownRows = shown ? taught.filter((r) => r.session_id === shown.id) : [];

  const offered: SubjectView[] = subjects
    .filter((s) => !s.archived_at)
    .map((s) => {
      const counts = classCountsBySession(taught, s.id);
      return {
        id: s.id,
        name: s.name,
        shortName: s.short_name,
        shownCount: shown ? (counts.get(shown.id) ?? 0) : null,
        taughtAnywhere: counts.size > 0,
        stillTaught: sessions
          .filter((session) => counts.has(session.id) && sessionNotEnded(session.ends_on, today))
          .map((session) => ({ sessionId: session.id, session: session.name, count: counts.get(session.id)! })),
      };
    });
  const archived: ArchivedSubjectView[] = subjects
    .filter((s) => s.archived_at)
    .map((s) => ({ id: s.id, name: s.name }));

  const nameOf = new Map(subjects.map((s) => [s.id, s.name] as const));
  const classViews: ClassSummaryView[] = classes.map((c) => ({
    id: c.id,
    name: c.name,
    summary: summariseClassSubjects(
      shownRows.filter((r) => r.class_level_id === c.id),
      (id) => nameOf.get(id),
    ),
  }));

  return (
    <div>
      {askedSession ? (
        <RememberChoice schoolId={found.id} control={CONTROLS.subjectsSession} value={askedSession} remembered={remembered} />
      ) : null}
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>

      <div className="mt-10 @min-[44rem]:grid @min-[44rem]:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] @min-[44rem]:gap-12 @min-[64rem]:gap-16">
        <SubjectsManager
          school={found.slug}
          terms={terms}
          subjects={offered}
          archived={archived}
          shownSession={shown ? { id: shown.id, name: shown.name } : null}
        />
        <TaughtInEachClass
          school={found.slug}
          terms={terms}
          sessions={sessions.map((s) => ({ id: s.id, name: s.name }))}
          shown={shown ? { id: shown.id, name: shown.name } : null}
          currentId={currentId}
          classes={classViews}
          hasSubjects={subjects.length > 0}
          lastOpenedId={lastOpened?.subjectId ?? null}
        />
      </div>
    </div>
  );
}
