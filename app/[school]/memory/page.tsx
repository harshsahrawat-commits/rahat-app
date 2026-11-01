import type { Metadata } from "next";
import { notFound } from "next/navigation";
import NoteBox, { type AboutChoices } from "@/components/memory/NoteBox";
import NoteItem from "@/components/memory/NoteItem";
import PreferenceBox from "@/components/memory/PreferenceBox";
import { MY_MEMORY_COPY as COPY, NOTES_COPY } from "@/components/memory/copy";
import {
  childChoices,
  comingUp,
  filterHref,
  filterItems,
  memoryItems,
  PAGE_SIZE,
  preferences,
  readFilter,
  type DiaryRow,
  type OwnRecordRow,
} from "@/components/memory/my-memory";
import { todayInIndia } from "@/lib/attendance/register";
import { listMyMemory } from "@/lib/memory/operations";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { readMyClassSections } from "../your-class/read";
import MemoryFilterForm from "./MemoryFilterForm";

// My memory for a member of staff (the memory plan, pull request 5; layout
// A, one list, newest first), from the row under their name at the foot of
// the side menu. Everything they wrote in Rahat: their own diary (notes and
// promises, read by them alone) and the notes they put on the record about
// the children and applications they still reach, each saying what it is
// about and who reads it; "Coming up", the promises still to keep; and "How
// I like to work", their preferences. A note box writes a new note, about
// nothing in particular or, for a Class teacher, about their Section or one
// of its children; notes about any other child are written from the child's
// page. Correct, No longer true, Done and Delete work here as on a child's
// page.
//
// Every read is the database's own: my_memory_list answers only the
// person's own diary while they are on the school's staff, and the row rule
// on record_notes only the notes about children and applications they still
// reach (migration 20261031120000). The [school] layout above has already
// turned away anyone not of the school.
export const metadata: Metadata = { title: `${COPY.title} — Rahat` };

export default async function MyMemoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { school } = await params;
  const query = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const filter = readFilter(query);
  const base = `/${school}/memory`;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  const [settings, diaryRows, recordRows, classSections] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    listMyMemory(supabase, schoolId, "staff"),
    supabase
      .from("record_notes")
      .select("id, student_id, application_id, body, about_on, until_on, noted_at, replaces_id, students(full_name)")
      .eq("school_id", schoolId)
      .eq("writer_user_id", user.id)
      .is("replaced_at", null)
      .order("noted_at", { ascending: false }),
    readMyClassSections(actor),
  ]);
  const terms = termsFor(settings);

  // The children of the Sections the person is Class teacher of today, for "About".
  const placesRes =
    classSections.length > 0
      ? await supabase
          .from("enrollments")
          .select("student_id, section_id, roll_no, students(full_name)")
          .eq("school_id", schoolId)
          .in(
            "section_id",
            classSections.map((s) => s.id),
          )
          .lte("valid_from", today)
          .or(`valid_to.is.null,valid_to.gte.${today}`)
      : null;
  const places = placesRes ? (readData(placesRes) ?? []) : [];
  const about: AboutChoices = {
    groups: classSections.map((s) => ({
      label: s.label,
      choices: [
        { value: s.id, label: COPY.aboutSection(terms.Section, s.label), kind: "section" as const, name: s.label },
        ...places
          .filter((p) => p.section_id === s.id && p.students?.full_name)
          .sort((a, b) => (a.students?.full_name ?? "").localeCompare(b.students?.full_name ?? "", "en"))
          .map((p) => ({ value: p.student_id, label: p.students!.full_name, kind: "student" as const, name: p.students!.full_name })),
      ],
    })),
    hint: classSections.length > 0 ? COPY.aboutHint : COPY.aboutHintNoClass,
  };

  const diary = diaryRows as DiaryRow[];
  const record: OwnRecordRow[] = (readData(recordRows) ?? []).map((r) => ({
    id: r.id,
    student_id: r.student_id,
    application_id: r.application_id,
    body: r.body,
    about_on: r.about_on,
    until_on: r.until_on,
    noted_at: r.noted_at,
    corrected: r.replaces_id !== null,
    child_name: r.students?.full_name ?? null,
  }));

  const items = memoryItems(diary, record, terms.Section);
  const kept = filterItems(items, filter);
  const shown = kept.slice(0, filter.shown);
  const filtered = filter.words !== "" || filter.about !== "" || filter.kind !== "all" || filter.closed;
  const promises = comingUp(diary, today);
  const ways = preferences(diary, terms.Section);
  const isAdmin = isAdminRole(actor.role);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>

      <div className="mt-10 grid items-start gap-12 xl:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]">
        <div className="min-w-0">
          <section aria-labelledby="write-heading">
            <h2 id="write-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
              {COPY.writeHeading}
            </h2>
            <div className="mt-4">
              <NoteBox
                slug={school}
                studentId={null}
                applicationId={null}
                label={COPY.boxLabel}
                recordHint=""
                sourcePlace="my memory"
                today={today}
                about={about}
              />
            </div>
          </section>

          <section id="your-notes" aria-labelledby="list-heading" className="mt-12 scroll-mt-8">
            <h2 id="list-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
              {COPY.listHeading}
            </h2>
            {items.length > 0 ? (
              <MemoryFilterForm action={base} filter={filter} childOptions={childChoices(items)} filtered={filtered} />
            ) : null}
            {shown.length > 0 ? (
              <>
                <p className="mt-6 text-[15px] text-muted" role="status">
                  {COPY.shown(shown.length, kept.length)}
                </p>
                <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                  {shown.map((item) => (
                    <NoteItem key={item.view.entryId} slug={school} note={item.view} isAdmin={isAdmin} today={today} heading={item.heading} readers={item.readers} />
                  ))}
                </ul>
                {kept.length > shown.length ? (
                  <p className="mt-4">
                    {/* A plain link, not next/link: on a long page Next.js 15.5 can stall an in-app move (#252). */}
                    <a
                      href={`${filterHref(base, { ...filter, shown: filter.shown + PAGE_SIZE })}#your-notes`}
                      className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline"
                    >
                      {COPY.showOlder}
                    </a>
                  </p>
                ) : null}
              </>
            ) : (
              <p className="mt-6 text-[18px] leading-[1.55] text-muted">{items.length > 0 ? COPY.noneMatch : COPY.none}</p>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-12">
          <section aria-labelledby="coming-up-heading">
            <h2 id="coming-up-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
              {COPY.comingUp}
            </h2>
            {promises.length > 0 ? (
              <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
                {promises.map((p) => (
                  <li key={p.entryId} className="px-5 py-4">
                    <p className="text-[18px] leading-[1.45] text-text">{p.body}</p>
                    <p className={`mt-1 text-[15px] leading-[1.5] ${p.overdue ? "font-medium text-primary-hover" : "text-muted"}`}>{p.when}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[15px] leading-[1.5] text-muted">{COPY.comingUpNone}</p>
            )}
          </section>

          <section aria-labelledby="how-heading">
            <h2 id="how-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
              {COPY.howIWork}
            </h2>
            <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.howIWorkLead}</p>
            {ways.current.length > 0 ? (
              <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
                {ways.current.map((w) => (
                  <NoteItem key={w.view.entryId} slug={school} note={w.view} isAdmin={isAdmin} today={today} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[15px] leading-[1.5] text-muted">{COPY.howIWorkNone}</p>
            )}
            {ways.closed.length > 0 ? (
              <details className="mt-3">
                <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] font-medium text-primary hover:text-primary-hover">
                  {NOTES_COPY.showClosed(ways.closed.length)}
                </summary>
                <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                  {ways.closed.map((w) => (
                    <NoteItem key={w.view.entryId} slug={school} note={w.view} isAdmin={isAdmin} today={today} />
                  ))}
                </ul>
              </details>
            ) : null}
            <div className="mt-4 rounded-xl border border-border bg-surface p-5 sm:p-6">
              <PreferenceBox slug={school} today={today} />
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
