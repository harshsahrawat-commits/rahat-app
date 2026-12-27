import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ScrollToHash from "@/components/app/ScrollToHash";
import MemoryCards from "@/components/memory/MemoryCards";
import NoteBox, { type AboutChoices } from "@/components/memory/NoteBox";
import NoteItem from "@/components/memory/NoteItem";
import PreferenceBox from "@/components/memory/PreferenceBox";
import PromiseDone from "@/components/memory/PromiseDone";
import { CARD_COPY, MY_MEMORY_COPY as COPY, NOTES_COPY } from "@/components/memory/copy";
import {
  cardHeading,
  comingUp,
  filterHref,
  filterItems,
  memoryCards,
  memoryItems,
  withoutOpenRahatPromises,
  memoryMode,
  PAGE_SIZE,
  preferences,
  readFilter,
  searchItems,
  searchPool,
  type DiaryRow,
  type MemoryFilter,
  type MemoryItem,
  type OwnRecordRow,
} from "@/components/memory/my-memory";
import { SKILLS_PAGE_COPY as SKILLS_COPY } from "@/lib/agent/skills-page";
import { ruleIsOut } from "@/lib/agent/skills-read";
import { todayInIndia } from "@/lib/attendance/register";
import { listMyMemory, memoryCopy, searchOwnMemory } from "@/lib/memory/operations";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { sectionLabel } from "@/lib/school/labels";
import { inSlices } from "@/lib/school/new-in-my-classes";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { readData } from "@/lib/supabase/read-guard";
import { termsFor } from "@/lib/terms";
import { readMyClassSections } from "../your-class/read";
import MemoryFilterForm from "./MemoryFilterForm";

// My memory for a member of staff (the memory plan, pull request 5; layout
// B, a card per child: the owner's choice of 1 November 2026), from the row
// under their name at the foot of the side menu. Everything they wrote in
// Rahat: their own diary (notes and promises, read by them alone) and the
// notes they put on the record about the children and applications they
// still reach. At the top, a note box (about nothing in particular or, for a
// Class teacher, their Section or one of its children; notes about any other
// child are written from the child's page) and the search. Then
// "Promises", the promises still to keep, each with Done; and a card for
// each child they wrote about, each Section, colleague and the rest, and
// "How I like to work" (components/memory/my-memory.ts, memoryCards). A
// child's card leads to the child's page; any other card opens its whole
// list here (?about=), where Correct, Mark outdated, Done and Delete work
// as on a child's page. Words to find (?q=) show what holds them as one
// list: looked for by meaning in Supermemory, and "Related" under a note
// finds the notes like it (pull request 8); with no key, or Supermemory
// down, the words are matched here and "Related" is not offered.
//
// Every read is the database's own: my_memory_list answers only the
// person's own diary while they are on the school's staff, and the row rule
// on record_notes only the notes about children and applications they still
// reach (migration 20261031120000). Supermemory only says which of those
// rows are alike (lib/memory/related.ts). The [school] layout above has
// already turned away anyone not of the school.
export const metadata: Metadata = { title: `${COPY.title} — Rahat` };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const LINK = "inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline-offset-4 hover:text-primary-hover hover:underline";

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
  const mode = memoryMode(filter);
  const base = `/${school}/memory`;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  // The words are looked for by meaning in Supermemory (pull request 8)
  // alongside the reads; null, and the plain match, when it cannot answer.
  const copy = memoryCopy();
  const [settings, diaryRows, recordRows, classSections, hits, rahatRows, skillRows] = await Promise.all([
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
    filter.words ? searchOwnMemory(copy, { schoolId, userId: user.id, staffId: actor.staffId }, filter.words) : Promise.resolve(null),
    // The promises Rahat picked up from the person's notes (pull request 9): their own diary only, by its row rule.
    supabase
      .from("personal_memory")
      .select("id")
      .eq("school_id", schoolId)
      .eq("side", "staff")
      .eq("kind", "commitment")
      .eq("source", "rahat")
      .is("replaced_at", null),
    // The skills the person's sign-in reads (rahat_skills_read), for the way into "Your skills".
    supabase.from("rahat_skills").select("scope, status, rulebook_id, school_rulebook(removed_at)").eq("school_id", schoolId).eq("side", "staff").in("status", ["active", "waiting"]),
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
  const promises = comingUp(diary, today, new Set((readData(rahatRows) ?? []).map((r) => r.id)));
  // The cards leave out a promise Rahat picked up that still shows under "Promises"; a search finds it.
  const cardItems = withoutOpenRahatPromises(items, promises);
  const ways = preferences(diary, terms.Section);
  // A search reaches the preferences too; the cards keep them on their own card.
  const { items: kept, way } = searchItems(mode === "search" ? searchPool(items, ways) : cardItems, filter, hits);
  const isAdmin = isAdminRole(actor.role);
  const skills = readData(skillRows) ?? [];
  const skillsInUse = skills.filter((k) => k.status === "active" && !ruleIsOut(k)).length;
  const skillsToAnswer = isAdmin ? skills.filter((k) => k.scope === "school" && k.status === "waiting").length : 0;
  const filtered = filter.words !== "" || filter.about !== "" || filter.closed;
  // The heading of the one card whose whole list shows; null when the person holds nothing on it.
  const focusHeading = mode === "card" ? cardHeading(filter.about, cardItems.find((i) => i.card === filter.about)) : null;

  // Each child's Section today, for the cards ("8-B, 3 notes"), read only when the cards show.
  const childIds = mode === "cards" ? [...new Set(kept.flatMap((i) => (i.card.startsWith("child:") && i.childId ? [i.childId] : [])))] : [];
  const childPlaces = new Map(
    (
      await inSlices(childIds, async (slice) =>
        readData(
          await supabase
            .from("enrollments")
            .select("student_id, sections(name, class_levels(name, short_name))")
            .eq("school_id", schoolId)
            .in("student_id", slice)
            .lte("valid_from", today)
            .or(`valid_to.is.null,valid_to.gte.${today}`),
        ) ?? [],
      )
    ).flatMap((p) => {
      const levels = p.sections?.class_levels;
      return p.sections && levels ? [[p.student_id, sectionLabel({ name: levels.name, shortName: levels.short_name }, p.sections.name)] as const] : [];
    }),
  );

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      {/* A promise in the bell leads here at #promises; the page streams in after the jump, so bring that part into view once it is in. */}
      <ScrollToHash />
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{COPY.intro}</p>

      <section aria-labelledby="write-heading" className="mt-10 max-w-[880px]">
        <h2 id="write-heading" className={H2}>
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

      <div className="mt-10">
        <MemoryFilterForm action={base} filter={filter} filtered={filtered} />
      </div>

      {mode === "cards" ? (
        <>
          <section id="promises" aria-labelledby="promises-heading" className="mt-12 scroll-mt-8">
            <h2 id="promises-heading" className={H2}>
              {COPY.promisesHeading}
            </h2>
            {promises.length > 0 ? (
              <ul className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {promises.map((p) => (
                  <li key={p.entryId} className="flex min-w-0 flex-col rounded-xl border border-border px-5 py-4">
                    <p className="line-clamp-3 whitespace-pre-line text-[18px] leading-[1.45] text-text">{p.body}</p>
                    <p className={`mt-1 text-[15px] leading-[1.5] ${p.overdue ? "font-medium text-primary-hover" : "text-muted"}`}>{p.when}</p>
                    {p.byRahat ? <p className="text-[15px] leading-[1.5] text-muted">{COPY.byRahat}</p> : null}
                    <PromiseDone slug={school} entryId={p.entryId} what={p.body} byRahat={p.byRahat} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[15px] leading-[1.5] text-muted">{COPY.promisesNone}</p>
            )}
          </section>

          <section id="your-notes" aria-labelledby="cards-heading" className="mt-12 scroll-mt-8">
            <h2 id="cards-heading" className={H2}>
              {COPY.cardsHeading}
            </h2>
            {kept.length === 0 ? <p className="mt-3 text-[18px] leading-[1.55] text-muted">{COPY.none}</p> : null}
            <MemoryCards
              cards={memoryCards(kept, filter.closed ? [...ways.current, ...ways.closed] : ways.current, {
                slug: school,
                base,
                closed: filter.closed,
                places: childPlaces,
              })}
            />
          </section>

          <section id="skills" aria-labelledby="skills-heading" className="mt-12 scroll-mt-8">
            <h2 id="skills-heading" className={H2}>
              {SKILLS_COPY.onMemoryHeading}
            </h2>
            <p className={`mt-2 text-[18px] leading-[1.55] text-muted ${PROSE}`}>{SKILLS_COPY.onMemoryLine(skillsInUse, skillsToAnswer)}</p>
            <a href={`${base}/skills`} className={LINK}>
              {SKILLS_COPY.onMemoryLink}
            </a>
          </section>
        </>
      ) : mode === "card" ? (
        <section id="your-notes" aria-labelledby="card-heading" className="mt-12 scroll-mt-8">
          <a href={filterHref(base, { ...filter, about: "", shown: PAGE_SIZE })} className={LINK}>
            <span aria-hidden="true">←&nbsp;</span>
            {CARD_COPY.back}
          </a>
          {filter.about === "ways" ? (
            <>
              <h2 id="card-heading" className={`mt-2 ${H2}`}>
                {COPY.howIWork}
              </h2>
              <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.howIWorkLead}</p>
              <div className="mt-4 grid items-start gap-12 xl:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]">
                <CardList slug={school} items={ways.current} closed={ways.closed} isAdmin={isAdmin} today={today} empty={COPY.howIWorkNone} related={false} />
                <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
                  <PreferenceBox slug={school} today={today} />
                </div>
              </div>
            </>
          ) : (
            <>
              <h2 id="card-heading" className={`mt-2 ${H2}`}>
                {focusHeading ?? CARD_COPY.nothingHere}
              </h2>
              <div className="max-w-[960px]">
                <CardList
                  slug={school}
                  items={kept.filter((i) => !i.view.closed)}
                  closed={filterItems(items, { ...filter, closed: true }).filter((i) => i.view.closed)}
                  isAdmin={isAdmin}
                  today={today}
                  empty={focusHeading ? CARD_COPY.nothingHere : ""}
                  more={{ base, filter }}
                  related={copy !== null}
                />
              </div>
            </>
          )}
        </section>
      ) : (
        <section id="your-notes" aria-labelledby="results-heading" className="mt-12 max-w-[960px] scroll-mt-8">
          <h2 id="results-heading" className={H2}>
            {COPY.resultsHeading}
          </h2>
          {kept.length > 0 ? (
            <>
              <p className="mt-3 text-[15px] text-muted" role="status">
                {way === "meaning"
                  ? COPY.found(Math.min(filter.shown, kept.length), kept.length)
                  : COPY.shown(Math.min(filter.shown, kept.length), kept.length)}
              </p>
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                {kept.slice(0, filter.shown).map((item) => (
                  <NoteItem
                    key={item.view.entryId}
                    slug={school}
                    note={item.view}
                    isAdmin={isAdmin}
                    today={today}
                    heading={item.heading}
                    readers={item.readers}
                    related={copy !== null && item.card !== "ways"}
                    marksWrong={false}
                  />
                ))}
              </ul>
              {kept.length > filter.shown ? (
                <p className="mt-4">
                  <a href={`${filterHref(base, { ...filter, shown: filter.shown + PAGE_SIZE })}#your-notes`} className={LINK}>
                    {way === "meaning" ? COPY.showMore : COPY.showOlder}
                  </a>
                </p>
              ) : null}
            </>
          ) : (
            <p className="mt-3 text-[18px] leading-[1.55] text-muted">{COPY.noneMatch}</p>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * One card's whole list: what still holds, newest first, then what is no
 * longer true under a closed line (or among them, when the filter asks for
 * it). Each note says who reads it, as the card's heading already says what
 * it is about.
 */
function CardList({
  slug,
  items,
  closed,
  isAdmin,
  today,
  empty,
  more,
  related,
}: {
  slug: string;
  items: readonly MemoryItem[];
  closed: readonly MemoryItem[];
  isAdmin: boolean;
  today: string;
  empty: string;
  /** For a list that can be long: where "Show older" leads. */
  more?: { base: string; filter: MemoryFilter };
  /** While Rahat has its Supermemory key: "Related" under each of the person's own notes still true. */
  related: boolean;
}) {
  const shownAll = more?.filter.closed ?? false;
  const list = shownAll ? [...items, ...closed].sort((a, b) => (a.notedAt < b.notedAt ? 1 : a.notedAt > b.notedAt ? -1 : 0)) : items;
  const limit = more ? more.filter.shown : list.length;
  // Only entries that are no longer true: they show at once, not behind a fold.
  const onlyClosed = list.length === 0 && closed.length > 0;
  return (
    <div className="mt-4 min-w-0">
      {list.length > 0 ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.slice(0, limit).map((item) => (
            <NoteItem key={item.view.entryId} slug={slug} note={item.view} isAdmin={isAdmin} today={today} readers={item.readers} related={related} marksWrong={false} />
          ))}
        </ul>
      ) : onlyClosed ? (
        <p className="text-[15px] leading-[1.5] text-muted">{CARD_COPY.nothingTrue}</p>
      ) : empty ? (
        <p className="text-[15px] leading-[1.5] text-muted">{empty}</p>
      ) : null}
      {more && list.length > limit ? (
        <p className="mt-4">
          <a href={`${filterHref(more.base, { ...more.filter, shown: more.filter.shown + PAGE_SIZE })}#your-notes`} className={LINK}>
            {COPY.showOlder}
          </a>
        </p>
      ) : null}
      {!shownAll && closed.length > 0 ? (
        <details className="mt-3" open={onlyClosed}>
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-[15px] font-medium text-primary hover:text-primary-hover">
            {NOTES_COPY.showClosed(closed.length)}
          </summary>
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
            {closed.map((item) => (
              <NoteItem key={item.view.entryId} slug={slug} note={item.view} isAdmin={isAdmin} today={today} readers={item.readers} marksWrong={false} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
