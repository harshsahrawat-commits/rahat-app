/**
 * One Class's list for next year (docs/school-architecture.md, part 8; the
 * owner, 22 December 2026): every child coming up, the Section Rahat or the
 * holder put them in, and how each new Section is balanced: its children
 * against its seats, and its share of the Class's top, middle and bottom
 * thirds by this year's published marks. Whoever holds Section allotment for
 * the Class changes and saves it (./ArrangeList.tsx); the principal reads
 * the same page with nothing to press.
 *
 * Opening a list is a change (Rahat fills it), so it takes a press of Start,
 * never a visit.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import type { SectionBalance } from "@/lib/school/next-year";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { schoolWords } from "../../admin/school-words";
import Crumbs from "../../classes/Crumbs";
import { nextYearCopy } from "../copy";
import { opensNextYear, readClassList, readIncomingMarks, readYears, type IncomingMarks } from "../read";
import ArrangeList from "./ArrangeList";
import StartList from "./StartList";

export async function generateMetadata({ params }: { params: Promise<{ school: string; classId: string }> }): Promise<Metadata> {
  const { school, classId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = nextYearCopy((await schoolWords(actor.schoolId)).terms);
  if (!opensNextYear(actor) || !isUuid(classId)) return { title: COPY.tabTitle };
  const found = readData(await actor.supabase.from("class_levels").select("name").eq("school_id", actor.schoolId).eq("id", classId).maybeSingle());
  return { title: found ? COPY.classTitle(found.name) : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.3]";
const TEXT = `mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`;

/** The new Sections side by side: seats, thirds, and those with no marks. */
function Balance({ sections, copy }: { sections: SectionBalance[]; copy: ReturnType<typeof nextYearCopy> }) {
  const shown = (["top", "middle", "bottom", "none", "closed"] as const).filter(
    // The three thirds always; the other two only when some child is in them.
    (b) => (b !== "none" && b !== "closed") || sections.some((s) => s.bands[b] > 0),
  );
  return (
    <section aria-labelledby="new-sections" className="min-w-0">
      <h2 id="new-sections" className={H2}>
        {copy.balance}
      </h2>
      <p className="mt-1 text-[15px] leading-[1.5] text-muted">{copy.bandsHint}</p>
      <div className="mt-4 overflow-x-auto rounded-md border border-border">
        <table className="w-full border-collapse text-left text-[15px]">
          <thead>
            <tr className="border-b border-border bg-surface text-muted">
              <td className="px-3 py-2" />
              {sections.map((s) => (
                <th key={s.id} scope="col" className="px-3 py-2 text-[18px] font-semibold text-text">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            <tr className="border-b border-border">
              <th scope="row" className="px-3 py-2 font-medium text-text">
                {copy.list}
              </th>
              {sections.map((s) => (
                <td key={s.id} className={`px-3 py-2 ${s.overSeats ? "font-medium text-primary-hover" : "text-text"}`}>
                  <span className="block text-[18px] font-semibold">{s.children}</span>
                  {s.capacity === null ? null : <span className="block text-[14px]">{copy.seatsFor(s.capacity)}</span>}
                  {s.repeating > 0 ? <span className="block text-[14px] text-muted">{copy.repeating(s.repeating)}</span> : null}
                  {s.alreadyPlaced > 0 ? <span className="block text-[14px] text-muted">{copy.already(s.alreadyPlaced)}</span> : null}
                </td>
              ))}
            </tr>
            {shown.map((b) => (
              <tr key={b} className="border-b border-border last:border-b-0">
                <th scope="row" className="px-3 py-2 font-medium text-text">
                  {copy.bands[b]}
                </th>
                {sections.map((s) => (
                  <td key={s.id} className="px-3 py-2 text-[16px] text-text">
                    {s.bands[b]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sections.some((s) => s.overSeats) ? (
        <div className="mt-3 rounded-md border border-primary px-4 py-3 text-[15px] leading-[1.5] text-text">
          {sections
            .filter((s) => s.overSeats)
            .map((s) => (
              <p key={s.id} className="font-medium">
                {copy.over(s.label, s.children, s.capacity!)}
              </p>
            ))}
          <p className="mt-1 text-muted">{copy.overHint}</p>
        </div>
      ) : null}
    </section>
  );
}

/** The published marks of one child coming up, beside the list, for its holder, who can't open them on the child's page. */
function ChildMarks({ name, year, marks, closeHref, copy }: { name: string; year: string; marks: IncomingMarks; closeHref: string; copy: ReturnType<typeof nextYearCopy> }) {
  return (
    <section aria-labelledby="child-marks" className="min-w-0 rounded-md border border-edge bg-bg px-5 py-4">
      <div className="flex items-start justify-between gap-4">
        <h2 id="child-marks" className={H2}>
          {copy.marksOf(name)}
        </h2>
        <Link href={closeHref} scroll={false} prefetch={false} className="mt-1 shrink-0 text-[15px] font-medium text-text underline decoration-muted/40 decoration-1 underline-offset-4 hover:decoration-muted">
          {copy.close}
        </Link>
      </div>
      <p className="mt-1 text-[15px] leading-[1.5] text-muted">{copy.marksIn(year)}</p>
      {marks.subjects.map((s) => (
        <div key={s.subject} className="mt-4">
          <h3 className="text-[16px] font-semibold text-text">{s.subject}</h3>
          <ul className="mt-1 divide-y divide-border">
            {s.tests.map((t) => (
              <li key={t.testId} className="flex items-baseline justify-between gap-4 py-2 text-[15px]">
                <span className="min-w-0 text-text">
                  {t.name}
                  {t.on ? <span className="block text-[14px] text-muted">{dayInWords(t.on)}</span> : null}
                </span>
                <span className={`shrink-0 tabular-nums ${t.mark.kind === "marks" ? "text-text" : "text-muted"}`}>
                  {t.mark.kind === "marks" ? copy.outOf(t.mark.value, t.max) : t.mark.kind === "absent" ? copy.absent : copy.noMark}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default async function NextYearClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string }>;
  searchParams: Promise<{ session?: string | string[]; marks?: string | string[] }>;
}) {
  const [{ school, classId }, query] = await Promise.all([params, searchParams]);
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const COPY = nextYearCopy((await schoolWords(actor.schoolId)).terms);
  // A mistyped address is "not found", not a failed read.
  if (!isUuid(classId)) notFound();
  const opens = opensNextYear(actor);
  const { shown, from, currentId } = opens ? await readYears(actor, query.session) : { shown: null, from: null, currentId: null };
  const list = shown && from ? await readClassList(actor, shown, from, classId.toLowerCase()) : null;
  if (!shown || !list) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <p className={TEXT}>{!opens ? COPY.notForYou : shown ? COPY.notHere(shown.name) : COPY.noYear}</p>
        {opens ? null : <p className={`mt-2 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{COPY.notForYouHint}</p>}
      </section>
    );
  }

  const begun = shown.id === currentId;
  const unplaced = list.children.filter((c) => c.outcome === null).length;
  // One child's marks beside the list (?marks=), only for a child whose marks open here and not on their own page.
  const asked = list.children.find((c) => c.studentId === query.marks && c.marksHere);
  const childMarks = asked && from ? await readIncomingMarks(actor, from, asked.studentId) : null;
  const canChange = list.arranges && (list.status === "open" || list.status === "saved");
  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs trail={[{ label: COPY.heading, href: `/${school}/next-year?session=${shown.id}` }, { label: list.className }]} />
      <h1 className={`mt-3 ${H1}`}>{`${list.className}, ${shown.name}`}</h1>
      {list.status === "not_started" ? (
        <>
          <p className={TEXT}>{COPY.notStarted(list.className, shown.name)}</p>
          {list.arranges ? (
            <>
              <p className={`mt-2 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{COPY.startHint(begun)}</p>
              <StartList school={school} classId={list.classId} yearId={shown.id} words={{ start: COPY.start, starting: COPY.starting }} />
            </>
          ) : null}
        </>
      ) : (
        <>
          <p className="mt-3 max-w-[90ch] text-[16px] leading-[1.55] text-muted">
            {list.status === "saved" ? (
              <>
                <span className="font-medium text-text">{COPY.savedBy(list.savedBy, list.savedOn ? dayInWords(list.savedOn) : null)}.</span> {COPY.savedLine(begun)}
              </>
            ) : list.status === "done" ? (
              COPY.doneLine
            ) : (
              COPY.openLine(begun)
            )}
          </p>
          {list.status === "saved" && unplaced > 0 ? <p className="mt-2 max-w-[90ch] text-[16px] font-medium leading-[1.55] text-primary-hover">{COPY.savedUnplaced(unplaced)}</p> : null}
          <div className="mt-8 grid gap-8 xl:grid-cols-[minmax(0,1fr)_20rem] 2xl:grid-cols-[minmax(0,1fr)_30rem] 2xl:gap-10">
            <div className="order-2 min-w-0 xl:order-1">
              {list.children.length === 0 && list.repeating.length === 0 ? (
                list.status === "done" ? null : <p className="text-[18px] text-text">{COPY.empty}</p>
              ) : (
                <ArrangeList
                  school={school}
                  classId={list.classId}
                  yearId={shown.id}
                  listId={list.listId!}
                  canChange={canChange}
                  canSave={canChange && list.status === "open"}
                  items={list.children}
                  sections={list.sections.map((s) => ({ id: s.id, label: s.label }))}
                  repeating={list.repeating}
                  terms={(await schoolWords(actor.schoolId)).terms}
                />
              )}
            </div>
            <div className="order-1 flex flex-col gap-8 xl:sticky xl:top-4 xl:order-2 xl:max-h-[calc(100vh-2rem)] xl:self-start xl:overflow-y-auto">
              <div aria-live="polite" className={childMarks ? "" : "hidden"}>
                {childMarks && asked && from ? <ChildMarks name={asked.name} year={from.name} marks={childMarks} closeHref={`/${school}/next-year/${list.classId}?session=${shown.id}`} copy={COPY} /> : null}
              </div>
              <Balance sections={list.sections} copy={COPY} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
