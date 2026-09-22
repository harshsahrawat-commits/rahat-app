import type { Metadata } from "next";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import { sessionCopy } from "./copy";
import SessionsManager, { type SessionView } from "./SessionsManager";

// Session and terms (docs/school-architecture.md, part 3): the school's
// academic sessions, newest first, each with its dates, whether it is the
// current one, and its terms. Everything is changed on this page by the
// client component; this server page only reads.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  return {
    title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea("Session and terms") : ADMIN_COPY.titles.notFound,
  };
}

export default async function SessionPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const found = await requireAdminSchool(school);
  const { terms } = await schoolWords(found.id);
  const copy = sessionCopy(terms);
  const supabase = await createClient();

  const [sessionsRes, termsRes, schoolRes] = await Promise.all([
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", found.id)
      .order("starts_on", { ascending: false }),
    supabase
      .from("session_terms")
      .select("id, session_id, name, starts_on, ends_on")
      .eq("school_id", found.id)
      .order("starts_on"),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
  ]);
  const sessions = readData(sessionsRes) ?? [];
  const termRows = readData(termsRes) ?? [];
  const currentId = readData(schoolRes)?.current_session_id ?? null;

  // Which sessions have Sections, and so cannot be removed: one count per
  // session (a school has a handful), since a single list of every Section
  // would be cut short by the API's 1,000-row limit.
  const sectionCounts = await Promise.all(
    sessions.map((s) =>
      supabase
        .from("sections")
        .select("id", { count: "exact", head: true })
        .eq("school_id", found.id)
        .eq("session_id", s.id),
    ),
  );
  const withSections = new Set(sessions.filter((_, i) => readCount(sectionCounts[i]) > 0).map((s) => s.id));

  // Which sessions have subjects set for their Classes: those go with the
  // session when it is removed, so the question that asks first says so.
  const subjectCounts = await Promise.all(
    sessions.map((s) =>
      supabase
        .from("class_subjects")
        .select("id", { count: "exact", head: true })
        .eq("school_id", found.id)
        .eq("session_id", s.id),
    ),
  );
  const withSubjects = new Set(sessions.filter((_, i) => readCount(subjectCounts[i]) > 0).map((s) => s.id));

  const views: SessionView[] = sessions.map((s) => ({
    id: s.id,
    name: s.name,
    startsOn: s.starts_on,
    endsOn: s.ends_on,
    current: s.id === currentId,
    hasSections: withSections.has(s.id),
    hasSubjects: withSubjects.has(s.id),
    terms: termRows
      .filter((t) => t.session_id === s.id)
      .map((t) => ({ id: t.id, name: t.name, startsOn: t.starts_on, endsOn: t.ends_on })),
  }));

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[17px] sm:text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      <SessionsManager school={found.slug} sessions={views} terms={terms} />
    </div>
  );
}
