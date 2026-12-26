/**
 * "Progress card" in Your Class (audit F-162; Harsh, 22 December 2026: "Mrs
 * Das (UKG-A) opens Aarav's progress card, marks a level in each area, writes
 * a remark, and the parents read it at the end of term. She never sees a
 * marks screen."). In a Class that keeps a progress card in place of tests
 * (Nursery to UKG, or up to Class 2 where the school chooses, once the Rahat
 * team switches the card on; progress_card_classes()), the Class teacher
 * fills each child's card for a term and shares the term's cards with the
 * families.
 *
 * The page lists the term's children of the Section by roll number (those
 * placed in it on a day of the term so far, also one who has since moved on,
 * since a term's card stays with the Section the child sat in), with how far
 * each card has got ("3 of 6 areas", "Shared on 12 March 2027"), and opens
 * one child's card on the right (CardForm). Share sends every finished card
 * of the term not yet shared, a level in each of the six areas (ShareCards).
 * The database decides who reaches what (migration 20261224080000): the
 * Sections listed are the ones the person keeps (progress_card_sections()),
 * her Sections today and, once the school year is over, last year's, whose
 * cards stay open for whoever was their Class teacher on the year's last day,
 * or the admin (#1649; the coordinator's choice, 23 December 2026), each in a
 * Class that keeps a progress card (progress_card_classes()). Anyone who
 * keeps none reaches only the words saying so, as on Your Class, and a Class
 * teacher whose Sections all keep marks is told that. Each
 * save sends the moment the card was read, so a save over a colleague's
 * newer one is refused and the card is opened again (progress_card_stale).
 *
 * A person with two Sections picks one (?section=); ?term= picks a begun term
 * of the Section's session (the latest by default) and ?child= the card on
 * the right. Plain links (#252).
 */

import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { areasFilled, cardFinished, PROGRESS_AREAS } from "@/lib/progress-card/areas";
import { isAdminRole } from "@/lib/roles";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { YOUR_CLASS_COPY } from "../copy";
import { readMyClassSections } from "../read";
import CardForm from "./CardForm";
import { PROGRESS_CARD_COPY as COPY } from "./copy";
import { readCardSetting, readKeptSections, readSectionCards } from "./read";
import ShareCards from "./ShareCards";

export const metadata: Metadata = { title: COPY.tabTitle };

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.3] tracking-tight";
const LINK = "text-primary underline-offset-4 hover:underline";

type Search = { section?: string | string[]; term?: string | string[]; child?: string | string[] };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** "12 March 2027", the day in India a moment fell on. */
const dayOf = (moment: string) => dayInWords(todayInIndia(new Date(moment))) ?? "";

export default async function ProgressCardPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<Search> }) {
  const { school } = await params;
  const asked = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const today = todayInIndia();
  const [sections, mine] = await Promise.all([readKeptSections(actor, today), readMyClassSections(actor)]);
  const shown = (s: (typeof sections)[number]) => (s.closedYear ? COPY.lastYearSection(s.label, s.closedYear) : s.label);

  // A Class teacher today whose Sections all keep marks is told so, not that she is no Class teacher.
  if (sections.length === 0 && mine.length > 0) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{COPY.noneCovered(mine.map((m) => m.label))}</p>
      </section>
    );
  }

  if (sections.length === 0) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{YOUR_CLASS_COPY.notClassTeacher}</p>
          {isAdminRole(actor.role) ? (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">
              {YOUR_CLASS_COPY.notClassTeacherAdmin.before}
              <Link href={`/${school}/admin/staff/class-teachers`} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
                {YOUR_CLASS_COPY.notClassTeacherAdmin.link}
              </Link>
              {YOUR_CLASS_COPY.notClassTeacherAdmin.after}
            </p>
          ) : (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">{YOUR_CLASS_COPY.notClassTeacherHint}</p>
          )}
        </div>
      </section>
    );
  }

  const chosen = sections.length === 1 ? sections[0] : sections.find((s) => s.id === one(asked.section));
  if (!chosen) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <p className="mt-3 text-text text-[20px]">{YOUR_CLASS_COPY.which}</p>
        <ul className="mt-6 flex flex-wrap gap-3">
          {sections.map((s) => (
            <li key={s.id}>
              <a
                href={`/${school}/your-class/progress-card?section=${s.id}`}
                className="flex min-h-[64px] min-w-[8rem] items-center rounded-md border border-border bg-bg px-4 py-3 text-[18px] font-medium text-text hover:border-muted hover:underline underline-offset-4 decoration-muted"
              >
                {shown(s)}
              </a>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const base = `/${school}/your-class/progress-card?${sections.length > 1 ? `section=${chosen.id}&` : ""}`;
  const yourClass = `/${school}/your-class${mine.length > 1 && mine.some((m) => m.id === chosen.id) ? `?section=${chosen.id}` : ""}`;
  const header = (
    <>
      <a href={yourClass} className={`${LINK} text-[15px]`}>
        {COPY.back}
      </a>
      <h1 className={`mt-3 ${H1}`}>{COPY.title(shown(chosen))}</h1>
      {chosen.closedYear ? <p className={`mt-3 text-muted text-[16px] leading-[1.55] ${PROSE}`}>{COPY.lastYearNote(chosen.closedYear)}</p> : null}
    </>
  );
  const sentence = (words: string) => (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {header}
      <p className={`mt-4 text-text text-[18px] leading-[1.55] ${PROSE}`}>{words}</p>
    </section>
  );

  const setting = await readCardSetting(actor, chosen.id, today);
  if (!setting) notFound();
  if (!setting.covered) return sentence(COPY.notCovered(chosen.label));
  const term = setting.terms.find((t) => t.id === one(asked.term)) ?? setting.terms[setting.terms.length - 1];
  if (!term) return sentence(COPY.noTerms);

  const rows = await readSectionCards(actor, chosen.id, term.id, today);
  if (rows.length === 0) return sentence(COPY.noChildren);
  // Only a finished card is ever shared (share_progress_cards()), so every shared card counts as finished too.
  const finished = rows.filter((r) => r.card !== null && cardFinished(r.card.areas));
  const shared = rows.filter((r) => r.card?.sharedAt);
  const ready = finished.filter((r) => !r.card!.sharedAt).length;
  const unfinished = rows.length - finished.length;
  const open = rows.find((r) => r.studentId === one(asked.child)) ?? rows[0]!;
  const openShared = open.card?.sharedAt ?? null;
  const linkTo = (o: { term?: string; child?: string }) => `${base}term=${o.term ?? term.id}${o.child ? `&child=${o.child}` : ""}`;
  const stateOf = (r: (typeof rows)[number]) => {
    const at = r.card?.sharedAt;
    if (at) return COPY.sharedOn(dayOf(at));
    const n = r.card ? areasFilled(r.card.areas) : 0;
    return n === 0 ? COPY.notStarted : n === PROGRESS_AREAS.length ? COPY.allFilled : COPY.filled(n, PROGRESS_AREAS.length);
  };

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      {header}

      {setting.terms.length > 1 ? (
        <nav aria-label={COPY.term} className="mt-5 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[15px] font-medium text-muted">{COPY.term}</span>
          {setting.terms.map((t) => (
            <a
              key={t.id}
              href={linkTo({ term: t.id, child: open.studentId })}
              aria-current={t.id === term.id ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-[15px] font-medium ${
                t.id === term.id ? "border-primary bg-current-page shadow-current-page text-text" : "border-border bg-bg text-text hover:border-muted"
              }`}
            >
              {t.name}
            </a>
          ))}
        </nav>
      ) : null}

      <p className={`mt-5 text-text text-[18px] leading-[1.55] tabular-nums ${PROSE}`}>{COPY.summary(rows.length, finished.length, shared.length)}</p>

      <ShareCards key={term.id} school={school} sectionId={chosen.id} termId={term.id} ready={ready} unfinished={unfinished} />

      <div className="mt-8 grid items-start gap-10 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-labelledby="children">
          <h2 id="children" className={H2}>
            {COPY.children}
          </h2>
          <table className="mt-3 w-full border-collapse text-left text-[15px]">
            <thead>
              <tr className="border-b border-border text-muted">
                <th scope="col" className="w-14 py-2 pr-3 font-medium">
                  {COPY.roll}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {COPY.name}
                </th>
                <th scope="col" className="py-2 font-medium">
                  {COPY.card}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const here = r.studentId === open.studentId;
                return (
                  <tr key={r.studentId} className={`border-b border-border align-top ${here ? "bg-surface" : ""}`}>
                    <td className="py-3 pr-3 tabular-nums text-muted">{r.rollNo ?? YOUR_CLASS_COPY.dash}</td>
                    <td className="py-3 pr-3">
                      <a href={linkTo({ child: r.studentId })} aria-current={here ? "true" : undefined} className={`font-medium text-text ${LINK}`}>
                        {r.name}
                      </a>
                      {r.placedToday || chosen.closedYear ? null : <span className="block text-[14px] text-muted">{COPY.notHereNow(chosen.label)}</span>}
                    </td>
                    <td className="py-3 text-text tabular-nums">
                      {stateOf(r)}
                      {here ? <span className="text-muted"> · {COPY.here}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="card">
          <h2 id="card" className={H2}>
            {COPY.cardOf(open.name)}
          </h2>
          <CardForm
            key={`${term.id}:${open.studentId}`}
            school={school}
            studentId={open.studentId}
            termId={term.id}
            areas={open.card?.areas ?? {}}
            seen={open.card?.savedAt ?? null}
            reopen={linkTo({ child: open.studentId })}
            shared={openShared ? COPY.sharedCard(dayOf(openShared), open.card?.writerName || null) : null}
          />
        </section>
      </div>
    </section>
  );
}
