import type { Metadata } from "next";
import { PROSE } from "@/lib/page-frame";
import { numeralsInUse } from "@/lib/school/usual-classes";
import { schoolBySlug } from "@/lib/supabase/access";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { ADMIN_COPY } from "../copy";
import { isAdminOf, requireAdminSchool } from "../guard";
import { schoolWords } from "../school-words";
import ClassesManager, { type SectionChip } from "./ClassesManager";
import { classesCopy } from "./copy";
import { shownSession } from "@/lib/school/sessions";
import SessionSwitcher from "../ui/SessionSwitcher";
import { bySectionName } from "./helpers";

// Classes and Sections (docs/school-architecture.md, part 5): the school's
// Classes in its order, and each Class's Sections in one session at a time
// (?session=<id>; the current session unless another is chosen). Nothing here
// changes by itself from what the admin opened: no "Recent" above them (audit
// F-254, lib/habits/adapts.ts). This server page only reads; the client
// component changes things.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ school: string }>;
}): Promise<Metadata> {
  const { school } = await params;
  const found = await schoolBySlug(school);
  if (!found || !(await isAdminOf(school))) return {};
  // In the school's own words: "Grades and Divisions" for a school that says so.
  const { terms } = await schoolWords(found.id);
  return { title: ADMIN_COPY.titles.forArea(classesCopy(terms).title) };
}

export default async function ClassesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  const { settings, terms } = await schoolWords(found.id);
  const copy = classesCopy(terms);
  const supabase = await createClient();

  // No embeds between schools and academic_sessions: the two tables are
  // joined both ways (current_session_id, and each session's school_id), so
  // PostgREST could not tell which join was meant.
  const [classesRes, sessionsRes, schoolRes] = await Promise.all([
    supabase
      .from("class_levels")
      .select("id, name, short_name, sort_order, standard_level")
      .eq("school_id", found.id)
      .order("sort_order")
      .order("name"),
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", found.id)
      .order("starts_on", { ascending: false }),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
  ]);
  const classRows = readData(classesRes) ?? [];
  const sessionRows = readData(sessionsRes) ?? [];
  const currentId = readData(schoolRes)?.current_session_id ?? null;

  const sessions = sessionRows.map((s) => ({ id: s.id, name: s.name, startsOn: s.starts_on }));
  const shown = shownSession(sessions, currentId, asked);

  const sectionsByClass: Record<string, SectionChip[]> = {};
  if (shown && classRows.length > 0) {
    const sectionRows =
      readData(
        await supabase
          .from("sections")
          .select("id, class_level_id, name")
          .eq("school_id", found.id)
          .eq("session_id", shown.id),
      ) ?? [];
    for (const s of [...sectionRows].sort(bySectionName)) {
      (sectionsByClass[s.class_level_id] ??= []).push({ id: s.id, name: s.name });
    }
  }

  const classes = classRows.map((c) => ({
    id: c.id,
    name: c.name,
    shortName: c.short_name,
    level: c.standard_level,
  }));

  return (
    <div>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {copy.title}
      </h1>
      <p className={`mt-4 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      {shown && classes.length > 0 ? (
        <SessionSwitcher
          sessions={sessions}
          shownId={shown.id}
          currentId={currentId}
          basePath={`/${found.slug}/admin/classes`}
          label={copy.switcher.label}
          currentMark={copy.switcher.current}
          className="mt-8"
        />
      ) : null}
      <ClassesManager
        school={found.slug}
        terms={terms}
        classWord={settings.termForClass}
        sectionWord={settings.termForSection}
        numerals={numeralsInUse(
          classes.map((c) => c.name),
          settings.termForClass,
        )}
        classes={classes}
        session={shown ? { id: shown.id, name: shown.name } : null}
        sectionsByClass={sectionsByClass}
      />
    </div>
  );
}
