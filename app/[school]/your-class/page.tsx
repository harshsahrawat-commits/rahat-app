/**
 * "Your Class": a Class teacher's own place for everything about their
 * Section, in its own row of the side menu (the owner, 29 October 2026:
 * "being a class teacher is a big responsibility, and they have to focus on
 * their class to ensure every student is taken care of, performance is going
 * well, and children are disciplined").
 *
 * Today it holds today's attendance with the way into the register and,
 * under it, "Away today": the children a leave their family told the school
 * about keeps away, each with the reason (docs/children-leave.md), the
 * children, each opening their page, how far the remarks for the next
 * parent-teacher meeting have got, with the way into the Class's remarks and
 * Share (step 1's remarks flow), the homework each subject's teacher set for
 * the Section (the owner, 22 December 2026), and the Section's results: every subject's
 * published tests, child by child (the Class teacher sees them by the 3
 * October rule; #64), and the way into the Section's report cards (the
 * documents' core, pull request 11; ./report-cards). Notices waiting on the
 * Section's families come after the children (requests, R10;
 * docs/communication.md, decision 19: "the Class teacher sees which
 * families have not answered, because the Class teacher follows up with
 * each"): every notice of this session with a deadline that reached them,
 * whoever sent it, its words, and which families haven't done it, each
 * opening a new message about the child (lib/notices/waiting-families.ts).
 * When a parent-teacher meeting is coming for the Class, its day and, where
 * the school set times by roll number, which families come in each slot
 * (audit F-286; ./ptm.ts). Attendance across the session joins it as its
 * flow is built (step-1 marks plan, "Later builds"). In a Class that keeps a
 * progress card in place of tests (audit F-162), the way into the progress
 * card comes before the report cards (./progress-card).
 *
 * Only someone who is a Class teacher today has it; a person with two
 * Sections picks one (?section=). The school comes from the address (#34);
 * every read that fails reaches the "couldn't load" screen (#75).
 */

import { isAdminRole } from "@/lib/roles";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { countDay, isAttendanceStatus, todayInIndia, compareRoll } from "@/lib/attendance/register";
import { registersIKeep } from "@/lib/attendance/takers";
import { dayInWords } from "@/lib/school/dates";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import SectionResultsView from "../marks/SectionResultsView";
import { readSectionResults } from "../marks/results";
import HomeworkList from "@/components/homework/HomeworkList";
import { HOMEWORK_COPY } from "../homework/copy";
import { readSectionHomework, staffHomeworkFile } from "../homework/read";
import { REMARKS_COPY } from "../remarks/copy";
import { readSectionRemarkCounts, writesRemarks } from "../remarks/read";
import { YOUR_CLASS_COPY as COPY } from "./copy";
import FamilyNotices from "./FamilyNotices";
import { readClassFamilyNoticesWithSlips, readMyClassSections } from "./read";
import { readMyClassLeaves } from "@/lib/children-leave/read";
import { awayToday } from "@/lib/waiting/child-leave-item";
import { worseBand, type Band } from "@/lib/attendance-rules/count";
import { familyWarnedLine, letterHref, STAFF_RULE_WORDS } from "@/lib/attendance-rules/staff";
import type { SectionRule } from "@/lib/attendance-rules/section";
import { schoolCalendars } from "../calendar-reads";
import { readSectionRules } from "./attendance-rules-read";
import { schoolWords } from "../admin/school-words";
import { childrenOnMeeting, meetingPart, nextSectionMeeting, type MeetingPart } from "./ptm";
import { readMeetingPlaces } from "./ptm-read";
import { PROGRESS_CARD_COPY } from "./progress-card/copy";
import { readCardSetting } from "./progress-card/read";
import { progressCardWayIn } from "./progress-card/view";

export const metadata: Metadata = { title: COPY.tabTitle };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";

export default async function YourClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const { school } = await params;
  const { section: asked } = await searchParams;
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const sections = await readMyClassSections(actor);

  if (sections.length === 0) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.heading}</h1>
        <div className={`mt-4 ${PROSE}`}>
          <p className="text-text text-[18px] leading-[1.55]">{COPY.notClassTeacher}</p>
          {isAdminRole(actor.role) ? (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">
              {COPY.notClassTeacherAdmin.before}
              <Link href={`/${school}/admin/staff/class-teachers`} className="text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-muted">
                {COPY.notClassTeacherAdmin.link}
              </Link>
              {COPY.notClassTeacherAdmin.after}
            </p>
          ) : (
            <p className="mt-2 text-muted text-[18px] leading-[1.55]">{COPY.notClassTeacherHint}</p>
          )}
        </div>
      </section>
    );
  }

  const chosen = sections.length === 1 ? sections[0] : sections.find((s) => s.id === asked);
  if (!chosen) {
    return (
      <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
        <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.heading}</h1>
        <p className="mt-3 text-text text-[20px]">{COPY.which}</p>
        <ul className="mt-6 flex flex-wrap gap-3">
          {sections.map((s) => (
            <li key={s.id}>
              <Link
                href={`/${school}/your-class?section=${s.id}`}
                className="flex min-h-[64px] min-w-[8rem] items-center rounded-md border border-border bg-bg px-4 py-3 text-[18px] font-medium text-text hover:border-muted hover:underline underline-offset-4 decoration-muted"
              >
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const { supabase, schoolId } = actor;
  const today = todayInIndia();
  const [placesRes, marksRes, results, homework, familyNotices, leaves, ruleStandings, keeps, calendars, words, ahead, cardSetting] = await Promise.all([
    supabase
      .from("enrollments")
      .select("student_id, roll_no, students(full_name)")
      .eq("school_id", schoolId)
      .eq("section_id", chosen.id)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    supabase.from("attendance").select("student_id, status").eq("school_id", schoolId).eq("section_id", chosen.id).eq("day", today),
    readSectionResults(actor, chosen.id),
    readSectionHomework(actor, chosen.id, today),
    // With the waiting families whose form signed on paper the Class teacher may record (should-have a80).
    readClassFamilyNoticesWithSlips(actor, chosen.id),
    // The leaves that keep a child of the person's classes away today (docs/children-leave.md).
    readMyClassLeaves(supabase, { schoolId, userId: actor.userId, from: today, since: `${today}T00:00:00+05:30` }).then(readData),
    // Each child against the attendance rules of the Class (docs/attendance-rules.md).
    schoolCalendars(schoolId).then((calendars) => readSectionRules(actor, chosen.id, today, calendars)),
    // Whether the person takes this register: its Class teacher does (lib/attendance/takers.ts).
    registersIKeep(supabase),
    // The next parent-teacher meeting and the school's times by roll number (audit F-286; ./ptm.ts).
    schoolCalendars(schoolId),
    schoolWords(schoolId),
    // The Section's school year and its places from today on, so the meeting lists who is in it on its day (./ptm-read.ts).
    readMeetingPlaces(actor, chosen.id, today),
    // Whether the Class keeps a progress card in place of tests (audit F-162; progress_card_classes()).
    readCardSetting(actor, chosen.id, today),
  ]);
  const rules = ruleStandings?.rules ?? [];
  // A child's worst band under the Class's rules, for the children's list: only close and below are shown.
  const bandOf = new Map<string, Band>();
  for (const rule of rules) for (const c of rule.children) bandOf.set(c.studentId, worseBand(bandOf.get(c.studentId) ?? "early", c.standing.band));
  const children = (readData(placesRes) ?? [])
    .map((p) => ({ studentId: p.student_id, name: p.students?.full_name ?? "", rollNo: p.roll_no }))
    .sort(compareRoll);
  const statusOf = new Map((readData(marksRes) ?? []).map((m) => [m.student_id, m.status] as const));
  const remarks = writesRemarks(actor)
    ? await readSectionRemarkCounts(
        actor,
        children.map((c) => c.studentId),
      )
    : null;
  const counts = countDay(
    children.map((c) => {
      const s = statusOf.get(c.studentId);
      return s && isAttendanceStatus(s) ? s : null;
    }),
  );
  const register = `/${school}/sections/${chosen.id}/attendance`;
  // Always names the Section: the progress card page also lists last year's Sections, so one Section here can be one of two there.
  const cardWayIn = progressCardWayIn(school, chosen.id, cardSetting?.covered === true);
  const away = awayToday(leaves ?? [], children, today);
  const nextPtm = nextSectionMeeting(calendars, ahead.year, chosen.classLevelId, today);
  const meeting = meetingPart(nextPtm, words.settings.ptmTimes, nextPtm && ahead.year ? childrenOnMeeting(ahead.places, nextPtm, ahead.year).sort(compareRoll) : []);

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <h1 className="font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight">{COPY.title(chosen.label)}</h1>

      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
        <section aria-label={COPY.today}>
          <h2 className={H2}>{COPY.today}</h2>
          <p className="mt-3 text-text text-[18px] tabular-nums">{COPY.todayCounts(counts)}</p>
          {away.length > 0 ? (
            <p className="mt-2 text-text text-[18px] leading-[1.5]">
              {COPY.awayToday}{" "}
              {away.map((a, i) => (
                <span key={a.studentId}>
                  {i > 0 ? ", " : ""}
                  <Link href={`/${school}/students/${a.studentId}#leave`} className="underline decoration-muted/40 underline-offset-4 hover:decoration-muted">
                    {a.name}
                  </Link>{" "}
                  ({a.reason})
                </span>
              ))}
            </p>
          ) : null}
          {children.length > 0 ? (
            <Link
              href={register}
              className="mt-4 inline-flex items-center justify-center bg-primary text-on-primary font-medium rounded-md transition-colors duration-150 hover:bg-primary-hover min-h-[44px] px-5 py-2.5 text-[18px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              {keeps.has(chosen.id) && counts.notMarked > 0 ? COPY.takeAttendance : COPY.seeAttendance}
            </Link>
          ) : null}
        </section>

        <section aria-label={COPY.children}>
          <h2 className={H2}>{COPY.children}</h2>
          <p className="mt-1 text-muted text-[15px]">{COPY.childrenCount(children.length)}</p>
          <ol className="mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
            {children.map((c) => (
              <li key={c.studentId} className="flex min-h-[44px] items-center gap-3 text-[18px]">
                <span className="w-10 shrink-0 text-[15px] tabular-nums text-muted">{c.rollNo ?? COPY.dash}</span>
                <Link href={`/${school}/students/${c.studentId}`} className="text-text hover:underline underline-offset-4 decoration-muted">
                  {c.name}
                </Link>
                <RuleTag band={bandOf.get(c.studentId)} />
              </li>
            ))}
          </ol>
        </section>
      </div>

      {rules.length > 0 ? <AttendanceRules school={school} label={chosen.label} rules={rules} /> : null}

      <section aria-label={HOMEWORK_COPY.yourClass.heading} className="mt-12">
        <h2 className={H2}>{HOMEWORK_COPY.yourClass.heading}</h2>
        <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{HOMEWORK_COPY.yourClass.hint}</p>
        <HomeworkList items={homework} today={today} none={HOMEWORK_COPY.yourClass.none} fileAt={staffHomeworkFile} wide />
      </section>

      <FamilyNotices school={school} label={chosen.label} notices={familyNotices.notices} paper={familyNotices.paper} today={today} />

      {meeting ? <Meeting school={school} part={meeting} /> : null}

      {remarks ? (
        <section aria-label={REMARKS_COPY.yourClassPart.heading} className="mt-12">
          <h2 className={H2}>{REMARKS_COPY.yourClassPart.heading}</h2>
          <p className="mt-1 text-muted text-[15px]">{REMARKS_COPY.yourClassPart.hint}</p>
          <p className="mt-3 text-text text-[18px] tabular-nums">{REMARKS_COPY.yourClassPart.yours(remarks.mine, children.length)}</p>
          <p className="mt-1 text-text text-[18px] tabular-nums">{REMARKS_COPY.yourClassPart.others(remarks.others)}</p>
          <Link
            href={`/${school}/remarks/sections/${chosen.id}`}
            className="mt-4 inline-flex items-center justify-center bg-bg text-text border border-edge hover:border-muted font-medium rounded-md transition-colors duration-150 min-h-[44px] px-5 py-2.5 text-[18px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            {REMARKS_COPY.yourClassPart.open}
          </Link>
        </section>
      ) : null}

      {cardWayIn ? (
        <section aria-label={PROGRESS_CARD_COPY.panel} className="mt-12">
          <h2 className={H2}>{PROGRESS_CARD_COPY.panel}</h2>
          <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{PROGRESS_CARD_COPY.panelHint}</p>
          <a
            href={cardWayIn}
            className="mt-4 inline-flex items-center justify-center bg-bg text-text border border-edge hover:border-muted font-medium rounded-md transition-colors duration-150 min-h-[44px] px-5 py-2.5 text-[18px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          >
            {PROGRESS_CARD_COPY.open}
          </a>
        </section>
      ) : null}

      <section aria-label={COPY.reportCards} className="mt-12">
        <h2 className={H2}>{COPY.reportCards}</h2>
        <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{COPY.reportCardsHint}</p>
        <a
          href={`/${school}/your-class/report-cards${sections.length > 1 ? `?section=${chosen.id}` : ""}`}
          className="mt-4 inline-flex items-center justify-center bg-bg text-text border border-edge hover:border-muted font-medium rounded-md transition-colors duration-150 min-h-[44px] px-5 py-2.5 text-[18px] focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          {COPY.openReportCards}
        </a>
      </section>

      <section aria-label={COPY.results} className="mt-12">
        <h2 className={H2}>{COPY.results}</h2>
        <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{COPY.resultsHint}</p>
        {results ? <SectionResultsView school={school} results={results} /> : null}
      </section>
    </section>
  );
}

/**
 * "Parent-teacher meeting": the next one for the Class, and the Section's
 * children by the slot their families come in, those with no time apart
 * (audit F-286; ./ptm.ts).
 */
function Meeting({ school, part }: { school: string; part: MeetingPart }) {
  const names = (children: MeetingPart["noTime"]) =>
    children.map((c, i) => (
      <span key={c.studentId}>
        {i > 0 ? ", " : ""}
        <Link href={`/${school}/students/${c.studentId}`} className="text-text hover:underline underline-offset-4 decoration-muted">
          {c.name}
        </Link>
      </span>
    ));
  return (
    <section aria-labelledby="ptm" className="mt-12">
      <h2 id="ptm" className={H2}>
        {COPY.ptm}
      </h2>
      <p className="mt-1 text-text text-[18px]">{COPY.ptmWhen(part.when)}</p>
      <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{part.slots ? COPY.ptmHint : COPY.ptmNoTimes}</p>
      {part.slots && (part.slots.length > 0 || part.noTime.length > 0) ? (
        <ul className="mt-4 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {part.slots.map((s) => (
            <li key={s.words} className="rounded-md border border-border bg-surface px-5 py-4">
              <p className="text-[18px] font-semibold text-text tabular-nums">{s.words}</p>
              <p className="mt-1 text-[16px] leading-[1.6]">{names(s.children)}</p>
            </li>
          ))}
          {part.noTime.length > 0 ? (
            <li className="rounded-md border border-border bg-surface px-5 py-4">
              <p className="text-[18px] font-semibold text-text">{COPY.ptmNoTime}</p>
              <p className="mt-1 text-[15px] text-muted">{COPY.ptmNoTimeHint}</p>
              <p className="mt-1 text-[16px] leading-[1.6]">{names(part.noTime)}</p>
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  );
}

const RULES = STAFF_RULE_WORDS;

/** Close or below the line of the Class's attendance rule, beside a child's name. */
function RuleTag({ band }: { band: Band | undefined }) {
  if (band !== "close" && band !== "below") return null;
  return (
    <span className={`text-[14px] font-medium ${band === "below" ? "text-error" : "text-primary-hover"}`}>{RULES.band[band]}</span>
  );
}

/**
 * "Attendance rules": each rule of the Class this school year, how many of
 * the Section's children are below it, close to it or meet it, and the
 * children who need care, each with their figure, whether the family was
 * warned, and the letter to write (docs/attendance-rules.md; the owner's
 * answer 2a).
 */
function AttendanceRules({ school, label, rules }: { school: string; label: string; rules: readonly SectionRule[] }) {
  return (
    <section aria-labelledby="attendance-rules" className="mt-12">
      <h2 id="attendance-rules" className={H2}>
        {RULES.heading}
      </h2>
      <p className={`mt-1 text-muted text-[15px] ${PROSE}`}>{RULES.intro(label)}</p>
      <ul className="mt-4 flex max-w-[80rem] flex-col gap-4">
        {rules.map((rule) => {
          const care = rule.children.filter((c) => c.standing.band === "below" || c.standing.band === "close");
          return (
            <li key={rule.id} className="rounded-md border border-border bg-surface px-5 py-4 sm:px-6">
              <p className="text-[18px] font-semibold text-text">{RULES.rule(RULES.kinds[rule.setBy], rule.minPercent, dayInWords(rule.countedUntil) ?? rule.countedUntil)}</p>
              <p className="mt-1 text-[16px] text-text tabular-nums">
                {rule.children.length === 0
                  ? RULES.noChildren
                  : rule.counts.below + rule.counts.close + rule.counts.early === 0
                    ? RULES.everyoneMeets
                    : RULES.summary(rule.counts)}
              </p>
              {care.length > 0 ? (
                <ul className="mt-3 divide-y divide-border border-t border-border">
                  {care.map((c) => (
                    <li key={c.studentId} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-[18px] text-text">
                          <Link href={`/${school}/students/${c.studentId}`} className="font-medium hover:underline underline-offset-4 decoration-muted">
                            {c.name}
                          </Link>{" "}
                          <span className={c.standing.band === "below" ? "text-error" : "text-primary-hover"}>{RULES.band[c.standing.band]}</span>
                        </p>
                        <p className="text-[15px] text-muted tabular-nums">{RULES.child(c.standing, c.toldAhead)}</p>
                        {familyWarnedLine(c) ? <p className="text-[15px] text-muted">{familyWarnedLine(c)}</p> : null}
                      </div>
                      <Link
                        href={letterHref(school, c.studentId, rule.id)}
                        aria-label={RULES.writeLabel(c.name, rule.setBy)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-4 py-2 text-[16px] font-medium text-text hover:border-muted"
                      >
                        {RULES.write}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
