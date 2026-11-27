/**
 * One Section in Classes, as the principal and the admin see it (Harsh, 3
 * November 2026): everything about the Section, a summary card for each part.
 * Each card holds its heading, one big line and one small line, and the
 * whole card opens the full part ("just have the heading of the card with a
 * summary of what it is. Then one can click on it and view the entire thing
 * inside"): today's attendance opens who is present, absent or on leave
 * inside the Section (./attendance; the register itself is for the staff
 * who take attendance, #228), report cards open the
 * Section's cards for issuing, results open every child's marks under
 * Marks, and children open their list inside the Section (./children).
 * Attendance this term (./term-attendance), who teaches the Section
 * (./teachers), the notices its families were sent (./notices; this
 * month's count and the latest), what is coming up in the school calendar
 * (./coming-up) and how the Section is doing in its published marks this
 * term (./analytics; the average and the lowest subject, worked out by
 * lib/marks/section-analytics.ts against the school's own pass mark) and the
 * remarks shared with its families after a parent-teacher meeting (./remarks;
 * never those still being written, Harsh's choice of 3 November 2026) open
 * pages of their own inside it too.
 *
 * Only the principal and the admin reach it (seesClasses); a Section that
 * isn't the school's, or a mistyped address, is "not found". Every read goes
 * through the person's own sign-in, and one that fails reaches the "couldn't
 * load" screen (#75). Plain links (#252).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayInIndia } from "@/lib/attendance/register";
import { readCardTerms } from "@/lib/documents/card-records";
import { issuesCards, readCardCounts } from "@/lib/documents/issuer-cards";
import { sectionSummary } from "@/lib/marks/section-analytics";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { staffForPage } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { datesInWords } from "../../../admin/calendar/build";
import { schoolWords } from "../../../admin/school-words";
import { schoolCalendars } from "../../../calendar-reads";
import { readSectionResults } from "../../../marks/results";
import { classesWords } from "../../copy";
import { readSectionView, seesClasses } from "../../read";
import { readsRegister, registersRead, todaysRegistersRead } from "../../attendance-rules-read";
import { comingUpFor, readSectionNotices, readSectionTeachers, readSessionStart, readTermAttendance } from "../../section-parts";
import { nextMeeting, readSectionRemarks } from "../../section-remarks";
import Crumbs from "../../Crumbs";

export async function generateMetadata({ params }: { params: Promise<{ school: string; sectionId: string }> }): Promise<Metadata> {
  const { school, sectionId } = await params;
  const actor = await staffForPage(school);
  if (!actor) return {};
  const COPY = classesWords((await schoolWords(actor.schoolId)).terms);
  if (!seesClasses(actor.role) || !isUuid(sectionId)) return { title: COPY.tabTitle };
  const view = await readSectionView(actor, sectionId.toLowerCase(), todayInIndia());
  return { title: view ? `${view.label} — Rahat` : COPY.tabTitle };
}

const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight";

/** A summary card: its heading, one big line and one small line; the whole card opens the part. */
function SummaryCard({ href, heading, lead, line, strong = false }: { href: string; heading: string; lead: string; line: string; strong?: boolean }) {
  return (
    <li>
      <a
        href={href}
        className="group flex h-full min-h-[150px] flex-col gap-1.5 rounded-lg border border-border bg-surface px-5 pt-5 pb-[18px] transition-colors duration-150 hover:border-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        <span className="flex items-center justify-between gap-3">
          <span className="text-[18px] font-semibold text-text">{heading}</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-primary transition-transform duration-150 motion-safe:group-hover:translate-x-0.5">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </span>
        <span className={`mt-4 text-[24px] font-semibold leading-[1.2] tabular-nums ${strong ? "text-primary" : "text-text"}`}>{lead}</span>
        <span className="text-[15px] text-muted">{line}</span>
      </a>
    </li>
  );
}

export default async function SectionPage({ params }: { params: Promise<{ school: string; sectionId: string }> }) {
  const { school, sectionId: asked } = await params;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const { settings, terms: words } = await schoolWords(actor.schoolId);
  const COPY = classesWords(words);

  if (!seesClasses(actor.role)) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className={H1}>{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notForYou}</p>
          <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notForYouHint}</p>
        </div>
      </section>
    );
  }
  // A mistyped address is "not found", not a failed read.
  if (!isUuid(asked)) notFound();
  const sectionId = asked.toLowerCase();
  const today = todayInIndia();
  const [view, results, cardTerms, teachers, calendars, reads] = await Promise.all([
    readSectionView(actor, sectionId, today),
    // The cards work out their own numbers from the marks, so no class averages are asked for.
    readSectionResults(actor, sectionId, { averages: false }),
    issuesCards(actor) ? readCardTerms(actor.supabase, actor.schoolId, today) : Promise.resolve(null),
    readSectionTeachers(actor, sectionId, today),
    schoolCalendars(actor.schoolId),
    // Whose register the person reads (#987): an in-charge of some Classes opens every Section here.
    // Today's card also counts a register she covers today; the term's does not.
    Promise.all([registersRead(actor), todaysRegistersRead(actor, today)]),
  ]);
  if (!view) notFound();
  const ownRegister = readsRegister(reads[0], sectionId);
  const ownToday = readsRegister(reads[1], sectionId);
  const termId = cardTerms?.first ?? null;
  const term = cardTerms?.terms.find((t) => t.id === termId)?.name ?? null;
  const [cards, attendance, notices, meetings] = await Promise.all([
    termId ? readCardCounts(actor, termId).then((counts) => counts.get(sectionId)) : Promise.resolve(undefined),
    readTermAttendance(actor, view, today, null),
    // This month's, in India: the card's count and the latest.
    readSectionNotices(actor, view, `${today.slice(0, 7)}-01`),
    // This session's shared remarks; this month's when the session can't be read.
    readSessionStart(actor, view.sessionId).then((start) => readSectionRemarks(actor, view, start ?? `${today.slice(0, 7)}-01`)),
  ]);
  const soon = comingUpFor(calendars, view.classId, today);
  const first = soon[0] ? { name: soon[0].name, datesInWords: datesInWords(soon[0]) } : null;
  const meeting = nextMeeting(calendars, view.classId, today);
  const shared = meetings[0] ? { children: meetings[0].children.length, remarks: meetings[0].remarks } : null;

  const tests = (results?.subjects ?? []).flatMap((s) => s.tests.map((t) => ({ subject: s.subject, test: t.name, on: t.conductedOn ?? "" })));
  const latest = tests.length > 0 ? tests.reduce((a, b) => (b.on > a.on ? b : a)) : null;
  const subjects = (results?.subjects ?? []).filter((s) => s.tests.length > 0).length;
  // How the Section is doing this term: the term the attendance card counts (none begun: the whole session).
  const doing = results ? sectionSummary(results, attendance.term, settings.passMarkPercent) : null;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Crumbs
        trail={[
          { label: COPY.heading, href: `/${school}/classes` },
          { label: view.className, href: `/${school}/classes/${view.classId}` },
          { label: view.label },
        ]}
      />
      <h1 className={`mt-3 ${H1}`}>{view.label}</h1>
      <p className="mt-2 text-[16px] text-muted">{COPY.sectionFacts(view.classTeachers, view.children.length)}</p>

      <ul className="mt-8 grid max-w-[88rem] gap-5 grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]">
        <SummaryCard
          href={`/${school}/classes/sections/${sectionId}/attendance`}
          heading={COPY.attendanceCard}
          lead={ownToday ? COPY.attendanceLead(view.counts, view.openToday) : COPY.notYourRegisterLead}
          line={ownToday ? COPY.attendanceLine(view.counts, view.openToday, view.takenBy) : COPY.notYourRegisterLine}
        />
        <SummaryCard
          href={`/${school}/classes/sections/${sectionId}/term-attendance`}
          heading={COPY.termCard}
          lead={ownRegister ? COPY.termLead(attendance.term, attendance.percent) : COPY.notYourRegisterLead}
          line={ownRegister ? COPY.termLine(attendance.term, attendance.next, attendance.days, today) : COPY.notYourRegisterLine}
        />
        {cardTerms ? (
          <SummaryCard
            href={termId ? `/${school}/report-cards/${sectionId}?term=${termId}` : `/${school}/report-cards/${sectionId}`}
            heading={COPY.reportCardsCard}
            lead={COPY.reportCardsLead(cards?.waiting ?? 0, cards?.issued ?? 0)}
            line={COPY.reportCardsLine(term, cards?.issued ?? 0, cards?.sent_back ?? 0, cards?.waiting ?? 0)}
            strong={(cards?.waiting ?? 0) > 0}
          />
        ) : null}
        <SummaryCard
          href={`/${school}/marks/sections/${sectionId}`}
          heading={COPY.resultsCard}
          lead={COPY.resultsLead(subjects, tests.length)}
          line={COPY.resultsLine(latest)}
        />
        <SummaryCard
          href={`/${school}/classes/sections/${sectionId}/analytics`}
          heading={COPY.doingCard(view.label)}
          lead={COPY.doingLead(doing?.average ?? null)}
          line={COPY.doingLine(doing?.average ?? null, doing?.lowest ?? null, attendance.term?.name ?? null, doing?.tests ?? 0)}
        />
        <SummaryCard
          href={`/${school}/classes/sections/${sectionId}/remarks`}
          heading={COPY.remarksCard}
          lead={COPY.remarksLead(meetings[0]?.day ?? null)}
          line={COPY.remarksLine(shared, meeting ? datesInWords(meeting) : null)}
        />
        <SummaryCard
          href={`/${school}/classes/sections/${sectionId}/teachers`}
          heading={COPY.teachersCard}
          lead={COPY.teachersLead(teachers.teachers)}
          line={COPY.teachersLine(teachers.subjects.length, teachers.withoutTeacher)}
        />
        <SummaryCard
          href={`/${school}/classes/sections/${sectionId}/notices`}
          heading={COPY.noticesCard}
          lead={COPY.noticesLead(notices.length)}
          line={COPY.noticesLine(notices[0]?.title ?? null)}
        />
        <SummaryCard
          href={`/${school}/classes/sections/${sectionId}/coming-up`}
          heading={COPY.comingUpCard}
          lead={COPY.comingUpLead(first)}
          line={COPY.comingUpLine(first, soon.length - 1)}
        />
        <SummaryCard
          href={`/${school}/classes/sections/${sectionId}/children`}
          heading={COPY.childrenCard}
          lead={COPY.childrenLead(view.children.length)}
          line={COPY.childrenLine}
        />
      </ul>
    </section>
  );
}
