/**
 * "For your information" for the signed-in member of staff in this school,
 * for the home page's second section and the bell's list, which read this
 * one list (lib/waiting/information.ts). Cached per request, so the layout and
 * the page share one set of reads.
 *
 * Reading it also records the visit: note_visit() marks that the person is in
 * Rahat at this school now, at most once a minute, and answers where their
 * "New" tags start (migration 20261027120000). The layout reads it on every
 * page, so any page counts as being in Rahat.
 *
 * The sources, each from its own records: the children new to the person's
 * classes (lib/school/new-in-my-classes.ts), Rahat's note the day before a
 * child starts in a Section they are Class teacher of, tagged "From Rahat"
 * (lib/waiting/coming-child-item.ts, read in lib/school/coming-to-my-class.ts;
 * capability 3, R12), a child moving out of a Section they are Class teacher
 * of to another Section of the Class, from the moment the move is recorded
 * (lib/waiting/moved-out-item.ts, read in lib/school/moved-out-of-my-class.ts;
 * docs/build-plan.md, 4.1), the notices sent to them for
 * their information, and the replies to the notices they sent that asked for
 * one (lib/notices/staff-items.ts, read in ./notices/received.ts), and the
 * tests published for the Sections the person is Class teacher of
 * (lib/waiting/marks-items.ts, read in ./marks/waiting-reads.ts), and the
 * changes to the school calendar the admin told staff and families about
 * (lib/waiting/calendar-items.ts; every member of staff sees each one), and
 * the notes colleagues added "For the record" about the children in the
 * person's classes (lib/waiting/note-item.ts, read in
 * lib/memory/new-notes.ts; the memory plan, Q3), and the documents the
 * person sent to be issued that were issued (lib/waiting/issue-request-items.ts,
 * read in ./workspace/request-reads.ts), and the answers of the person's
 * scheduled tasks that Rahat ran for them, tagged "From Rahat"
 * (lib/waiting/rahat-task-items.ts, read in lib/agent/scheduled-read.ts; the
 * Rahat bar, step 16b), and a colleague's meeting or class that invites
 * the person: the invitation, a change to it, and its cancelling, whole or
 * for one day (lib/waiting/meeting-items.ts, read in
 * ./calendar/meeting-reads.ts; the My calendar plan, pull request 3), and
 * what happened to the person's conversations without them: a decline and
 * its reason, Rahat closing one or passing it to someone else, the other
 * side's Done, and a request taken back (lib/requests/news.ts, read in
 * ./requests-reads.ts; capability 3, R3), and the person's notes that Rahat
 * told a child's family about on its own, tagged "From Rahat"
 * (lib/waiting/rahat-told-item.ts, read in lib/memory/tellings.ts; memory's
 * idea B), and a month of the person's own pay once it is paid, "October
 * salary paid on 1 November", never the amount (lib/waiting/pay-item.ts, read
 * in lib/pay/reads.ts by the person's own staff row; docs/pay.md), and, for
 * whoever looks after salaries, the admin's correction of a short-notice
 * absence made after its month was ticked paid (lib/waiting/pay-correction-item.ts,
 * read in lib/pay/reads.ts; audit F-058),
 * the covers that concern the person before their day: one they cover, or
 * its calling off; one of their own lessons, or its calling off; and one in
 * a Section they are Class teacher of (./cover/news.ts, read in
 * ./cover/news-reads.ts; docs/timetable.md, "Telling people"), and leave
 * news: the answer to the person's own application, and for whoever approves
 * leave, each sick day's leave, a leave cancelled and a return early
 * (./leave/info-items.ts, read in ./leave/read.ts by the person's own staff
 * row and the people whose leave they approve today; docs/leave.md), and
 * what Apply on the plan for a long leave handed over: a colleague's class or
 * Class teacher post given to the person for her leave, and, for her, who
 * takes what (./leave/plan-news.ts, read in ./leave/plan-read.ts by the
 * person's own staff row), and, for a Class teacher, the leave a child of
 * her class will be away on: a parent telling the school, the office or the
 * admin recording it for a parent who phoned, the reason when it comes
 * later, a leave taken back and a child back sooner
 * (lib/waiting/child-leave-item.ts, read in lib/children-leave/read.ts for
 * the children she is Class teacher of today; docs/children-leave.md), and,
 * for a Class teacher, each child of her class the office recorded collected
 * early at reception, and a wrong entry of one
 * (lib/waiting/early-collection-item.ts, read in lib/early-collection/read.ts;
 * docs/early-collection.md), and,
 * for a teacher, each child on leave on the day of one of their tests, with
 * the reason and the teller's words (lib/waiting/test-leave-item.ts, read in
 * lib/children-leave/read.ts), for the admin and the principal of the
 * whole school, each Board rule's shortage list from the day after its day,
 * "Shortage list for Class 10: the children under the Board's 75% on 1
 * January" (lib/attendance-rules/shortage.ts, read in
 * ./classes/shortage-news.ts; docs/attendance-rules.md), and, for a notice's
 * sender, Rahat's note that the calendar now closes its deadline, tagged
 * "From Rahat" (lib/recheck/dated-items.ts, read in ./recheck-reads.ts;
 * docs/recheck.md, "Everything else dated"). And, for whoever receives the
 * board's circulars, each CBSE circular that asks nothing by a date, or whose
 * date has passed (lib/board-circulars/items.ts, read in ./circulars-read.ts;
 * docs/board-circulars.md). And, for the principal, each member of staff's
 * notice of leaving once the admin has confirmed it by saving the last day
 * (lib/leaving/notice.ts, read in ./leaving-notice-reads.ts;
 * docs/leaving-plan.md, Part 1). And a change a child's family made that
 * Harsh wants the person to hear of: a health change for the child's Class
 * teacher and the medical room, a change of name or date of birth for the
 * office (lib/waiting/family-change-item.ts, read through
 * family_changes_to_tell_me(); the families-own-details plan, Q1 a). And, for the admin and the principal, each
 * change someone else made to the school's UPI and bank details, what it was
 * and what it became (lib/fees/ways-changes.ts, read in
 * lib/fees/ways-changes-read.ts; docs/fees.md, part 5). And, for
 * whoever keeps transport, the principal and a child's Class teacher, each
 * change to the bus, the stop or the time a child rides, one item for a day
 * however many children it touched (lib/waiting/bus-change-item.ts, read in
 * lib/transport/ride-news.ts; docs/transport.md, part 3). And each new
 * update in Rahat the Rahat team released for the school's staff, opening the
 * school's updates page (lib/waiting/rahat-update-items.ts, read through
 * my_rahat_updates(), and my_rahat_update_thanks() for a thank-you; F-285,
 * b68). And, for a Class
 * teacher, each visit of a child of hers to the medical room, again when it
 * ends or was a wrong entry (lib/waiting/medical-visit-item.ts, read through
 * medical_visits_to_tell_me(); Harsh, 22 December 2026). Remarks add theirs
 * in a later pull request.
 * The items the person cleared are left out.
 *
 * A failed read throws, as every page read does (readData): a list that
 * silently came back empty would tell a teacher nothing is new.
 */

import { cache } from "react";
import { readData } from "@/lib/supabase/read-guard";
import { staffForPage } from "@/lib/school/staff-actor";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { registersITakeToday } from "@/lib/attendance/takers";
import { readComingToMyClass } from "@/lib/school/coming-to-my-class";
import { readNewInMyClasses } from "@/lib/school/new-in-my-classes";
import { readMovedOutOfMyClass } from "@/lib/school/moved-out-of-my-class";
import { movedOutItem } from "@/lib/waiting/moved-out-item";
import { readNewNotesInMyClasses } from "@/lib/memory/new-notes";
import { staffCalendarItems } from "@/lib/waiting/calendar-items";
import { staffUpdateItems } from "@/lib/waiting/rahat-update-items";
import { INFO_DAYS, infoInOrder, type InfoItem } from "@/lib/waiting/information";
import { comingChildItems } from "@/lib/waiting/coming-child-item";
import { newChildItem } from "@/lib/waiting/new-child-item";
import { noteItem } from "@/lib/waiting/note-item";
import { noticeInfoItems, replyInfoItems } from "@/lib/notices/staff-items";
import { publishedItem } from "@/lib/waiting/marks-items";
import { myRequestNews } from "@/lib/waiting/issue-request-items";
import { rahatTaskItem } from "@/lib/waiting/rahat-task-items";
import { readTaskResults } from "@/lib/agent/scheduled-read";
import { meetingInfoItems } from "@/lib/waiting/meeting-items";
import { rahatToldItem } from "@/lib/waiting/rahat-told-item";
import { readRahatToldMine } from "@/lib/memory/tellings";
import { payPaidItems } from "@/lib/waiting/pay-item";
import { payCorrectionItems } from "@/lib/waiting/pay-correction-item";
import { readLeaveCorrectionsAfterPay, readMyPaidNews } from "@/lib/pay/reads";
import { myEmergencyNews } from "./leave/emergencies";
import { approverLeaveNews, myLeaveNews } from "./leave/info-items";
import { readLeaveNews } from "./leave/read";
import { planNews } from "./leave/plan-news";
import { readPlanNews, readShortenedIArrange } from "./leave/plan-read";
import { shortenedNews } from "./leave/shortened-news";
import { schoolCalendars } from "./calendar-reads";
import { readStaffMeetings } from "./calendar/meeting-reads";
import { staffRequestNews } from "./requests-reads";
import { readPublishedForMyClass } from "./marks/waiting-reads";
import { readAskedReplies, staffNotices } from "./notices/received";
import { myIssueRequests } from "./workspace/request-reads";
import { staffCoverNews } from "./cover/news-reads";
import { type AbsentMark, readAbsentOn, readMyClassLeaves, readMyTestsChildrenOnLeave } from "@/lib/children-leave/read";
import { awayOn } from "@/lib/children-leave/leave";
import { childLeaveItems } from "@/lib/waiting/child-leave-item";
import { earlyCollectionItems } from "@/lib/waiting/early-collection-item";
import { readCollectionsToTellMe } from "@/lib/early-collection/read";
import { testLeaveItems } from "@/lib/waiting/test-leave-item";
import { shortageInfoItems } from "@/lib/attendance-rules/shortage";
import { readShortageNews } from "./classes/shortage-news";
import { noticeNoteItem, reachNoteItem } from "@/lib/recheck/dated-items";
import { readNoticeNotes, readReachNotes } from "./recheck-reads";
import { circularItems } from "@/lib/board-circulars/items";
import { staffBoardCircularsForLists } from "./circulars-read";
import { noticeConfirmedInfoItem } from "@/lib/leaving/notice";
import { readSettledStaffNotices } from "./leaving-notice-reads";
import { isThePrincipal } from "./cover/month-read";
import { familyChangeItems } from "@/lib/waiting/family-change-item";
import { waysChangeItem } from "@/lib/fees/ways-changes";
import { readWaysChanges } from "@/lib/fees/ways-changes-read";
import { isAdminRole } from "@/lib/roles";
import { staffBusItems } from "@/lib/waiting/bus-change-item";
import { busNews } from "@/lib/transport/ride-news";
import { medicalVisitItems } from "@/lib/waiting/medical-visit-item";

export type StaffInformation = {
  /** Where the "New" tags start: the end of the person's previous visit, or null before one has ended. */
  newSince: string | null;
  /** Not cleared, the newest first. */
  items: InfoItem[];
};

/** Keys per read of what was cleared, so a long list never makes an address too long to send. */
const KEYS_PER_READ = 50;

/** The list for the person at the school in the address, or null when they are not its staff. */
export const staffInformation = cache(async (slug: string): Promise<StaffInformation | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  const { supabase, schoolId } = actor;
  const today = todayInIndia();

  const since = `${addDays(today, -(INFO_DAYS - 1))}T00:00:00+05:30`;
  const [visit, children, coming, movedOut, notes, notices, asked, published, told, mine, ranForYou, meetings, conversations, rahatTold, paid, payCorrections, covers, leave, handedOver, shortened, classLeaves, testLeaves, shortage, deadlinesClosed, circulars, leavers, familyChanges, collectedEarly, waysChanged, buses, updates, thanks, medicalVisits] = await Promise.all([
    supabase.rpc("note_visit", { p_school_id: schoolId }),
    readNewInMyClasses(supabase, { schoolId, staffId: actor.staffId, today }),
    schoolCalendars(schoolId).then((calendars) => readComingToMyClass(supabase, { schoolId, staffId: actor.staffId, today, calendars })),
    readMovedOutOfMyClass(supabase, { schoolId, staffId: actor.staffId, today }),
    readNewNotesInMyClasses(supabase, { schoolId, staffId: actor.staffId, today }),
    staffNotices(slug),
    readAskedReplies(actor),
    readPublishedForMyClass(actor, today),
    // The calendar changes of the last 30 days; a day older than that has
    // left the list anyway (staffCalendarItems keeps to India's days).
    supabase
      .from("calendar_announcements")
      .select("id, what, created_at")
      .eq("school_id", schoolId)
      .gte("created_at", `${addDays(today, -(INFO_DAYS + 1))}T00:00:00+05:30`)
      .order("created_at", { ascending: false }),
    myIssueRequests(slug),
    readTaskResults(supabase, schoolId),
    readStaffMeetings(actor),
    staffRequestNews(slug),
    readRahatToldMine(supabase, schoolId, actor.staffId, since),
    readMyPaidNews(actor, since),
    // Answers only whoever looks after salaries: the admin's corrections after a month was paid (D-2, audit F-058).
    readLeaveCorrectionsAfterPay(actor, since),
    staffCoverNews(slug),
    readLeaveNews(actor, since, today),
    readPlanNews(actor, since),
    readShortenedIArrange(actor, since, today),
    // A leave over before the 30 days began is left out unless something happened to it since.
    readMyClassLeaves(supabase, { schoolId, userId: actor.userId, from: today, since }).then(readData),
    // Every test of the person's groups from today on that a child's leave falls on; each leaves once its test is past.
    readMyTestsChildrenOnLeave(supabase, { schoolId, from: today }).then(readData),
    // The Board rules of this school year, for the admin and the principal of the whole school; shortageInfoItems keeps the 30 days.
    readShortageNews(actor),
    readNoticeNotes(actor, today, new Date()),
    // A failed read leaves the circulars out, and the Board circulars page says so in a line, so this page still opens (#1133, F-263).
    staffBoardCircularsForLists(slug),
    // The principal is told once the admin confirms a notice (the leaving plan's reading 2).
    isThePrincipal(actor).then((is) => (is ? readSettledStaffNotices(actor, since) : [])),
    // The database decides who hears of a family's change (20261222130000); a person on the staff of two schools reads each school's here.
    supabase.rpc("family_changes_to_tell_me", { p_since: since }).then(readData),
    // The children of her class the office recorded collected early at reception, as their Class teacher (docs/early-collection.md).
    readCollectionsToTellMe(supabase, schoolId, since).then(readData),
    // The admin and the principal are told of each change someone else made to the school's UPI and bank details (Harsh, 22 December 2026); the database shows the changes to nobody else.
    (isAdminRole(actor.role) ? Promise.resolve(true) : isThePrincipal(actor)).then((told) =>
      told ? readWaysChanges(actor, { since, notBy: actor.userId, limit: 50 }) : [],
    ),
    busNews(actor, since),
    // The new updates in Rahat for the staff of this school (F-285; migration 20261224130000); staffUpdateItems keeps the 30 days.
    supabase.rpc("my_rahat_updates", { p_school: schoolId, p_side: "staff" }).then(readData),
    // Those that answer this person's own feedback say so on their item (b68; migration 20261224140000).
    supabase.rpc("my_rahat_update_thanks", { p_school: schoolId, p_side: "staff" }).then(readData),
    // And who hears of a child's visit to the medical room: his Class teacher today, while she reads his health (20261223200000).
    supabase.rpc("medical_visits_to_tell_me", { p_since: since }).then(readData),
  ]);
  const thanked = new Set((thanks ?? []).map((t) => t.id));
  const newSince = readData(visit) ?? null;
  // A teaching group closed under a meeting the person organises (C4): only their own meetings' groups are read.
  const groupsClosed = await readReachNotes(actor, meetings, today);
  // The children of her class on leave today whom the register has marked absent: their telling offers the change.
  const awayToday = (classLeaves ?? []).filter((l) => awayOn(l, today)).map((l) => l.studentId);
  const absentRead = readData(await readAbsentOn(supabase, { schoolId, day: today, studentIds: awayToday })) ?? new Map<string, AbsentMark>();
  // Only in a register she takes: the register opens for nobody else, and the item's button must lead to the press.
  const takes = absentRead.size > 0 ? await registersITakeToday(supabase, today) : new Set<string>();
  const takenAbsent = [...absentRead].filter(([, mark]) => takes.has(mark.sectionId));
  const absentToday = new Map(takenAbsent.map(([studentId, mark]) => [studentId, mark.sectionId] as const));
  const markedAtToday = new Map(takenAbsent.map(([studentId, mark]) => [studentId, mark.markedAt] as const));
  const items = [
    ...children.map((c) => newChildItem(slug, c)),
    ...comingChildItems(slug, coming, today),
    ...movedOut.map((m) => movedOutItem(slug, m, today)),
    ...notes.map((n) => noteItem(slug, n)),
    ...noticeInfoItems(slug, notices ?? [], today),
    ...replyInfoItems(slug, asked, today),
    ...published.map((p) => publishedItem(slug, p)),
    ...staffCalendarItems(
      slug,
      (readData(told) ?? []).map((a) => ({ id: a.id, what: a.what, createdAt: a.created_at })),
      today,
    ),
    ...staffUpdateItems(
      slug,
      (updates ?? []).map((u) => ({ id: u.id, title: u.title, words: u.words, release: u.release, releasedAt: u.released_at, thanked: thanked.has(u.id) })),
      today,
    ),
    ...myRequestNews(slug, mine, today).information,
    ...ranForYou.map((r) => rahatTaskItem(slug, r)),
    ...meetingInfoItems(slug, meetings, today),
    ...(conversations?.information ?? []),
    ...rahatTold.map((t) => rahatToldItem(slug, t)),
    ...payPaidItems(slug, paid, today),
    ...payCorrectionItems(slug, payCorrections),
    ...(covers?.information ?? []),
    ...myLeaveNews(slug, leave.mine, since),
    ...myEmergencyNews(slug, leave.emergencies, since),
    ...approverLeaveNews(slug, leave.theirs, since),
    ...planNews(slug, handedOver, actor.staffId, since),
    ...shortenedNews(slug, shortened, leave.theirs),
    ...childLeaveItems(slug, classLeaves ?? [], since, { today, absent: absentToday, markedAt: markedAtToday }),
    ...earlyCollectionItems(slug, collectedEarly ?? [], since),
    ...testLeaveItems(slug, testLeaves ?? []),
    ...shortageInfoItems(slug, shortage, today),
    ...leavers.map((n) => noticeConfirmedInfoItem(slug, n)),
    ...familyChangeItems(slug, schoolId, familyChanges ?? []),
    ...waysChanged.flatMap((c) => waysChangeItem(slug, c) ?? []),
    ...staffBusItems(slug, buses.changes, buses.names),
    ...medicalVisitItems(slug, schoolId, medicalVisits ?? [], today),
    // A note stays 30 days from the closure, as every item does, while the deadline is still to come.
    ...deadlinesClosed.filter((n) => Date.parse(n.closure.since) >= Date.parse(since)).map((n) => noticeNoteItem(slug, n)),
    // A note stays 30 days from the group's closing, while the meeting still has a day to come after it.
    ...groupsClosed.filter((n) => Date.parse(n.arrivedAt) >= Date.parse(since)).map((n) => reachNoteItem(slug, n, today)),
    ...circularItems(slug, circulars.circulars, today).information,
  ];

  // What the person cleared, among these items only: cleared_items keeps
  // every clear for ever, and row-level security shows each person their own.
  const keys = items.map((i) => i.key);
  const cleared = new Set<string>();
  for (let i = 0; i < keys.length; i += KEYS_PER_READ) {
    const rows =
      readData(
        await supabase
          .from("cleared_items")
          .select("item_key")
          .eq("school_id", schoolId)
          .in("item_key", keys.slice(i, i + KEYS_PER_READ)),
      ) ?? [];
    for (const r of rows) cleared.add(r.item_key);
  }
  return { newSince, items: infoInOrder(items, cleared) };
});
