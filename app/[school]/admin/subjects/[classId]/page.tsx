import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { schoolBySlug } from "@/lib/supabase/access";
import { PROSE } from "@/lib/page-frame";
import { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import { ADMIN_COPY } from "../../copy";
import { isAdminOf, requireAdminSchool } from "../../guard";
import { schoolWords } from "../../school-words";
import { subjectsCopy } from "../copy";
import { isUuid, shownSession } from "@/lib/school/sessions";
import { byName, isTaughtTo } from "../logic";
import { readTaughtRows } from "../read";
import SessionSwitcher from "../../ui/SessionSwitcher";
import ClassSubjectsForm, { type FormSubject, type SavedEntry } from "./ClassSubjectsForm";

// Subjects taught in one Class, in one session (?session=, else the current
// one): for each subject, Not taught, to the whole Section, or chosen by each
// child under a named choice. The form, and copying a Class's subjects to or
// from others, are the client component's; this server page only reads.

/** Classes from IX on, and any with no usual level, are where schools talk of streams. */
function mayHaveStreams(level: number | null): boolean {
  return level === null || level >= 9;
}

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
  const data = readData(
    await supabase.from("class_levels").select("name").eq("id", classId).eq("school_id", found.id).maybeSingle(),
  );
  return {
    title: data
      ? ADMIN_COPY.titles.forArea(subjectsCopy(DEFAULT_TERMS).classPage.title(data.name))
      : ADMIN_COPY.titles.notFound,
  };
}

export default async function ClassSubjectsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string }>;
  searchParams: Promise<{ session?: string | string[] }>;
}) {
  const { school, classId } = await params;
  const { session: asked } = await searchParams;
  const found = await requireAdminSchool(school);
  // A malformed id would fail the database's uuid cast and read as "couldn't
  // load"; it is simply not a Class.
  if (!isUuid(classId)) notFound();
  const { terms } = await schoolWords(found.id);
  const copy = subjectsCopy(terms);
  const supabase = await createClient();

  const [classesRes, subjectsRes, sessionsRes, schoolRes] = await Promise.all([
    supabase
      .from("class_levels")
      .select("id, name, sort_order, standard_level")
      .eq("school_id", found.id)
      .order("sort_order")
      .order("name"),
    supabase.from("subjects").select("id, name, archived_at").eq("school_id", found.id),
    supabase
      .from("academic_sessions")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", found.id)
      .order("starts_on"),
    supabase.from("schools").select("current_session_id").eq("id", found.id).maybeSingle(),
  ]);
  const classes = readData(classesRes) ?? [];
  const index = classes.findIndex((c) => c.id === classId);
  if (index === -1) notFound();
  const klass = classes[index];
  const subjects = (readData(subjectsRes) ?? []).sort(byName);
  const sessions = readData(sessionsRes) ?? [];
  const currentId = readData(schoolRes)?.current_session_id ?? null;
  const shown = shownSession(
    sessions.map((s) => ({ ...s, startsOn: s.starts_on })),
    currentId,
    asked,
  );

  const base = `/${found.slug}/admin/subjects`;
  const backHref = shown ? `${base}?session=${encodeURIComponent(shown.id)}` : base;
  const link = "text-muted hover:text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted";

  const header = (
    <>
      <p>
        <Link href={backHref} className={`inline-flex min-h-[44px] items-center text-[15px] ${link}`}>
          {copy.classPage.back}
        </Link>
      </p>
      <h1 className="mt-2 font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">
        {copy.classPage.title(klass.name)}
      </h1>
    </>
  );

  if (!shown) {
    return (
      <div>
        {header}
        <p className={`mt-4 text-[18px] leading-[1.55] text-muted ${PROSE}`}>
          {copy.taught.noSession}{" "}
          <Link href={`/${found.slug}/admin/session`} className={link}>
            {copy.taught.noSessionLink}
          </Link>
        </p>
      </div>
    );
  }

  const rows = await readTaughtRows(supabase, found.id, shown.id);
  const entriesOf = (id: string): SavedEntry[] =>
    rows
      .filter((r) => r.class_level_id === id && isTaughtTo(r.taught_to))
      .map((r) => ({
        subjectId: r.subject_id,
        taughtTo: r.taught_to === "by_choice" ? "by_choice" : "whole_section",
        choiceBlock: r.choice_block,
      }));
  const saved = entriesOf(klass.id);
  const setHere = new Set(saved.map((e) => e.subjectId));
  // Offered subjects, and any no longer offered that this Class still has.
  const formSubjects: FormSubject[] = subjects
    .filter((s) => !s.archived_at || setHere.has(s.id))
    .map((s) => ({ id: s.id, name: s.name, archived: s.archived_at !== null }));

  const others = classes.filter((c) => c.id !== klass.id).map((c) => ({ id: c.id, name: c.name }));
  const taughtSomewhere = new Set(rows.map((r) => r.class_level_id));
  const withSubjects = others.filter((c) => taughtSomewhere.has(c.id)).map((c) => c.id);
  const next = classes[index + 1] ? { id: classes[index + 1].id, name: classes[index + 1].name } : null;

  return (
    <div>
      {header}
      {sessions.length > 1 ? (
        <SessionSwitcher
          className="mt-5"
          sessions={sessions.map((s) => ({ id: s.id, name: s.name }))}
          shownId={shown.id}
          currentId={currentId}
          basePath={`${base}/${klass.id}`}
          label={copy.sessionNav}
          currentMark={copy.currentMark}
        />
      ) : (
        <p className="mt-2 text-[18px] text-muted">
          {shown.id === currentId ? `${shown.name} ${copy.currentMark}` : shown.name}
        </p>
      )}

      {formSubjects.length === 0 ? (
        <p className={`mt-8 text-[18px] leading-[1.55] text-muted ${PROSE}`}>
          {copy.taught.noSubjects}{" "}
          <Link href={backHref} className={link}>
            {copy.classPage.noSubjectsLink}
          </Link>
        </p>
      ) : (
        <>
          {mayHaveStreams(klass.standard_level) ? (
            <p className={`mt-6 rounded-md border border-border bg-surface px-4 py-3 text-[15px] leading-[1.55] text-text ${PROSE}`}>
              {copy.classPage.streamsHint}
            </p>
          ) : null}
          <ClassSubjectsForm
            // A fresh form for each Class and session: the session switcher
            // changes only the query, and the form's unsaved changes belong to
            // the session they were made in.
            key={`${klass.id}:${shown.id}`}
            school={found.slug}
            terms={terms}
            session={{ id: shown.id, name: shown.name }}
            klass={{ id: klass.id, name: klass.name }}
            subjects={formSubjects}
            saved={saved}
            next={next}
            others={others}
            withSubjects={withSubjects}
          />
        </>
      )}
    </div>
  );
}
