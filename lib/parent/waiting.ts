/**
 * A parent's "Waiting for you" and "For your information", for every child
 * they have confirmed, across every school: what GET /api/parent/waiting
 * answers, and the web app, Android and iOS read the same answer (the owner,
 * 29 October 2026; lib/waiting/child-attendance.ts says what is in them).
 *
 * Each item carries its child and its school: the bell lists every child's,
 * a child's page only theirs, a Clear goes to the item's school, and its
 * "New" tag starts where that school's visit does. What the parent cleared
 * is left out of both lists.
 *
 * Five sources so far: each child's register, the notices the school sent
 * the family (lib/notices/parent-items.ts), one item for a notice however
 * many of the children it reached, each child's results as they are shared
 * or corrected (lib/waiting/marks-items.ts), each parent-teacher meeting's
 * remarks once the Class teacher shares them (lib/waiting/remarks-items.ts),
 * the changes to the school calendar the admin told families about
 * (lib/waiting/calendar-items.ts), one item however many of the children it
 * touches, and the changes in each child's class: a move to another Section,
 * a new Class teacher (lib/waiting/child-changes.ts; the memory plan, Q2),
 * and each document the school issued for a child and showed the family, or
 * corrected (lib/waiting/document-items.ts; the documents' core, pull
 * request 10, part c), and the meetings and classes a member of staff
 * invited a child to: invited, changed, cancelled, a day cancelled
 * (lib/waiting/meeting-items.ts; the My calendar plan, pull request 4);
 * these for their information only, and what the school told the family
 * about a note on a child, a teacher's words or Rahat's plain fact
 * (lib/waiting/told-items.ts; memory's idea B), and a substitution in a
 * child's Section on its day, as a quiet line (lib/waiting/substitution-items.ts;
 * audit F-281), each child the office recorded collected early at
 * reception, or said was a wrong entry (lib/waiting/family-collection-items.ts;
 * docs/early-collection.md), a change to the bus, the stop or the time a child rides,
 * with the days and the reason (lib/waiting/bus-change-item.ts;
 * docs/transport.md, part 3), the school's answer to a certificate the
 * family asked for (lib/documents/family-certificates.ts; the office plan's A3), each visit of
 * a child to the medical room (lib/waiting/family-visit-items.ts), and each
 * new update in Rahat the Rahat team released for a school of the family's
 * children, for everyone or for the families, one item however many of the
 * children are there (lib/waiting/rahat-update-items.ts; F-285). Today's meetings and classes also sit
 * in "Waiting for you" until they end, unless every child invited can't come,
 * and come back with the lists for the bar ten minutes before (pull request
 * 5; lib/my-calendar/soon.ts). A teacher's questions add
 * theirs as their flow is built (docs/build-plan.md, step 1).
 *
 * Each child's line for today reads the school calendar too: on a day the
 * school is closed for the child's Class it says so (lib/calendar/parent.ts).
 *
 * A leave told on its first day without its reason waits as "Tell the school
 * why Aarav is away" until the reason is given (lib/waiting/leave-reason-items.ts;
 * docs/children-leave.md); nothing to clear, giving the reason takes it away.
 * While the school asks its families to choose clubs, "Choose Aarav's clubs"
 * waits the same way until the family answers, and the club the child got is
 * for their information (lib/waiting/club-items.ts).
 *
 * Each piece of homework waits for each child it was set for, from the day it
 * was set until the parent clears it or its due day has passed
 * (lib/waiting/homework-items.ts; the owner, 22 December 2026).
 *
 * An absence the family may still explain carries its day (`absence`), so
 * the page draws "Tell Ritu Sharma why" under it; once the family has told
 * the school about the day, today's absence leaves "Waiting for you"
 * (capability 3, R7; lib/requests/absence.ts).
 *
 * Pure: no Supabase, no React.
 */

import { parentNoticeInformation, parentNoticeWaiting, type FamilyNotice } from "@/lib/notices/parent-items";
import {
  absenceDayOf,
  absenceInformation,
  absenceWaiting,
  childToday,
  type ChildMark,
  type ChildToday,
} from "@/lib/waiting/child-attendance";
import { isChangeable } from "@/lib/attendance/register";
import { isAbsenceNote } from "@/lib/requests/absence";
import { parentCalendarItems, type FamilyCalendarNews } from "@/lib/waiting/calendar-items";
import { childChangeItems, type ChildChange } from "@/lib/waiting/child-changes";
import { certificateAnswerItems, type FamilyCertificateRequest } from "@/lib/documents/family-certificates";
import { clubChoiceWaiting, clubPlaceItems, type ClubPlaceRow } from "@/lib/waiting/club-items";
import type { FamilyClubRound } from "@/lib/parent/club-choices";
import { documentItems } from "@/lib/waiting/document-items";
import { feeClaimItems, type NotReceivedClaim } from "@/lib/waiting/fee-claim-items";
import { familyCollectionItems, type FamilyCollection } from "@/lib/waiting/family-collection-items";
import { familyBusItems } from "@/lib/waiting/bus-change-item";
import type { RideChange } from "@/lib/transport/ride-changes";
import { familyUpdateItems, type FamilySchoolUpdates } from "@/lib/waiting/rahat-update-items";
import { toldItems } from "@/lib/waiting/told-items";
import { homeworkWaiting } from "@/lib/waiting/homework-items";
import { familyVisitItems } from "@/lib/waiting/family-visit-items";
import type { FamilyVisit } from "@/lib/parent/medical-visits";
import { substitutionItems, type ChildSubstitution } from "@/lib/waiting/substitution-items";
import type { ToldToFamily } from "@/lib/memory/tellings";
import { infoInOrder, type InfoItem } from "@/lib/waiting/information";
import { familyMeetingInfoItems } from "@/lib/waiting/meeting-items";
import type { FamilyMeeting } from "@/lib/my-calendar/family";
import { familySlots, slotItem, type FamilySlot } from "@/lib/my-calendar/soon";
import { inOrder, type WaitingItem } from "@/lib/waiting/items";
import { leaveReasonWaiting } from "@/lib/waiting/leave-reason-items";
import type { ChildLeave } from "@/lib/children-leave/leave";
import { detailsCheckWaiting } from "@/lib/waiting/details-check-items";
import type { Confirmation, DetailCheck } from "@/lib/parent/confirmation";
import { resultItems } from "@/lib/waiting/marks-items";
import { remarkItems } from "@/lib/waiting/remarks-items";
import type { DayAnswer } from "@/lib/calendar/days";
import type { HomeworkRow } from "@/lib/parent/homework";
import type { RemarkMeeting } from "@/lib/parent/remarks";
import type { ResultRow } from "@/lib/parent/results";
import type { ChildDocumentRow } from "@/lib/parent/documents";
import { parentRequestHref, requestNews } from "@/lib/requests/news";
import type { RequestSummary } from "@/lib/requests/read";

export type FamilyChild = { id: string; fullName: string; schoolId: string };

/**
 * Which child and school an item is about. A notice that reached several of
 * the children names them all in `studentIds`, so each child's page shows it.
 */
export type Whose = { studentId: string; schoolId: string; studentIds?: string[] };

/**
 * An absence the parent may still tell the school about (R7,
 * lib/requests/absence.ts): today's, and each earlier one while its register
 * can change, until the family has sent a note about that day. The page
 * draws the reasons under the item (app/parent/AbsenceAnswer.tsx).
 */
export type AbsenceTag = { absence?: { day: string; childName: string } };

/** Whether an item belongs on this child's page. */
export const isAbout = (item: Whose, studentId: string) => (item.studentIds ?? [item.studentId]).includes(studentId);

export type FamilyLists = {
  /** Today in India, the day the lists were read for. */
  today: string;
  /** Each child's mark today, or that the school is closed, for the quiet line on their page; null on a Sunday. */
  children: { studentId: string; schoolId: string; today: ChildToday | null }[];
  /** In their order: Urgent, Due soon, then the rest. */
  waiting: (WaitingItem & Whose & AbsenceTag)[];
  /** Newest first. */
  information: (InfoItem & Whose & AbsenceTag)[];
  /** Today's meetings and classes still to end, for the bar ten minutes before (lib/my-calendar/soon.ts), counted from `readAt`. */
  meetingsToday: { readAt: string; slots: FamilySlot[] };
};

/** A cleared item's name: the school and its key, as cleared_items keeps it. */
export const clearedName = (schoolId: string, key: string) => `${schoolId} ${key}`;

/**
 * What the school calendar adds: whether the school is open today for each
 * child (lib/calendar/parent.ts, childDay; null when the child has no place
 * today), and the changes the admin told the family about.
 */
export type FamilyCalendarToday = {
  days: ReadonlyMap<string, DayAnswer | null>;
  news: readonly FamilyCalendarNews[];
};

const NO_CALENDAR: FamilyCalendarToday = { days: new Map(), news: [] };

/**
 * The two lists from each child's register, the family's notices, each
 * child's shared results and remarks, the calendar changes the family was
 * told about, the changes in each child's class, each child's documents, what
 * the school told the family about a note on each child and each child's
 * homework, leaving out what the parent cleared (named by `clearedName`).
 */
export function familyLists(
  children: readonly FamilyChild[],
  marks: ReadonlyMap<string, readonly ChildMark[]>,
  cleared: ReadonlySet<string>,
  today: string,
  notices: readonly FamilyNotice[] = [],
  results: ReadonlyMap<string, readonly ResultRow[]> = new Map(),
  remarks: ReadonlyMap<string, readonly RemarkMeeting[]> = new Map(),
  calendar: FamilyCalendarToday = NO_CALENDAR,
  changes: ReadonlyMap<string, readonly ChildChange[]> = new Map(),
  documents: ReadonlyMap<string, readonly ChildDocumentRow[]> = new Map(),
  meetings: readonly FamilyMeeting[] = [],
  requests: readonly RequestSummary[] = [],
  notes: ReadonlyMap<string, readonly ToldToFamily[]> = new Map(),
  leaves: ReadonlyMap<string, readonly ChildLeave[]> = new Map(),
  now: Date = new Date(),
  substitutions: ReadonlyMap<string, readonly ChildSubstitution[]> = new Map(),
  feeClaims: readonly NotReceivedClaim[] = [],
  details: ReadonlyMap<string, { confirmation: Confirmation | null; checks: readonly DetailCheck[] }> = new Map(),
  collections: readonly FamilyCollection[] = [],
  busChanges: readonly RideChange[] = [],
  certificates: ReadonlyMap<string, readonly FamilyCertificateRequest[]> = new Map(),
  homework: ReadonlyMap<string, readonly HomeworkRow[]> = new Map(),
  visits: ReadonlyMap<string, readonly FamilyVisit[]> = new Map(),
  clubRounds: ReadonlyMap<string, FamilyClubRound | null> = new Map(),
  clubPlaces: ReadonlyMap<string, readonly ClubPlaceRow[]> = new Map(),
  updates: readonly FamilySchoolUpdates[] = [],
): FamilyLists {
  const waiting: (WaitingItem & Whose & AbsenceTag)[] = [];
  const information: (InfoItem & Whose & AbsenceTag)[] = [];
  // The days the family has already told the school about, by child: today's
  // absence, once told, asks nothing more, and no day takes a second note.
  const told = new Set(requests.filter((r) => isAbsenceNote(r) && r.state !== "withdrawn").map((r) => `${r.aboutStudentId}:${r.aboutOn}`));
  for (const child of children) {
    const own = marks.get(child.id) ?? [];
    const whose = { studentId: child.id, schoolId: child.schoolId };
    for (const item of absenceWaiting(child, own, today)) {
      if (told.has(`${child.id}:${today}`)) continue;
      if (!cleared.has(clearedName(child.schoolId, item.key))) waiting.push({ ...item, ...whose, absence: { day: today, childName: child.fullName } });
    }
    for (const item of absenceInformation(child, own, today)) {
      const day = absenceDayOf(item.key);
      const open = day !== null && isChangeable(day, today) && !told.has(`${child.id}:${day}`);
      if (!cleared.has(clearedName(child.schoolId, item.key))) {
        information.push({ ...item, ...whose, ...(open ? { absence: { day, childName: child.fullName } } : {}) });
      }
    }
    // A leave's reason to give: nothing to clear, giving it takes the item away.
    for (const item of leaveReasonWaiting(child, leaves.get(child.id) ?? [])) waiting.push({ ...item, ...whose });
    // The child's details to confirm or check: nothing to clear, confirming takes the item away.
    const held = details.get(child.id);
    if (held) for (const item of detailsCheckWaiting(child, held.confirmation, held.checks, today)) waiting.push({ ...item, ...whose });
    for (const item of homeworkWaiting(child, homework.get(child.id) ?? [], today)) {
      if (!cleared.has(clearedName(child.schoolId, item.key))) waiting.push({ ...item, ...whose });
    }
    // The clubs to choose: nothing to clear, answering takes the item away.
    for (const item of clubChoiceWaiting(child, clubRounds.get(child.id) ?? null, today)) waiting.push({ ...item, ...whose });
    for (const item of [
      ...resultItems(child, results.get(child.id) ?? [], today),
      ...remarkItems(child, remarks.get(child.id) ?? [], today),
      ...childChangeItems(child, changes.get(child.id) ?? [], today),
      ...documentItems(child, documents.get(child.id) ?? [], today),
      ...toldItems(child, notes.get(child.id) ?? [], today),
      ...substitutionItems(child, substitutions.get(child.id) ?? [], today),
      ...feeClaimItems(child, feeClaims, today),
      ...familyCollectionItems(child, collections, today),
      ...familyBusItems(child, busChanges),
      ...certificateAnswerItems(child, certificates.get(child.id) ?? [], today),
      ...familyVisitItems(child, visits.get(child.id) ?? [], today),
      ...clubPlaceItems(child, clubPlaces.get(child.id) ?? [], today),
    ]) {
      if (!cleared.has(clearedName(child.schoolId, item.key))) information.push({ ...item, ...whose });
    }
  }
  for (const item of parentNoticeWaiting(notices, today)) {
    if (!cleared.has(clearedName(item.schoolId, item.key))) waiting.push(item);
  }
  for (const item of parentNoticeInformation(notices, today)) {
    if (!cleared.has(clearedName(item.schoolId, item.key))) information.push(item);
  }
  for (const item of parentCalendarItems(calendar.news, new Map(children.map((c) => [c.id, c.fullName])), today)) {
    if (!cleared.has(clearedName(item.schoolId, item.key))) information.push(item);
  }
  for (const item of familyMeetingInfoItems(meetings, today)) {
    if (!cleared.has(clearedName(item.schoolId, item.key))) information.push(item);
  }
  for (const item of familyUpdateItems(updates, today)) {
    if (!cleared.has(clearedName(item.schoolId, item.key))) information.push(item);
  }
  // The family's conversations: waiting while it is the family's turn
  // (nothing to clear: answering or Done takes it away), and the news of
  // what happened to them without the family, which is cleared like the rest.
  const conversations = requestNews(requests, { today, staffId: null, href: parentRequestHref });
  for (const item of conversations.waiting) {
    if (item.studentId) waiting.push({ ...item, studentId: item.studentId });
  }
  for (const item of conversations.information) {
    if (item.studentId && !cleared.has(clearedName(item.schoolId, item.key))) information.push({ ...item, studentId: item.studentId });
  }
  // Today's meetings sit in "Waiting for you" until they end; nothing to clear, they leave on their own.
  const slots = familySlots(meetings, today, now);
  for (const slot of slots) {
    waiting.push({ ...slotItem(slot, `/parent/calendar?on=${slot.day}`), studentId: slot.studentId, studentIds: slot.studentIds, schoolId: slot.schoolId });
  }
  return {
    today,
    children: children.map((c) => ({
      studentId: c.id,
      schoolId: c.schoolId,
      today: childToday(marks.get(c.id) ?? [], today, calendar.days.get(c.id) ?? null),
    })),
    waiting: inOrder(waiting, today),
    information: infoInOrder(information, new Set()),
    meetingsToday: { readAt: now.toISOString(), slots },
  };
}

/** Every key the lists could hold, by school, so the read of what was cleared asks for these alone. */
export function possibleKeys(
  children: readonly FamilyChild[],
  marks: ReadonlyMap<string, readonly ChildMark[]>,
  today: string,
  notices: readonly FamilyNotice[] = [],
  results: ReadonlyMap<string, readonly ResultRow[]> = new Map(),
  remarks: ReadonlyMap<string, readonly RemarkMeeting[]> = new Map(),
  calendarNews: readonly FamilyCalendarNews[] = [],
  changes: ReadonlyMap<string, readonly ChildChange[]> = new Map(),
  documents: ReadonlyMap<string, readonly ChildDocumentRow[]> = new Map(),
  meetings: readonly FamilyMeeting[] = [],
  requests: readonly RequestSummary[] = [],
  notes: ReadonlyMap<string, readonly ToldToFamily[]> = new Map(),
  substitutions: ReadonlyMap<string, readonly ChildSubstitution[]> = new Map(),
  feeClaims: readonly NotReceivedClaim[] = [],
  collections: readonly FamilyCollection[] = [],
  busChanges: readonly RideChange[] = [],
  certificates: ReadonlyMap<string, readonly FamilyCertificateRequest[]> = new Map(),
  homework: ReadonlyMap<string, readonly HomeworkRow[]> = new Map(),
  visits: ReadonlyMap<string, readonly FamilyVisit[]> = new Map(),
  clubPlaces: ReadonlyMap<string, readonly ClubPlaceRow[]> = new Map(),
  updates: readonly FamilySchoolUpdates[] = [],
): { schoolId: string; key: string }[] {
  const fromRegisters = children.flatMap((child) => {
    const own = marks.get(child.id) ?? [];
    return [
      ...absenceWaiting(child, own, today),
      ...absenceInformation(child, own, today),
      ...homeworkWaiting(child, homework.get(child.id) ?? [], today),
      ...resultItems(child, results.get(child.id) ?? [], today),
      ...remarkItems(child, remarks.get(child.id) ?? [], today),
      ...childChangeItems(child, changes.get(child.id) ?? [], today),
      ...documentItems(child, documents.get(child.id) ?? [], today),
      ...toldItems(child, notes.get(child.id) ?? [], today),
      ...substitutionItems(child, substitutions.get(child.id) ?? [], today),
      ...feeClaimItems(child, feeClaims, today),
      ...familyCollectionItems(child, collections, today),
      ...familyBusItems(child, busChanges),
      ...certificateAnswerItems(child, certificates.get(child.id) ?? [], today),
      ...familyVisitItems(child, visits.get(child.id) ?? [], today),
      ...clubPlaceItems(child, clubPlaces.get(child.id) ?? [], today),
    ].map((i) => ({
      schoolId: child.schoolId,
      key: i.key,
    }));
  });
  const fromNotices = [...parentNoticeWaiting(notices, today), ...parentNoticeInformation(notices, today)].map((i) => ({
    schoolId: i.schoolId,
    key: i.key,
  }));
  const fromCalendar = parentCalendarItems(calendarNews, new Map(), today).map((i) => ({ schoolId: i.schoolId, key: i.key }));
  const fromMeetings = familyMeetingInfoItems(meetings, today).map((i) => ({ schoolId: i.schoolId, key: i.key }));
  const fromRequests = requestNews(requests, { today, staffId: null, href: parentRequestHref }).information.map((i) => ({ schoolId: i.schoolId, key: i.key }));
  const fromUpdates = familyUpdateItems(updates, today).map((i) => ({ schoolId: i.schoolId, key: i.key }));
  return [...fromRegisters, ...fromNotices, ...fromCalendar, ...fromMeetings, ...fromRequests, ...fromUpdates];
}
