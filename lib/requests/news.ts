/**
 * Requests between people in the two lists every person has (capability 3,
 * R3; lib/waiting/items.ts and lib/waiting/information.ts): "Waiting for
 * you", which the bell counts, and "For your information", which it never
 * does. Both sides of a conversation, staff and families alike.
 *
 * WAITING, by whose turn it is. There is no "read" state (decision 12), so a
 * conversation waits for whoever has to answer: for its recipient while the
 * last message is the asker's, and for its asker once the recipient has
 * replied. Something to do that the recipient took on ("I'll do it") waits
 * for them until it is done, by its day. A department's request (the
 * office's included) waits for everyone in the department today until one of
 * them is handling it, then for that person alone; the admin reads every
 * department's, but one nobody is handling waits only for the department's
 * own people (docs/departments.md), save a family's "was at school" sent to
 * the office, which waits for the admin too: only they can mark it (#953). One the department's head or the admin
 * handed to someone waits for that person until they write on it, even when
 * the department had the last word, "Handed to you" and dated by the
 * hand-over; one they opened themselves waits only on their turn. A closed
 * conversation waits for nobody. None of these is cleared by hand:
 * answering, Done or the clock's seven quiet days take them away.
 *
 * FOR YOUR INFORMATION, what happened to a conversation without the person:
 * for its asker, a decline with its reason, Rahat closing it after seven
 * quiet days or because the record answered it (the register was taken),
 * the recipient's Done, and every move to someone else (the asker is told
 * each time); for its recipient, the asker's Done and the asker taking it
 * back; for either side, Rahat closing it because the admin account was
 * handed on, with Rahat's line naming who looks after it now (migration
 * 20261223150000), never told as seven quiet days; a department's closing lines (the office's included) only for the
 * people in it today and whoever was handling it when it ended, not for the
 * admin reading every department's from outside (#950). A family's reason for an absence (R7, lib/requests/absence.ts) is
 * closed by the family as it is sent, so its recipient reads what they said,
 * "Sunita Mehta says: Aarav was unwell on 10 November", with "Add to the
 * register note" while that day's register can change ("Open" for the
 * office's clerks, who cannot write it, #953). Each stays 30 days
 * or until cleared, under a key that names the event.
 *
 * Pure: no Supabase, no React.
 */

import { addDays, isChangeable } from "@/lib/attendance/register";
import { istDayOf } from "@/lib/admissions/status-view";
import { INFO_DAYS, type InfoItem } from "@/lib/waiting/information";
import type { WaitingItem } from "@/lib/waiting/items";
import { ABSENCE_WORDS, isAbsenceNote, isAbsenceReason, receivesNote } from "./absence";
import { DECLINE_WORDS } from "./compose";
import type { RequestSummary } from "./read";

/** The words of the requests' items. */
export const REQUEST_NEWS_WORDS = {
  asked: (who: string, title: string) => `${who} asked: ${title}`,
  askedToDo: (who: string, title: string) => `${who} asked you to: ${title}`,
  saidYouWould: (title: string) => `You said you'd do it: ${title}`,
  replied: (who: string, title: string) => `${who} replied: ${title}`,
  /** A department's request, on its receiving side: "For Finance · Nobody handling yet", "For the office · You're handling it". */
  forOthers: (department: string) => `For ${department}`,
  forDepartment: (department: string, mine: boolean) => `For ${department} · ${mine ? "You're handling it" : "Nobody handling yet"}`,
  declined: (who: string, title: string) => `${who} declined: ${title}`,
  expired: (title: string) => `Nobody wrote for seven days: ${title}`,
  expiredDetail: "Rahat closed it",
  /** Closed by the admin account's hand-over; its detail is Rahat's line, which names who looks after the account now. */
  handedOn: (title: string) => `Admin account handed on: ${title}`,
  closedByRecord: (title: string) => `Rahat closed: ${title}`,
  closedByRecordDetail: "The register for that day was taken",
  doneBy: (who: string, title: string) => `${who} marked it done: ${title}`,
  withdrawn: (who: string, title: string) => `${who} took it back: ${title}`,
  moved: (who: string, title: string) => `Rahat passed it to ${who}: ${title}`,
  reply: "Reply",
  open: "Open",
} as const;

const words = REQUEST_NEWS_WORDS;

/**
 * A request's item, with what it is about, for a family's lists (which child) and the clearing (which school), and
 * when its last message came, for a reply Rahat prepared since (lib/requests/prepared.ts).
 */
export type RequestWaitingItem = WaitingItem & { requestId: string; schoolId: string; studentId: string | null; lastMessageAt: string };
export type RequestInfoItem = InfoItem & { requestId: string; schoolId: string; studentId: string | null };

export type RequestNewsOptions = {
  /** Today in India. */
  today: string;
  /** The person's staff id at the school, for a department's request someone is handling; null for a family. */
  staffId: string | null;
  /**
   * The person's sign-in, on the staff side: what they closed themselves is no news to them. Ms Rao reading her own
   * family's correction as Kabir's Class teacher presses Done on the asking side, the father's, yet it was her (#934).
   */
  userId?: string | null;
  /**
   * The departments the person is in today (lib/requests/read.ts,
   * readMyDepartments): a department's request nobody is handling waits only
   * for them. None for a family, who is never a department's side.
   */
  departments?: { has(departmentId: string): boolean };
  /** Whether the person's account at the school is the admin's, who can mark any attendance register (#953). */
  admin?: boolean;
  /** Where a conversation opens. */
  href: (requestId: string) => string;
};

/** The child a conversation is about, or the child whose family wrote or was written to. */
const childOf = (r: RequestSummary) => r.aboutStudentId ?? r.askerStudentId ?? r.recipient?.studentId ?? null;

/** Who wrote or was written to, by name: the recipient's name, or "The office". */
const recipientName = (r: RequestSummary) => r.recipient?.name ?? "The office";

/** The day a task is for: its needed-by day, else the day it is about. */
const dueOf = (r: RequestSummary) => r.neededBy ?? (r.kind === "task" ? r.aboutOn : null);

/** Whether the recipient moved: it reached them after the request was sent. */
const moved = (r: RequestSummary) => r.recipient !== null && Date.parse(r.recipient.reachedAt) > Date.parse(r.sentAt) + 1000;

/**
 * A family's absence note the person's own family sent them as the child's Class teacher: read with them as its
 * asker, yet theirs to act on in the attendance register, so it waits and is told as for any Class teacher (#934).
 * A family has no staff id, so on the parent side it is the family's own as always.
 */
const toOwnClassTeacher = (r: RequestSummary, opts: RequestNewsOptions) =>
  r.side === "asker" && opts.staffId !== null && isAbsenceNote(r) && receivesNote(r, opts.staffId);

function waitingItem(r: RequestSummary, opts: RequestNewsOptions): RequestWaitingItem | null {
  if (r.state !== "open") return null;
  const base = { requestId: r.id, schoolId: r.schoolId, studentId: childOf(r), lastMessageAt: r.lastMessageAt, key: `request:${r.id}`, urgent: false, href: opts.href(r.id) };
  const arrivedOn = istDayOf(r.lastMessageAt);
  if (r.side === "asker" && !toOwnClassTeacher(r, opts)) {
    if (r.lastMessageSide !== "recipient") return null;
    return { ...base, what: words.replied(recipientName(r), r.title), detail: null, dueOn: dueOf(r), arrivedOn, arrived: "Sent", action: words.open };
  }
  const shared = r.recipient?.kind === "office" || r.recipient?.kind === "department";
  const claimedBy = r.recipient?.claimedBy ?? null;
  // A family's "was at school" reaches the office only when the Class has no Class teacher, and its clerks cannot
  // mark the child present, so it waits for the admin too, who can, even once a clerk has opened it (#953).
  const forAdmin = opts.admin === true && r.recipient?.kind === "office" && isAbsenceNote(r) && !isAbsenceReason(r);
  if (shared && claimedBy !== null && claimedBy !== opts.staffId && !forAdmin) return null;
  // Nobody is handling it: it waits for the department's own people, not for the admin reading it from outside.
  if (shared && claimedBy === null && !forAdmin && !(r.recipient!.departmentId !== null && opts.departments?.has(r.recipient!.departmentId))) return null;
  const department = r.recipient?.kind === "office" ? "the office" : (r.recipient?.name ?? "the office");
  // A clerk's claim never reads as the admin's own.
  const othersClaim = claimedBy !== null && claimedBy !== opts.staffId;
  const detail = shared ? (othersClaim ? words.forOthers(department) : words.forDepartment(department, claimedBy !== null)) : null;
  // "You said you'd do it" only to whoever said it: on a department's item, the one handling it (#948).
  // Sent to them, or a department's they are handling: it passes to a colleague after their last day (#988 item 1).
  // A department's that nobody is handling waits for all its people, so their leaving changes nothing about it.
  const passesOn = opts.staffId !== null && (!shared || claimedBy === opts.staffId);
  if (r.kind === "task" && r.recipient?.accepted && (!shared || claimedBy === opts.staffId)) {
    return { ...base, what: words.saidYouWould(r.title), detail, dueOn: dueOf(r), arrivedOn, arrived: "Asked", action: words.open, passesOn };
  }
  // A department's message the head or the admin handed to this person waits for them until they write on it, even
  // when the department had the last word, so a hand-over reaches their Waiting for you and bell. The database keeps
  // handedAt only while that stands: it empties once they write, or whoever is handling it changes. One they opened
  // themselves carries none, so it waits only on their turn, as anyone's does.
  const handedAt = shared && claimedBy === opts.staffId ? r.recipient!.handedAt : null;
  if (r.lastMessageSide !== "asker" && handedAt === null) return null;
  const what = r.kind === "task" ? words.askedToDo(r.askerName, r.title) : words.asked(r.askerName, r.title);
  const action = r.kind === "task" || r.lastMessageSide !== "asker" ? words.open : words.reply;
  if (handedAt !== null) return { ...base, what, detail, dueOn: dueOf(r), arrivedOn: istDayOf(handedAt), arrived: "Handed to you", action, passesOn };
  return { ...base, what, detail, dueOn: dueOf(r), arrivedOn, arrived: "Asked", action, passesOn };
}

function infoItems(r: RequestSummary, opts: RequestNewsOptions): RequestInfoItem[] {
  const first = addDays(opts.today, -(INFO_DAYS - 1));
  const base = { requestId: r.id, schoolId: r.schoolId, studentId: childOf(r), href: opts.href(r.id), action: words.open };
  const items: RequestInfoItem[] = [];
  const recent = (at: string | null): at is string => at !== null && istDayOf(at) >= first;

  // The line about a move is the asker's; a note that moved to the person as their child's new Class teacher tells
  // it on their parent side, where they sent it, and reaches their staff side only as the Class teacher's (#934).
  if (r.side === "asker" && !toOwnClassTeacher(r, opts) && moved(r) && recent(r.recipient!.reachedAt)) {
    const to = r.recipient!;
    items.push({ ...base, key: `request:${r.id}:moved:${to.reachedAt}`, what: words.moved(to.name, r.title), detail: to.label, arrivedAt: to.reachedAt, fromRahat: true });
  }
  if (r.state === "open" || !recent(r.closedAt)) return items;
  // A department's closing line (the office's included) is for the people in it today and whoever was handling
  // it when it ended, as its open message waits only for them: never for the admin reading every department's
  // from outside (the owner, 21 November 2026, #950). Its asker's lines, below, are told as before. A family's
  // reason for an absence is not such a line: it reaches the office only when the Class has no Class teacher,
  // and it stays with everyone who reads it, so that the admin, who can write the register note, hears it.
  if (r.side === "recipient" && (r.recipient?.kind === "office" || r.recipient?.kind === "department") && !isAbsenceReason(r)) {
    const department = r.recipient!.departmentId;
    const inIt = department !== null && opts.departments?.has(department) === true;
    if (!inIt && (opts.staffId === null || r.recipient!.claimedBy !== opts.staffId)) return items;
  }
  const closedAt = r.closedAt;
  const key = `request:${r.id}:${r.state}`;
  // What the person closed themselves is never told back to them, whichever side the database recorded it on (#934).
  if (opts.userId != null && r.closedBy === opts.userId) return items;
  // A note the person's own family sent them by name as the child's Class teacher, a reason or a correction, is told
  // as any Class teacher is told it; its asker's lines reach them on their parent side, once (#934).
  // A hand-over closed it, on whichever side the person stands: it is news to both, and no seven quiet days passed.
  if (r.state === "expired" && r.handedOnLine !== null) {
    items.push({ ...base, key, what: words.handedOn(r.title), detail: r.handedOnLine, arrivedAt: closedAt, fromRahat: true });
  } else if (r.side === "asker" && !toOwnClassTeacher(r, opts)) {
    if (r.state === "declined") {
      const reason = r.declineReason ? DECLINE_WORDS[r.declineReason] : null;
      const detail = r.declineWords ? (reason && r.declineReason !== "other" ? `${reason}: ${r.declineWords}` : r.declineWords) : reason;
      items.push({ ...base, key, what: words.declined(recipientName(r), r.title), detail, arrivedAt: closedAt });
    } else if (r.state === "expired") {
      items.push({ ...base, key, what: words.expired(r.title), detail: words.expiredDetail, arrivedAt: closedAt, fromRahat: true });
    } else if (r.state === "done" && r.closedSide === "rahat") {
      items.push({ ...base, key, what: words.closedByRecord(r.title), detail: words.closedByRecordDetail, arrivedAt: closedAt, fromRahat: true });
    } else if (r.state === "done" && r.closedSide === "recipient") {
      items.push({ ...base, key, what: words.doneBy(recipientName(r), r.title), detail: null, arrivedAt: closedAt });
    }
  } else if (r.state === "withdrawn") {
    items.push({ ...base, key, what: words.withdrawn(r.askerName, r.title), detail: null, arrivedAt: closedAt });
  } else if (r.state === "done" && r.closedSide === "asker" && isAbsenceReason(r)) {
    // A family's reason for an absence tells and closes at once (R7): what
    // they said, with the register note to add while the day can change.
    // Sent to the office, only the admin can write the note: its clerks' button reads "Open" (#953).
    const toDepartment = r.recipient?.kind === "office" || r.recipient?.kind === "department";
    const action = isChangeable(r.aboutOn!, opts.today) && (!toDepartment || opts.admin === true) ? ABSENCE_WORDS.staff.addToNote : words.open;
    items.push({ ...base, key, what: ABSENCE_WORDS.staff.says(r.askerName, r.title), detail: null, arrivedAt: closedAt, action });
  } else if (r.state === "done" && r.closedSide === "asker") {
    items.push({ ...base, key, what: words.doneBy(r.askerName, r.title), detail: null, arrivedAt: closedAt });
  }
  return items;
}

/** The person's conversations as items in their two lists. */
export function requestNews(requests: readonly RequestSummary[], opts: RequestNewsOptions): { waiting: RequestWaitingItem[]; information: RequestInfoItem[] } {
  return {
    waiting: requests.flatMap((r) => waitingItem(r, opts) ?? []),
    information: requests.flatMap((r) => infoItems(r, opts)),
  };
}

/** Where a member of staff opens a conversation: the Messages page (R4). */
export const staffRequestHref = (slug: string) => (requestId: string) => `/${slug}/messages/${requestId}`;

/** Where a parent opens one: the family's Messages page (R5). */
export const parentRequestHref = (requestId: string) => `/parent/messages/${requestId}`;
