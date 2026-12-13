/**
 * What is waiting for the signed-in member of staff in this school, for the
 * home page's "Waiting for you" and the bell in the side menu, which read
 * this one list (lib/waiting/items.ts). Cached per request, so the layout,
 * its tab title and the page share one set of reads.
 *
 * The sources, each from its own records, read side by side:
 *   - today's register of each Section the person is Class teacher of, for
 *     someone who takes attendance, on a day the school is open for its
 *     Class (lib/waiting/register-item.ts);
 *   - the admissions work, for whoever holds "admit children" by their
 *     own place in the school (the admin, who may do it too, is not asked
 *     to: #1025): new applications, parents' questions and claims to check
 *     (lib/waiting/admissions-items.ts), and a parent's "This isn't my
 *     child" until the email is put right (lib/waiting/not-their-child.ts;
 *     requests, R9). Answers Rahat drafted to a window's questions (R12) are
 *     counted on its "Questions from parents", and their cards are no item of
 *     their own (lib/admissions/prepared-answers.ts);
 *   - the gaps in the school's set-up, for the admin: a safeguard, so nothing
 *     that leaves a Section or a subject uncovered is missed
 *     (lib/waiting/setup-items.ts, read in ./admin/setup-gaps.ts);
 *   - the notices sent to the person that need them, until they press Done
 *     or "I know" (lib/notices/staff-items.ts, read in ./notices/received.ts);
 *   - "Enter marks" for each test of the person's groups that has been held
 *     and is not yet published, due on its "Marks due by" day
 *     (lib/waiting/marks-items.ts, read in ./marks/waiting-reads.ts), or on
 *     its exam week's date, or a week after the test;
 *   - the person's own promises with a date, not yet done and still true,
 *     from their diary, until they press Done (lib/waiting/promise-items.ts;
 *     the memory plan, Q1);
 *   - the documents sent to be issued that the person may issue, and the
 *     documents they sent that came back with a note
 *     (lib/waiting/issue-request-items.ts, read in
 *     ./workspace/request-reads.ts; the documents' core, pull request 10);
 *   - a Section's report cards waiting for the person to issue, and the
 *     cards of the person's own Section that came back to them
 *     (lib/waiting/report-card-items.ts, read in
 *     ./report-cards/waiting-reads.ts; pull request 11);
 *   - the changes Rahat proposed to the person in a chat that still wait
 *     for Approve, tagged "From Rahat", until they are decided anywhere or
 *     expire (lib/waiting/rahat-card-items.ts, read in
 *     lib/agent/chat-read.ts; the Rahat bar, pull request 8b);
 *   - for the admin, the skills a member of staff proposed for the whole
 *     school, until the admin answers (lib/waiting/skill-items.ts; the
 *     Rahat bar, pull request 20);
 *   - the person's own reminders whose time has come, until they press Done
 *     or "In an hour" (lib/reminders/view.ts, read in ./reminders.ts; the
 *     owner, 6 November 2026), never before their time;
 *   - the person's meetings and classes today, theirs and those that invite
 *     them, until each ends, unless they said they can't come (the My
 *     calendar plan, pull request 5; read in ./meeting-slots.ts);
 *   - the cards Rahat worked out because the calendar closed a day the
 *     person arranged something for: a meeting or class they set up, and a
 *     test of a group they keep the marks of, until they answer, or what
 *     raised it no longer holds (lib/recheck/dated-items.ts, read in
 *     ./recheck-reads.ts; docs/recheck.md, "Everything else dated");
 *   - for whoever arranges cover, each day from today on with a period in
 *     their Sections still needing cover, until each is covered or over
 *     (./cover/waiting-item.ts, read in ./cover/read.ts; the timetable flow,
 *     pull request 4). One read of the absences answers for everyone else;
 *   - each period the person covers today, until it ends, opening My
 *     calendar on the day, or the register when the cover opens it to them
 *     (./cover/news.ts, read in ./cover/news-reads.ts; docs/timetable.md,
 *     "Telling people"). One read of the covers answers on a day nobody is;
 *   - for whoever approves leave, each application waiting for their
 *     decision, until anyone decides or she takes it back
 *     (./leave/waiting-item.ts, read in ./leave/read.ts; staff leave, pull
 *     request 3). One call (staff_i_approve_leave()) answers for everyone
 *     else;
 *   - the person's conversations with colleagues, families and the office
 *     whose turn is theirs: a question or something to do waiting for their
 *     answer, a reply waiting for them, something they said they'd do, and
 *     the office's not yet taken for its clerks (lib/requests/news.ts, read
 *     in ./requests-reads.ts; capability 3, R3). A reply Rahat prepared on
 *     one (R12) says so on the conversation's own item, and its card is no
 *     item of its own (lib/requests/prepared.ts).
 *   - for a Class teacher, each child of their Sections close to an
 *     attendance rule's line or below it whose family has not been warned
 *     at that band, opening the letter Rahat drafted, until the warning is
 *     kept or the child is no longer close (lib/attendance-rules/staff.ts,
 *     read in ./your-class/attendance-rules-read.ts; docs/attendance-rules.md);
 *   - for whoever receives the board's circulars, each CBSE circular that
 *     asks the school to act by a day still to come, due on that day, until
 *     the person marks it Done (lib/board-circulars/items.ts, read in
 *     ./circulars-read.ts; docs/board-circulars.md).
 *   - for the admin, each member of staff's notice of leaving waiting to be
 *     confirmed, until the admin saves a last day for them or they take it
 *     back (lib/leaving/notice.ts, read in ./leaving-notice-reads.ts;
 *     docs/leaving-plan.md, Part 1); and, for whoever records a child
 *     leaving by their own place (the office), each family's notice that a
 *     child is leaving, from the day it can be recorded until it is
 *     (lib/leaving/family-notice.ts), and each leaving child to mark "Left
 *     School with TC" in UDISE+, from the last day until marked
 *     (lib/leaving/transfer-package.ts, L8b); and, for the admin from the day
 *     after a member of staff's last day, one card for each leaver anything
 *     still points at, which climbs to the principal as late work does
 *     (lib/leaving/day-after-card.ts, L14).
 * The school's calendar (./calendar-reads.ts) decides which days are school
 * days: for the registers, the marks deadlines, and the bell's two days
 * before a deadline (lib/waiting/items.ts, inSchoolDays).
 *
 * Work equally urgent and due the same day goes in the order the person
 * usually opens it once their own month has switched the tie-break on
 * (habits, capability 4; lib/habits/guesses.ts, read in ./guesses.ts). A
 * failed read of the guesses leaves the plain order, which is still right,
 * rather than taking the list and the bell away.
 *
 * A failed read throws, as every page read does (readData): a list that
 * silently came back empty would tell a teacher nothing is waiting.
 */

import { cache } from "react";
import { readCount, readData } from "@/lib/supabase/read-guard";
import { ownCodes, staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { sectionLabel } from "@/lib/school/labels";
import { todayInIndia } from "@/lib/attendance/register";
import { openTodayWhy, registersOpenToday } from "@/lib/attendance/takers";
import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import { BUILT_IN_RESPONSIBILITIES } from "@/lib/school/responsibilities";
import { istDayOf } from "@/lib/admissions/status-view";
import type { StepCode, StepDate } from "@/lib/admissions/entry-scheme-rules";
import { schoolDayIn, type DatedCalendar } from "@/lib/calendar/days";
import { marksCalendar } from "@/lib/marks/sheet";
import { inSchoolDays, type WaitingItem } from "@/lib/waiting/items";
import { inHabitOrder, NO_GUESSES } from "@/lib/habits/guesses";
import { registerItem } from "@/lib/waiting/register-item";
import { setupItems } from "@/lib/waiting/setup-items";
import {
  claimsItem,
  newApplicationsItem,
  nextList,
  queryWindowEnd,
  questionsItem,
  type ListRound,
  type OpenQuestions,
  type QueryRound,
} from "@/lib/waiting/admissions-items";
import { notTheirChildItems, type RefusedLink } from "@/lib/waiting/not-their-child";
import { noticeWaitingItems } from "@/lib/notices/staff-items";
import { enterMarksItem } from "@/lib/waiting/marks-items";
import { promiseItem, type OpenPromise } from "@/lib/waiting/promise-items";
import { myRequestNews, toIssueItem } from "@/lib/waiting/issue-request-items";
import { cardsSentBackItem, cardsToIssueItem } from "@/lib/waiting/report-card-items";
import { signingItem } from "@/lib/waiting/signing-items";
import { rahatCardItem } from "@/lib/waiting/rahat-card-items";
import { withPreparedReplies } from "@/lib/requests/prepared";
import { withPreparedAnswers } from "@/lib/admissions/prepared-answers";
import { schoolSkillItem } from "@/lib/waiting/skill-items";
import { readWaitingCards } from "@/lib/agent/chat-read";
import { reminderItem } from "@/lib/reminders/view";
import { schoolWords } from "./admin/school-words";
import { schoolCalendars } from "./calendar-reads";
import { staffGuesses } from "./guesses";
import { readSetupGaps } from "./admin/setup-gaps";
import { readTestsToMark } from "./marks/waiting-reads";
import { staffNotices } from "./notices/received";
import { myIssueRequests, requestsToIssue } from "./workspace/request-reads";
import { signingsWaitingForMe } from "./workspace/signing-reads";
import { cardsSentBack, cardsToIssue } from "./report-cards/waiting-reads";
import { staffReminders } from "./reminders";
import { staffMeetingSlots } from "./meeting-slots";
import { staffLateWork, staffRequestNews } from "./requests-reads";
import { withLateWork } from "@/lib/requests/late";
import { slotItem } from "@/lib/my-calendar/soon";
import { readCoverNeeds, readLeftNeeds } from "./cover/read";
import { askedAboutCover, coverWaitingItems, leftWaitingItems } from "./cover/waiting-item";
import { readRecheckCards } from "./cover/recheck-read";
import { recheckWaitingItems } from "./cover/recheck-items";
import { readDatedRecheckCards, readKeptAmong } from "./recheck-reads";
import { examRecheckItem, meetingRecheckItem, testRecheckItem } from "@/lib/recheck/dated-items";
import { staffCoverNews } from "./cover/news-reads";
import { emergencyWaitingItems } from "./leave/emergencies";
import { readEmergenciesToDecide } from "./leave/emergency-read";
import { readLeaveToDecide, readPeopleIApprove, stillHere } from "./leave/read";
import { leaveWaitingItems } from "./leave/waiting-item";
import { attendanceRuleItems } from "@/lib/attendance-rules/staff";
import { readSectionRules } from "./your-class/attendance-rules-read";
import { readMyClassSections } from "./your-class/read";
import { circularItems } from "@/lib/board-circulars/items";
import { staffBoardCircularsForLists } from "./circulars-read";
import { leaverCardItem } from "@/lib/leaving/day-after-card";
import { noticeWaitingItem } from "@/lib/leaving/notice";
import { familyNoticeItem } from "@/lib/leaving/family-notice";
import { readLeaverCards, readOpenFamilyNotices, readOpenStaffNotices, readUdiseWaiting } from "./leaving-notice-reads";
import { udiseItem } from "@/lib/leaving/transfer-package";

export type StaffWaiting = {
  /** Today in India, the day the list was read for. */
  today: string;
  /** In their order: Urgent, Due soon, then the rest. */
  items: WaitingItem[];
  /** The tie-break's change, when habit moved something in the list today; null otherwise. */
  order: string | null;
};

/** The list for the person at the school in the address, or null when they are not its staff. */
export const staffWaiting = cache(async (slug: string): Promise<StaffWaiting | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  const today = todayInIndia();
  const calendars = await schoolCalendars(actor.schoolId);
  const own = ownCodes(actor);
  const [registers, admissions, setup, skills, notices, tests, promises, toIssue, mine, cardsWaiting, cardsBack, rahatCards, reminders, meetings, conversations, guesses, signings, cover, covering, leave, rechecks, datedRechecks, ruleWarnings, late, circulars, leavingNotices] = await Promise.all([
    // The admin may take any register and admit children but is not asked to (#1025, #1051): admitting by the person's own codes.
    isAdminRole(actor.role) ? [] : registerItems(actor, slug, today, calendars),
    own.then((codes) => (can({ codes }, "pupils.admit") ? admissionsItems(actor, slug, today) : NO_ADMISSIONS)),
    isAdminRole(actor.role) ? setupGapItems(actor, slug, today) : [],
    isAdminRole(actor.role) ? skillsToAnswer(actor, slug) : [],
    staffNotices(slug),
    readTestsToMark(actor, today),
    promiseItems(actor, slug),
    requestsToIssue(slug),
    myIssueRequests(slug),
    cardsToIssue(slug),
    cardsSentBack(slug),
    readWaitingCards(actor.supabase, { schoolId: actor.schoolId, side: "staff" }),
    staffReminders(slug),
    staffMeetingSlots(slug),
    staffRequestNews(slug),
    staffGuesses(slug).catch((error: unknown) => {
      console.error("[waiting] couldn't read the person's guesses; the plain order stands:", error);
      return NO_GUESSES;
    }),
    signingsWaitingForMe(slug),
    coverItems(actor, slug, today, calendars),
    staffCoverNews(slug),
    // Applications to decide, and emergencies to decide paid or without pay, of the people whose leave they approve.
    // Someone who has left since stays only for an emergency still to decide (#919).
    readPeopleIApprove(actor.supabase, actor.schoolId, today, { withLeavers: true }).then(async (everyone) => {
      const [waiting, emergencies] = await Promise.all([
        readLeaveToDecide(actor, today, { detail: false, people: stillHere(everyone, today) }),
        readEmergenciesToDecide(actor, today, everyone),
      ]);
      return [...leaveWaitingItems(slug, waiting), ...emergencyWaitingItems(slug, emergencies)];
    }),
    recheckItems(actor, slug, today),
    datedRecheckItems(actor, slug, today, calendars),
    attendanceRuleWarnings(actor, slug, today, calendars),
    staffLateWork(slug),
    circularsToActOn(actor, slug, today),
    Promise.all([
      isAdminRole(actor.role) ? readOpenStaffNotices(actor).then((open) => open.map((n) => noticeWaitingItem(slug, n))) : [],
      // The day after a last day, one card for each leaver anything still points at: the admin's, and the principal's once it climbs (L14).
      isAdminRole(actor.role) || actor.role === "principal" ? readLeaverCards(actor).then((cards) => cards.map((c) => leaverCardItem(slug, c))) : [],
      // By the person's own codes, as the admissions work is: the admin may record a leaving too but is not asked to (#1025).
      own.then((codes) => (can({ codes }, "pupils.admit") ? readOpenFamilyNotices(actor) : [])).then((open) => open.flatMap((n) => familyNoticeItem(slug, n, today) ?? [])),
      // The UDISE+ reminder from each leaving child's last day, by the same own codes (L8b).
      own.then((codes) => (can({ codes }, "pupils.admit") ? readUdiseWaiting(actor) : [])).then((list) => list.map((w) => udiseItem(w, slug))),
    ]).then((lists) => lists.flat()),
  ]);
  const fromNotices = noticeWaitingItems(slug, notices ?? []);
  const marks = tests.flatMap((t) => enterMarksItem(slug, t, today, marksCalendar(calendars, t.classLevelIds)) ?? []);
  const requests = [
    ...toIssue.map((r) => toIssueItem(slug, r)),
    ...myRequestNews(slug, mine, today).waiting,
    ...cardsWaiting.map((c) => cardsToIssueItem(slug, c)),
    ...cardsBack.map((c) => cardsSentBackItem(slug, c)),
    ...signings.map((s) => signingItem(slug, s)),
  ];
  // A reply Rahat prepared is one item with its conversation, and an answer it
  // drafted is counted on its window's questions, never one of their own (R12).
  const prepared = withPreparedReplies(conversations?.waiting ?? [], rahatCards);
  const answers = withPreparedAnswers(admissions.items, admissions.questions, prepared.cards);
  const fromRahat = answers.cards.map((c) => rahatCardItem(slug, c));
  const due = (reminders?.due ?? []).map((r) => reminderItem(slug, r, today));
  const meetingsToday = (meetings?.slots ?? []).map((m) => slotItem(m, `/${slug}/calendar?on=${m.day}`));
  // Late work that waits for them: a conversation already in the list carries its lateness; the rest are items of their own.
  const lateWork = withLateWork(slug, late ?? [], prepared.conversations);
  const fromConversations = [...lateWork.conversations, ...lateWork.items];
  const items = inSchoolDays(
    [...registers, ...answers.items, ...setup, ...skills, ...fromNotices, ...marks, ...promises, ...requests, ...fromRahat, ...due, ...meetingsToday, ...fromConversations, ...cover, ...(covering?.waiting ?? []), ...leave, ...rechecks, ...datedRechecks, ...ruleWarnings, ...circulars, ...leavingNotices],
    calendars,
  );
  return { today, ...inHabitOrder(items, today, slug, guesses) };
});

/**
 * The board's circulars that ask the school to act by a day still to come
 * (lib/board-circulars/items.ts; docs/board-circulars.md), less those the
 * person marked Done: each person's own rows of cleared_items. A failed read
 * leaves them out, adds nothing and rings nothing; the Board circulars page
 * says so in a line (#1133; the owner, 5 December 2026, audit F-263).
 */
export async function circularsToActOn(actor: StaffActor, slug: string, today: string): Promise<WaitingItem[]> {
  const read = await staffBoardCircularsForLists(slug);
  if (read.failed) return [];
  const items = circularItems(slug, read.circulars, today).waiting;
  if (items.length === 0) return [];
  const done = new Set<string>();
  for (let i = 0; i < items.length; i += 50) {
    const rows =
      readData(
        await actor.supabase
          .from("cleared_items")
          .select("item_key")
          .eq("school_id", actor.schoolId)
          .in("item_key", items.slice(i, i + 50).map((x) => x.key)),
      ) ?? [];
    for (const r of rows) done.add(r.item_key);
  }
  return items.filter((x) => !done.has(x.key));
}

/**
 * For a Class teacher, each child of their Sections close to an attendance
 * rule's line or below it whose family has not been warned at that band yet,
 * opening the letter Rahat drafted (docs/attendance-rules.md; the owner's
 * answer 2a). A Section whose Class has no rule costs one read.
 */
async function attendanceRuleWarnings(actor: StaffActor, slug: string, today: string, calendars: readonly DatedCalendar[]): Promise<WaitingItem[]> {
  const sections = await readMyClassSections(actor);
  const read = await Promise.all(sections.map((s) => readSectionRules(actor, s.id, today, calendars)));
  return read.flatMap((r) => (r ? attendanceRuleItems(slug, r.label, r.rules, today) : []));
}

/**
 * The person's own promises with a date, not yet done and still true. The
 * row rule on personal_memory answers only the person's own diary while they
 * are on the school's staff (migration 20261031120000), so the read names no
 * person; the partial index on open promises serves it.
 */
async function promiseItems(actor: StaffActor, slug: string): Promise<WaitingItem[]> {
  const rows =
    readData(
      await actor.supabase
        .from("personal_memory")
        .select("id, body, due_on, noted_at, source")
        .eq("school_id", actor.schoolId)
        .eq("side", "staff")
        .eq("kind", "commitment")
        .is("replaced_at", null)
        .is("done_at", null)
        .is("until_on", null)
        .not("due_on", "is", null),
    ) ?? [];
  return rows.map((r) => promiseItem(slug, r as OpenPromise));
}

/**
 * For the admin, the skills a member of staff proposed for the whole school
 * that wait for their answer, with who proposed each. Only the admin reads a
 * school's waiting skills (rahat_skills_read, migration 20261104120000).
 */
async function skillsToAnswer(actor: StaffActor, slug: string): Promise<WaitingItem[]> {
  const rows =
    readData(
      await actor.supabase
        .from("rahat_skills")
        .select("id, name, created_at, proposed_by")
        .eq("school_id", actor.schoolId)
        .eq("side", "staff")
        .eq("scope", "school")
        .eq("status", "waiting"),
    ) ?? [];
  if (rows.length === 0) return [];
  const people = [...new Set(rows.map((r) => r.proposed_by).filter((p): p is string => p !== null))];
  const names =
    people.length > 0 ? (readData(await actor.supabase.from("staff").select("user_id, full_name").eq("school_id", actor.schoolId).in("user_id", people)) ?? []) : [];
  const nameOf = new Map(names.flatMap((n) => (n.user_id && n.full_name ? [[n.user_id, n.full_name] as const] : [])));
  return rows.map((r) => schoolSkillItem(slug, { id: r.id, name: r.name, createdAt: r.created_at, proposedBy: r.proposed_by ? (nameOf.get(r.proposed_by) ?? null) : null }));
}

/**
 * Whether "Waiting for you" asks this person about substitutions at this
 * school (askedAboutCover()): anyone who arranges them, but the admin only
 * when they hold the Substitution in Charge here themselves.
 */
async function askedAboutCoverHere(actor: StaffActor, today: string): Promise<boolean> {
  const admin = isAdminRole(actor.role);
  if (!admin) return true;
  // The admin reads every responsibility of the school; theirs that holds today.
  const held =
    readData(
      await actor.supabase
        .from("responsibility_assignments")
        .select("id")
        .eq("school_id", actor.schoolId)
        .eq("staff_id", actor.staffId)
        .eq("code", "arrangement_in_charge")
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`)
        .limit(1),
    ) ?? [];
  return askedAboutCover(admin, held.length > 0);
}

/**
 * The days with periods in the person's Sections still needing cover, and
 * each teacher who leaves whose lessons there nobody has taken over (#1106);
 * none for anyone who arranges no cover. The admin arranges for every
 * Section but is asked only when they hold the Substitution in Charge
 * (askedAboutCover()).
 */
async function coverItems(actor: StaffActor, slug: string, today: string, calendars: readonly DatedCalendar[]): Promise<WaitingItem[]> {
  if (!(await askedAboutCoverHere(actor, today))) return [];
  const [needs, left] = await Promise.all([readCoverNeeds(actor, today, calendars), readLeftNeeds(actor, today, calendars)]);
  if (needs.length === 0 && left.length === 0) return [];
  const { terms } = await schoolWords(actor.schoolId);
  return [...coverWaitingItems(slug, needs, today, terms), ...leftWaitingItems(slug, left, today, terms)];
}

/**
 * The cards Rahat raised because the calendar changed under a cover the
 * person arranges (docs/recheck.md): Call off, or Put back once the closure
 * is taken back. None for anyone who arranges no cover, and that read is the
 * only one made.
 */
async function recheckItems(actor: StaffActor, slug: string, today: string): Promise<WaitingItem[]> {
  if (!(await askedAboutCoverHere(actor, today))) return [];
  const cards = await readRecheckCards(actor, today);
  if (cards.length === 0) return [];
  const { terms } = await schoolWords(actor.schoolId);
  return recheckWaitingItems(slug, cards, today, terms);
}

/**
 * The cards Rahat worked out because the calendar closed a day something
 * else the person arranged stands on (docs/recheck.md, "Everything else
 * dated"): a meeting or class they set up, a test of a group they keep
 * the marks of, and an exam week's "Marks due by" for whoever may set it.
 * Those they kept are left out.
 */
async function datedRecheckItems(actor: StaffActor, slug: string, today: string, calendars: readonly DatedCalendar[]): Promise<WaitingItem[]> {
  const cards = await readDatedRecheckCards(actor, today, calendars, new Date());
  const kept = await readKeptAmong(actor, [...cards.meetings, ...cards.tests, ...cards.exams].map((c) => c.key));
  const admin = isAdminRole(actor.role);
  return [
    ...cards.meetings.filter((c) => !kept.has(c.key)).map((c) => meetingRecheckItem(slug, c, today)),
    ...cards.tests.filter((c) => !kept.has(c.key)).map((c) => testRecheckItem(slug, c)),
    ...cards.exams.filter((c) => !kept.has(c.key)).map((c) => examRecheckItem(slug, c, admin)),
  ];
}

/** The gaps in the school's set-up, in the school's own words for Class and Section. */
async function setupGapItems(actor: StaffActor, slug: string, today: string): Promise<WaitingItem[]> {
  const [{ facts }, { terms }] = await Promise.all([readSetupGaps(actor.schoolId, today), schoolWords(actor.schoolId)]);
  return setupItems(slug, facts, today, terms);
}

/** Today's register of each Section the person is Class teacher of, on a school day for its Class, until it is complete. */
async function registerItems(actor: StaffActor, slug: string, today: string, calendars: readonly DatedCalendar[]): Promise<WaitingItem[]> {
  const { supabase, schoolId } = actor;
  // The Sections the person is Class teacher of today, and those named to
  // them for today or whose first lesson today is theirs while nobody else
  // has taken the register (registers_i_cover(), audit F-046, F-266). A
  // cover request taken on has its own conversation, which opens the register.
  const [dutyRows, open] = await Promise.all([
    supabase
      .from("responsibility_assignments")
      .select("section_id")
      .eq("school_id", schoolId)
      .eq("staff_id", actor.staffId)
      .in("code", [...BUILT_IN_RESPONSIBILITIES])
      .not("section_id", "is", null)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`),
    registersOpenToday(supabase),
  ]);
  const duties = new Set((readData(dutyRows) ?? []).map((d) => d.section_id).filter((id): id is string => id !== null));
  const whyOf = new Map<string, "named" | "first_lesson">();
  for (const r of open) {
    if (duties.has(r.sectionId) || r.why === "asked") continue;
    const why = openTodayWhy(open, r.sectionId, today);
    if (why === "named" || why === "first_lesson") whyOf.set(r.sectionId, why);
  }
  const sectionIds = [...duties, ...whyOf.keys()];
  if (sectionIds.length === 0) return [];

  const sections =
    readData(
      await supabase
        .from("sections")
        .select("id, name, class_level_id, class_levels(name, short_name), academic_sessions(starts_on, ends_on)")
        .eq("school_id", schoolId)
        .in("id", sectionIds),
    ) ?? [];
  const registers = await Promise.all(
    sections
      .filter((s) => s.class_levels)
      .map(async (s) => {
        const [children, marked] = await Promise.all([
          supabase
            .from("enrollments")
            .select("id", { count: "exact", head: true })
            .eq("school_id", schoolId)
            .eq("section_id", s.id)
            .lte("valid_from", today)
            .or(`valid_to.is.null,valid_to.gte.${today}`),
          supabase
            .from("attendance")
            .select("id", { count: "exact", head: true })
            .eq("school_id", schoolId)
            .eq("section_id", s.id)
            .eq("day", today),
        ]);
        return registerItem(
          slug,
          {
            sectionId: s.id,
            label: sectionLabel({ name: s.class_levels!.name, shortName: s.class_levels!.short_name }, s.name),
            children: readCount(children),
            marked: readCount(marked),
            session: s.academic_sessions
              ? { startsOn: s.academic_sessions.starts_on, endsOn: s.academic_sessions.ends_on }
              : null,
            openToday: schoolDayIn(calendars, today, s.class_level_id).open,
            why: whyOf.get(s.id),
          },
          today,
        );
      }),
  );
  return registers.filter((r): r is WaitingItem => r !== null);
}

/** Rows per read of the open questions: PostgREST stops an unpaged read silently at its cap. */
const PAGE_SIZE = 1000;

/** The admissions items, and each "Questions from parents" item's key with the questions it counts. */
type AdmissionsWork = { items: WaitingItem[]; questions: Map<string, string[]> };

const NO_ADMISSIONS: AdmissionsWork = { items: [], questions: new Map() };

/**
 * The admissions work for whoever holds "admit children". Everything is read
 * through the person's own client, which row-level security lets read the
 * admissions tables (docs/admissions.md, "Who may do what"). The counts are
 * the ones the pages they open show.
 */
async function admissionsItems(actor: StaffActor, slug: string, today: string): Promise<AdmissionsWork> {
  const { supabase, schoolId } = actor;
  // Each table read by itself, by the school: the entry-level tables are
  // linked to each other more than one way, so a nested read could be
  // ambiguous.
  const [fresh, schemeRows, stepRows, schemeClassRows, listRows, classRows, questionRows, refused] = await Promise.all([
    // The applications still to look at, and the oldest of them; an
    // entry-level application waits for its lists instead.
    supabase
      .from("admission_applications")
      .select("submitted_at", { count: "exact" })
      .eq("school_id", schoolId)
      .eq("status", "submitted")
      .is("entry_scheme_id", null)
      .order("submitted_at")
      .limit(1),
    // Every entry-level scheme, with its dates, its Classes and the lists already up.
    supabase.from("entry_schemes").select("id, session_id, status").eq("school_id", schoolId),
    supabase.from("entry_scheme_steps").select("scheme_id, step, starts_on, ends_on").eq("school_id", schoolId),
    supabase.from("entry_scheme_classes").select("scheme_id, class_level_id").eq("school_id", schoolId),
    supabase.from("entry_lists").select("scheme_id, class_level_id, round").eq("school_id", schoolId).eq("status", "published"),
    supabase.from("class_levels").select("id, name").eq("school_id", schoolId),
    openQuestions(actor),
    refusedLinks(actor),
  ]);

  const items: WaitingItem[] = [];
  const oldest = readData(fresh)?.[0]?.submitted_at;
  const applications = newApplicationsItem(slug, { count: readCount(fresh), oldestOn: oldest ? istDayOf(oldest) : null });
  if (applications) items.push(applications);
  // A parent's "This isn't my child" (requests, R9; #3).
  items.push(...notTheirChildItems(slug, refused));

  const steps = readData(stepRows) ?? [];
  const schemeClasses = readData(schemeClassRows) ?? [];
  const lists = readData(listRows) ?? [];
  const classNames = new Map((readData(classRows) ?? []).map((c) => [c.id, c.name]));
  const schemes = (readData(schemeRows) ?? []).map((s) => ({
    ...s,
    steps: steps
      .filter((d) => d.scheme_id === s.id)
      .map((d): StepDate => ({ step: d.step as StepCode, startsOn: d.starts_on, endsOn: d.ends_on })),
  }));

  // Questions, a card for each window they were asked in, with the questions it counts.
  const windows = new Map<string, OpenQuestions>();
  const asked = new Map<string, string[]>();
  for (const q of questionRows) {
    const schemeId = q.admission_applications?.entry_scheme_id ?? "";
    const round = q.round as QueryRound;
    const key = `${schemeId}:${round}`;
    const askedOn = istDayOf(q.asked_at);
    const known = windows.get(key);
    if (known) {
      known.count += 1;
      if (askedOn < known.oldestOn) known.oldestOn = askedOn;
    } else {
      const steps = schemes.find((s) => s.id === schemeId)?.steps ?? [];
      windows.set(key, { schemeId, round, count: 1, oldestOn: askedOn, dueOn: queryWindowEnd(steps, round) });
    }
    asked.set(key, [...(asked.get(key) ?? []), q.id]);
  }
  const questions = new Map<string, string[]>();
  for (const [key, w] of windows) {
    const item = questionsItem(slug, w);
    if (!item) continue;
    items.push(item);
    questions.set(item.key, asked.get(key) ?? []);
  }

  // Claims, a card for each entry Class of a published scheme with a list still to put up.
  const toCount = schemes
    .filter((s) => s.status === "published")
    .flatMap((s) =>
      schemeClasses
        .filter((c) => c.scheme_id === s.id)
        .flatMap((c) => {
          const published = lists
            .filter((l) => l.scheme_id === s.id && l.class_level_id === c.class_level_id)
            .map((l) => l.round as ListRound);
          const list = nextList(s.steps, published, today);
          return list ? [{ scheme: s, classLevelId: c.class_level_id, className: classNames.get(c.class_level_id) ?? "", list }] : [];
        }),
    );
  const claims = await Promise.all(
    toCount.map(async (c) => {
      const unchecked = await supabase
        .from("admission_application_claims")
        .select("id, admission_applications!inner(class_level_id)", { count: "exact", head: true })
        .eq("scheme_id", c.scheme.id)
        .eq("status", "unchecked")
        .eq("admission_applications.class_level_id", c.classLevelId);
      return claimsItem(
        slug,
        {
          schemeId: c.scheme.id,
          sessionId: c.scheme.session_id,
          classLevelId: c.classLevelId,
          className: c.className,
          count: readCount(unchecked),
          list: c.list,
        },
        today,
      );
    }),
  );
  items.push(...claims.filter((c): c is WaitingItem => c !== null));
  return { items, questions };
}

/**
 * Every parent's "This isn't my child" at the school: the links a sign-in
 * said no to, with the child and the parent the school recorded (requests,
 * R9). Whether the no still counts, the sign-in that gave it being the
 * guardian's own now, is lib/waiting/not-their-child.ts's to decide. A no
 * stamps every link of that parent at the school, so a few rows at most.
 */
async function refusedLinks({ supabase, schoolId }: StaffActor): Promise<RefusedLink[]> {
  const rows =
    readData(
      await supabase
        .from("student_guardians")
        .select(
          "student_id, guardian_id, denied_at, denied_by, guardians!student_guardians_guardian_id_school_id_fkey(full_name, user_id), students!student_guardians_student_id_school_id_fkey(full_name, archived_at)",
        )
        .eq("school_id", schoolId)
        .not("denied_at", "is", null)
        .order("denied_at")
        .limit(PAGE_SIZE),
    ) ?? [];
  return rows.flatMap((r) =>
    r.denied_at && r.guardians && r.students
      ? [
          {
            studentId: r.student_id,
            childName: r.students.full_name,
            childLeft: r.students.archived_at !== null,
            guardianId: r.guardian_id,
            guardianName: r.guardians.full_name,
            signInId: r.guardians.user_id,
            deniedBy: r.denied_by,
            deniedOn: istDayOf(r.denied_at),
          },
        ]
      : [],
  );
}

/**
 * Every question from parents still to answer at the school, with the scheme
 * it was asked under. Each page starts at the time of the last question read,
 * not at an offset, so a question answered between two reads can't move
 * another out of the next page; one on the boundary comes back twice and is
 * kept once.
 */
async function openQuestions({ supabase, schoolId }: StaffActor) {
  const read = (from: string | null) => {
    const open = supabase
      .from("admission_questions")
      .select("id, round, asked_at, admission_applications(entry_scheme_id)")
      .eq("school_id", schoolId)
      .is("answered_at", null);
    return (from ? open.gte("asked_at", from) : open).order("asked_at").order("id").limit(PAGE_SIZE);
  };
  const rows: NonNullable<Awaited<ReturnType<typeof read>>["data"]> = [];
  const seen = new Set<string>();
  for (let from: string | null = null; ; ) {
    const page: typeof rows = readData(await read(from)) ?? [];
    const fresh = page.filter((q) => !seen.has(q.id));
    for (const q of fresh) {
      seen.add(q.id);
      rows.push(q);
    }
    if (page.length < PAGE_SIZE) return rows;
    // A full page asked at one moment would be read again for ever.
    if (fresh.length === 0) throw new Error("Couldn't read the open questions: a whole page was asked at one moment.");
    from = page[page.length - 1]!.asked_at;
  }
}
