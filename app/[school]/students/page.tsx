import { Suspense } from "react";
import { notFound } from "next/navigation";
import RecentList from "@/components/app/RecentList";
import ScrollToHash from "@/components/app/ScrollToHash";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { isCbse } from "@/lib/attendance-rules/setup";
import { todayInIndia } from "@/lib/attendance/register";
import { RECENT_COPY } from "@/lib/habits/copy";
import { screensAdapt } from "@/lib/habits/adapts";
import { inRecentOrder, readRecent } from "@/lib/habits/recent";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { BOARD_REGISTRATION } from "./board-registration/copy";
import { OTHERS_PAGE, studentsCopy } from "./copy";
import { dayInWords } from "@/lib/school/dates";
import { readChildrenByIds, readFirstDayAhead, readOthers, readOverview, readSectionChildren, searchChildren } from "./read";
import Confirmations from "./Confirmations";
import { CONFIRM_ANCHOR, UNPLACED } from "./confirmation";

export const metadata = { title: "Students — Rahat" };

/**
 * The school's children (parent program P1.6), opening on a search box and
 * this session's Sections folded until opened, each with its count; the
 * children who have left, or are not in a Section yet, are found through the
 * search or the list at the foot (#445; the owner's choice (a), 31 October
 * 2026). Under the search box, "Recent": the children the person opened last,
 * newest first, each removable (habits, capability 4; lib/habits/recent.ts).
 * It makes way for the answer while the person is searching.
 *
 * The page sends children only for what the person opens or searches: at
 * NextGen's 3,500 children it used to send all of them, 4.8 MB. The count
 * line is still the database's (read.ts). What the person has open lives in
 * the address (?q=, ?section=, ?others=, ?from=, ?names=), so Back and a shared link
 * show the same thing.
 *
 * Every link on the page is a plain one that loads the next page afresh, like
 * the search form: opening a Section, folding it, clearing a search, paging
 * through the children in no Section, opening a child's record and "Admit a
 * child". A Next.js <Link> from this long page moves in a transition, which
 * Next.js 15.5 can leave stuck on the old page until a reload (#252,
 * vercel/next.js#98305): on NextGen's copy a Section button did nothing in
 * ten presses of ten, and a child's name in eight of eight. The moves within
 * the page land on the row the person was at (#class-…, #others), through
 * ScrollToHash, because the page streams in behind the school's loading
 * screen and the browser looks for the # before the row is there. When Rahat
 * moves to Next.js 16 these can go back to <Link>.
 *
 * Two things are deliberately not shown on a row. The hidden primary/secondary
 * split is an internal access rule, and in many schools "Division" means
 * Section (issue #84; docs/school-architecture.md part 14). And the record's
 * "unconfirmed" tag stays off until a parent's confirmation can clear it: today
 * nothing sets students.verified_at, so it would sit on every child for good
 * (issue #106; it returns with #112).
 *
 * The school is the one in the address, never the person's first staff
 * record: someone on the staff of two schools sees each school's own
 * children under its own address (#209).
 *
 * Whoever holds "admit children" (pupils.admit; the office by default) has
 * an "Admit child" button here (docs/admissions.md, step 1), and at a CBSE
 * school a link to "Board registration" beside it (./board-registration).
 *
 * Before a colleague's first day at the school the database shows them no
 * child (#1580), so the page says on which day the children open, in place
 * of "No students on the register yet." and the search.
 */

/** `names`: the Section whose families not confirmed are listed by name, or "none" for the children in no Section yet. */
type View = { q: string; section: string | null; others: boolean; from: number; names: string | null };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** The page's address for a view: only what is open goes in it; `at` is the place on the page to land. */
function hrefFor(school: string, view: View, at?: string): string {
  const params = new URLSearchParams();
  if (view.q) params.set("q", view.q);
  if (view.section) params.set("section", view.section);
  if (view.others) params.set("others", "1");
  if (view.others && view.from > 0) params.set("from", String(view.from));
  if (view.names) params.set("names", view.names);
  const query = params.toString();
  return `/${school}/students${query ? `?${query}` : ""}${at ? `#${at}` : ""}`;
}

/** Where a Class's row is on the page, for landing back on it. */
const classAnchor = (name: string) => `class-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
const OTHERS_ANCHOR = "others";

const CHIP =
  "inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-md border text-[16px] transition-colors duration-150 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const TEXT_LINK =
  "inline-flex items-center min-h-[44px] text-text text-[16px] font-medium underline underline-offset-4 decoration-muted hover:decoration-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 rounded-sm";
const GRID = "grid gap-2 lg:grid-cols-2 2xl:grid-cols-3";
const H2 = "font-heading font-semibold text-text text-[22px] leading-tight";

/** One child: their name opens their record; the line under it says the rest. */
function ChildCard({ href, name, detail, label }: { href: string; name: string; detail: string; label: string }) {
  return (
    <li className="bg-bg border border-border rounded-md">
      <a
        href={href}
        className="flex flex-col justify-center min-h-[56px] min-w-0 px-4 py-3 rounded-md focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px]"
        aria-label={label}
      >
        <span className="text-text text-[18px] truncate hover:underline underline-offset-4 decoration-muted">{name}</span>
        {detail ? <span className="text-muted text-[15px] tabular-nums truncate">{detail}</span> : null}
      </a>
    </li>
  );
}

export default async function StudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { school } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { supabase, schoolId } = actor;
  const today = todayInIndia();

  const sectionAsked = first(asked.section);
  const namesAsked = first(asked.names);
  const fromAsked = Number.parseInt(first(asked.from), 10);
  const view: View = {
    q: first(asked.q).trim().slice(0, 80),
    section: isUuid(sectionAsked) ? sectionAsked : null,
    others: first(asked.others) === "1",
    from: Number.isFinite(fromAsked) && fromAsked > 0 ? fromAsked : 0,
    names: isUuid(namesAsked) || namesAsked === UNPLACED ? namesAsked : null,
  };

  const [settings, firstDay, overview, found, recentIds] = await Promise.all([
    readSchoolSettings(supabase, schoolId),
    // Before their first day a member of staff reads no child (#1580): the page says when they open.
    readFirstDayAhead(actor, today),
    readOverview(actor, today),
    view.q ? searchChildren(actor, view.q, today) : null,
    // No Recent while searching, nor ever for the admin, whose screens Rahat does not arrange (audit F-254).
    view.q || !screensAdapt(actor.role) ? [] : readRecent(supabase, schoolId, "child"),
  ]);
  const copy = studentsCopy(termsFor(settings));
  if (firstDay) {
    return (
      <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
        <p className={`mt-2 text-muted text-[18px] ${PROSE}`}>{copy.firstDay(dayInWords(firstDay) ?? firstDay)}</p>
      </section>
    );
  }
  const admits = can(actor, "pupils.admit");
  const { registerCount, classes, placedIds } = overview;
  const othersCount = Math.max(0, registerCount - placedIds.size);

  // Only a Section of this session's opens; any other address shows them folded.
  const opened = view.section ? classes.flatMap((c) => c.sections).find((s) => s.id === view.section) ?? null : null;
  const [openChildren, others, recentFound] = await Promise.all([
    opened ? readSectionChildren(actor, opened.id, today) : null,
    view.others && othersCount > 0 ? readOthers(actor, placedIds, view.from, today) : null,
    readChildrenByIds(actor, recentIds, today),
  ]);
  // A child the person can no longer read, or no longer on the register, drops out here.
  const recent = inRecentOrder(recentIds, recentFound);

  const record = (id: string) => `/${school}/students/${id}`;
  const admNo = (no: string | null) => (no ? copy.adm(no) : "");

  return (
    <section className={`${PAGE_GUTTER} py-12 md:py-16`}>
      <ScrollToHash />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{copy.title}</h1>
        {admits ? (
          <div className="flex flex-wrap items-center gap-3">
            {isCbse(overview.board) ? (
              <a href={`/${school}/students/board-registration`} className={`${CHIP} bg-bg text-text border-edge hover:border-muted font-medium text-[18px]`}>
                {BOARD_REGISTRATION}
              </a>
            ) : null}
            <a
              href={`/${school}/students/admit`}
              className="inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-2.5 text-[18px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              {copy.admit}
            </a>
          </div>
        ) : null}
      </div>
      <p className="mt-2 text-muted text-[18px]">
        {copy.count(registerCount, overview.hasSession ? placedIds.size : null)}
      </p>

      {registerCount === 0 ? (
        <p className={`mt-8 text-text text-[18px] ${PROSE}`}>{copy.empty}</p>
      ) : (
        <>
          <form method="get" action={`/${school}/students`} role="search" className="mt-8 max-w-[760px]">
            <label htmlFor="find-a-child" className="block text-text text-[18px] font-medium">
              {copy.search.label}
            </label>
            <div className="mt-2 flex gap-3">
              <Input id="find-a-child" name="q" type="search" defaultValue={view.q} placeholder={copy.search.placeholder} autoComplete="off" className="flex-1" />
              <Button type="submit">{copy.search.button}</Button>
            </div>
          </form>

          {found ? (
            <div className="mt-6" aria-live="polite">
              <div className="flex flex-wrap items-center gap-x-6">
                <p className="text-text text-[18px]">
                  {found.children.length === 0
                    ? copy.search.none(view.q)
                    : found.more
                      ? copy.search.more
                      : copy.search.found(found.children.length, view.q)}
                </p>
                <a href={hrefFor(school, { ...view, q: "" })} className={TEXT_LINK}>
                  {copy.search.clear}
                </a>
              </div>
              {found.children.length > 0 ? (
                <ul className={`mt-4 ${GRID}`}>
                  {found.children.map((c) => (
                    <ChildCard
                      key={c.id}
                      href={record(c.id)}
                      name={c.name}
                      detail={[copy.place(c.place), admNo(c.admissionNo)].filter(Boolean).join(" · ")}
                      label={copy.openRecord(c.name)}
                    />
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {recent.length > 0 ? (
            <RecentList
              className="mt-10"
              schoolId={schoolId}
              kind="child"
              words={{ heading: RECENT_COPY.heading, remove: RECENT_COPY.remove }}
              items={recent.map((c) => ({
                id: c.id,
                href: record(c.id),
                title: c.name,
                detail: [copy.place(c.place), admNo(c.admissionNo)].filter(Boolean).join(" · "),
                label: copy.openRecord(c.name),
                removeLabel: RECENT_COPY.removeLabel(c.name),
              }))}
            />
          ) : null}

          <h2 className={`mt-12 ${H2}`}>{copy.sections.heading}</h2>
          {!overview.hasSession ? (
            <p className="mt-2 text-muted text-[18px]">{copy.sections.noSession}</p>
          ) : classes.length === 0 ? (
            <p className="mt-2 text-muted text-[18px]">{copy.sections.none}</p>
          ) : (
            <>
              <p className="mt-2 text-muted text-[18px]">{copy.sections.hint}</p>
              <ul className="mt-4 border-t border-border">
                {classes.map((klass) => {
                  const openHere = opened && klass.sections.some((s) => s.id === opened.id);
                  const anchor = classAnchor(klass.name);
                  return (
                    <li key={klass.name} id={anchor} className="border-b border-border py-4 scroll-mt-4">
                      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                        <h3 className="w-40 shrink-0 text-text text-[18px] font-medium">{klass.name}</h3>
                        <ul className="flex flex-wrap gap-2">
                          {klass.sections.map((s) => {
                            const isOpen = opened?.id === s.id;
                            return (
                              <li key={s.id}>
                                <a
                                  href={hrefFor(school, { ...view, section: isOpen ? null : s.id }, anchor)}
                                  aria-current={isOpen ? "true" : undefined}
                                  aria-label={copy.sections.chip(s.label, s.count)}
                                  className={`${CHIP} ${isOpen ? "bg-primary text-on-primary border-primary hover:bg-primary-hover" : "bg-bg text-text border-edge hover:border-muted"}`}
                                >
                                  <span className="font-medium">{s.label}</span>
                                  <span className={`tabular-nums ${isOpen ? "" : "text-muted"}`}>{s.count}</span>
                                </a>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                      {openHere && opened && openChildren ? (
                        <div className="mt-4">
                          <div className="flex flex-wrap items-center gap-x-6">
                            <p className="text-text text-[18px] font-medium">
                              {copy.sections.open(opened.label, openChildren.length)}
                            </p>
                            <a href={hrefFor(school, { ...view, section: null }, anchor)} className={TEXT_LINK}>
                              {copy.sections.fold}
                            </a>
                          </div>
                          {openChildren.length === 0 ? (
                            <p className="mt-2 text-muted text-[18px]">{copy.sections.empty}</p>
                          ) : (
                            <ul className={`mt-3 ${GRID}`}>
                              {openChildren.map((c) => (
                                <ChildCard
                                  key={c.id}
                                  href={record(c.id)}
                                  name={c.name}
                                  detail={[c.rollNo ? copy.sections.roll(c.rollNo) : "", admNo(c.admissionNo)].filter(Boolean).join(" · ")}
                                  label={copy.openRecord(c.name)}
                                />
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <h2 id={OTHERS_ANCHOR} className={`mt-12 scroll-mt-4 ${H2}`}>
            {copy.others.heading}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-x-6">
            <p className="text-muted text-[18px]">{othersCount === 0 ? copy.others.none : copy.others.count(othersCount)}</p>
            {othersCount > 0 ? (
              <a href={hrefFor(school, { ...view, others: !view.others, from: 0 }, OTHERS_ANCHOR)} className={TEXT_LINK}>
                {view.others ? copy.others.hide : copy.others.show}
              </a>
            ) : null}
          </div>
          {others && others.children.length > 0 ? (
            <div className="mt-4">
              <ul className={GRID}>
                {others.children.map((c) => (
                  <ChildCard
                    key={c.id}
                    href={record(c.id)}
                    name={c.name}
                    detail={[copy.place(c.place), admNo(c.admissionNo)].filter(Boolean).join(" · ")}
                    label={copy.openRecord(c.name)}
                  />
                ))}
              </ul>
              {others.total > OTHERS_PAGE ? (
                <div className="mt-4 flex flex-wrap items-center gap-x-6">
                  <p className="text-muted text-[16px] tabular-nums">
                    {copy.others.range(others.from + 1, others.from + others.children.length, others.total)}
                  </p>
                  {others.from > 0 ? (
                    <a href={hrefFor(school, { ...view, from: Math.max(0, others.from - OTHERS_PAGE) }, OTHERS_ANCHOR)} className={TEXT_LINK}>
                      {copy.others.previous}
                    </a>
                  ) : null}
                  {others.from + others.children.length < others.total ? (
                    <a href={hrefFor(school, { ...view, from: others.from + OTHERS_PAGE }, OTHERS_ANCHOR)} className={TEXT_LINK}>
                      {copy.others.next}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Working it out takes a second in a school of 3,500 children, so it follows the rest of the page, at the foot,
              where nothing moves when it arrives. */}
          {admits && overview.hasSession ? (
            <Suspense fallback={null}>
              <Confirmations actor={actor} classes={classes} copy={copy} names={view.names} hrefOf={(names) => hrefFor(school, { ...view, names }, CONFIRM_ANCHOR)} today={today} />
            </Suspense>
          ) : null}
        </>
      )}
    </section>
  );
}
