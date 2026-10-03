import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { numeralsInUse } from "@/lib/school/usual-classes";
import { schoolBySlug } from "@/lib/supabase/access";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY } from "../../copy";
import { isAdminOf, requireAdminSchool } from "../../guard";
import { schoolWords } from "../../school-words";
import { classesCopy } from "../copy";
import { isUuid, shownSession } from "@/lib/school/sessions";
import { bySectionName } from "../helpers";
import ClassManager from "./ClassManager";

// One Class (docs/school-architecture.md, part 5): its names and year of
// school, and its Sections in one session at a time (?session=<id>; the
// current session unless another is chosen). A Class that does not exist, or
// no longer does, is "not found". This server page only reads; the client
// component changes things.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string; classId: string }>;
}): Promise<Metadata> {
  const { school, classId } = await params;
  const found = await schoolBySlug(school);
  if (!(await isAdminOf(school))) return {};
  if (!found || !isUuid(classId)) return { title: ADMIN_COPY.titles.notFound };
  const supabase = await createClient();
  const klass = readData(
    await supabase.from("class_levels").select("name").eq("id", classId).eq("school_id", found.id).maybeSingle(),
  );
  return { title: klass ? ADMIN_COPY.titles.forArea(klass.name) : ADMIN_COPY.titles.notFound };
}

export default async function ClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school, classId } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  // A mistyped address is "not found", not a failed read.
  if (!isUuid(classId)) notFound();
  const { settings, terms } = await schoolWords(found.id);
  const copy = classesCopy(terms);
  const supabase = await createClient();

  // No embeds between schools and academic_sessions: the two tables are
  // joined both ways, so PostgREST could not tell which join was meant.
  const [classRes, namesRes, sessionsRes, schoolRes, sectionsRes] = await Promise.all([
    supabase
      .from("class_levels")
      .select("id, name, short_name, standard_level")
      .eq("id", classId)
      .eq("school_id", found.id)
      .maybeSingle(),
    // Every Class's name, only to tell how the school writes Class numbers.
    supabase.from("class_levels").select("name").eq("school_id", found.id),
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on")
      .eq("school_id", found.id)
      .order("starts_on", { ascending: false }),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
    // The Class's Sections in every session: the shown one's are listed, and
    // any at all mean the Class cannot be removed.
    supabase
      .from("sections")
      .select("id, session_id, name, capacity")
      .eq("school_id", found.id)
      .eq("class_level_id", classId),
  ]);
  const klass = readData(classRes);
  if (!klass) notFound();
  const names = (readData(namesRes) ?? []).map((c) => c.name);
  const sessionRows = readData(sessionsRes) ?? [];
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const sectionRows = readData(sectionsRes) ?? [];

  const sessions = sessionRows.map((s) => ({ id: s.id, name: s.name, startsOn: s.starts_on }));
  const shown = shownSession(sessions, currentId, asked);
  const sections = sectionRows
    .filter((s) => s.session_id === shown?.id)
    .sort(bySectionName)
    .map((s) => ({ id: s.id, name: s.name, capacity: s.capacity }));
  const sectionCounts = sessions
    .map((s) => ({ session: s.name, count: sectionRows.filter((r) => r.session_id === s.id).length }))
    .filter((c) => c.count > 0);

  const backHref = `/${found.slug}/admin/classes${shown ? `?session=${encodeURIComponent(shown.id)}` : ""}`;

  return (
    <div>
      <p>
        <Link
          href={backHref}
          className="inline-flex items-center min-h-[44px] text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted rounded focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {copy.detail.back}
        </Link>
      </p>
      <h1 className="mt-2 font-heading font-semibold text-text text-[30px] sm:text-[36px] leading-[1.15] tracking-tight">
        {klass.name}
      </h1>
      <ClassManager
        school={found.slug}
        terms={terms}
        classWord={settings.termForClass}
        numerals={numeralsInUse(names, settings.termForClass)}
        klass={{ id: klass.id, name: klass.name, shortName: klass.short_name, level: klass.standard_level }}
        sessions={sessions.map((s) => ({ id: s.id, name: s.name }))}
        currentId={currentId}
        session={shown ? { id: shown.id, name: shown.name } : null}
        sections={sections}
        sectionCounts={sectionCounts}
      />
    </div>
  );
}
