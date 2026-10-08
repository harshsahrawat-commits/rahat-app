import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { readCriterionKinds, readEntryScheme } from "@/lib/admissions/entry-scheme";
import { isEntryLevel } from "@/lib/admissions/entry-scheme-rules";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { refusalWords } from "@/lib/school/refusal";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { entryLevelCopy } from "./copy";
import EntrySchemeEditor, { type EntryClass, type SessionChoice } from "./EntrySchemeEditor";

export const metadata = { title: "Entry-level admissions — Rahat" };

/**
 * Entry-level admissions (docs/admissions.md, step 13): a session's scheme for
 * Nursery, KG and Class I, as the Delhi Directorate of Education requires of
 * private schools: the seats each entry Class declares, the criteria (from
 * Rahat's checked list) with their points, the distance bands and their
 * localities, and Delhi's dated schedule; then publishing, which locks it.
 *
 * For the school's admin and whoever holds "admit children", like the
 * admissions settings it is opened from; everyone else on staff is told who
 * the page is for (#228). The session is chosen with ?session=. By default it
 * is the session after this one, since entry-level admissions run in the year
 * before; this session when there is no later one.
 */
export default async function EntryLevelPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school } = await params;
  const { session: asked } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();

  if (!isAdminRole(actor.role) && !can(actor, "pupils.admit")) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "admissions_only" }, who)} />;
  }

  const { supabase, schoolId } = actor;
  const [settings, schoolRow, sessionRows, classRows, kinds, openQuestions] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle(),
    supabase.from("academic_sessions").select("id, name, starts_on").eq("school_id", schoolId).is("archived_at", null).order("starts_on"),
    supabase.from("class_levels").select("id, name, standard_level").eq("school_id", schoolId).order("sort_order").order("name"),
    readCriterionKinds(supabase),
    // Families' questions still to answer (step 18), across the school's schemes.
    supabase.from("admission_questions").select("id", { count: "exact", head: true }).eq("school_id", schoolId).is("answered_at", null),
  ]);
  const terms = termsFor(settings);
  const copy = entryLevelCopy(terms);
  const currentId = readData(schoolRow)?.current_session_id ?? null;
  const all = readData(sessionRows) ?? [];
  const current = all.find((s) => s.id === currentId) ?? null;
  const offered = all.filter((s) => !current || s.starts_on >= current.starts_on);
  const sessions: SessionChoice[] = offered.map((s) => ({ id: s.id, name: s.name, current: s.id === currentId }));
  const next = current ? offered.find((s) => s.starts_on > current.starts_on) : undefined;
  const chosen = offered.find((s) => typeof asked === "string" && s.id === asked) ?? next ?? current ?? offered[0] ?? null;
  const entryClasses = (readData(classRows) ?? []).filter((c) => isEntryLevel(c.standard_level)).map((c) => ({ id: c.id, name: c.name }));
  const scheme = chosen ? await readEntryScheme(supabase, schoolId, chosen.id) : null;
  const classes: EntryClass[] = entryClasses.map((c) => {
    const saved = scheme?.classes.find((s) => s.classLevelId === c.id);
    return { ...c, seats: saved?.seats ?? null, generalFill: saved?.generalFill ?? "points", groups: saved?.groups ?? [] };
  });

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <Link
        href={`/${school}/admissions/settings`}
        className="text-[15px] text-muted hover:text-text underline underline-offset-4 decoration-muted/40"
      >
        {copy.back}
      </Link>
      <h1 className="mt-4 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{copy.intro}</p>
      {chosen && scheme?.status === "published" ? (
        <p className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-[18px]">
          <Link
            href={`/${school}/admissions/entry-level/claims?session=${chosen.id}`}
            className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text"
          >
            {copy.checkClaims}
          </Link>
          <Link
            href={`/${school}/admissions/entry-level/lists?session=${chosen.id}`}
            className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text"
          >
            {copy.lists}
          </Link>
          <Link
            href={`/${school}/admissions/entry-level/questions`}
            className="text-text underline underline-offset-4 decoration-muted/60 hover:decoration-text"
          >
            {copy.questions(readCount(openQuestions))}
          </Link>
        </p>
      ) : null}
      {!chosen ? (
        <p className={`mt-8 text-text text-[18px] ${PROSE}`}>{copy.noSessions}</p>
      ) : entryClasses.length === 0 ? (
        <p className={`mt-8 text-text text-[18px] ${PROSE}`}>{copy.noEntryClasses}</p>
      ) : (
        <EntrySchemeEditor
          key={chosen.id}
          school={school}
          terms={terms}
          sessions={sessions}
          session={{ id: chosen.id, name: chosen.name }}
          kinds={kinds}
          classes={classes}
          scheme={
            scheme
              ? { id: scheme.id, status: scheme.status, publishedAt: scheme.publishedAt, updatedAt: scheme.updatedAt, criteria: scheme.criteria, steps: scheme.steps }
              : null
          }
        />
      )}
    </section>
  );
}
