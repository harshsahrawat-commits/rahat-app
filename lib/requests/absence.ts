/**
 * Absence notes (capability 3, R7; docs/communication.md, the owner's
 * answer 17 of 9 November 2026, and section 3, "Absence notes", with the "he
 * was present" correction): what a parent tells the Class teacher about a day their child
 * was marked absent, and what the Class teacher may do with it. The words
 * and the rules, kept pure so a test reads them without a database.
 *
 * WHY. Under "Aarav Mehta was marked absent today" the parent sees "Tell
 * Ritu Sharma why" with Unwell, Family matter, Travelling and Other. One tap
 * sends it to the child's Class teacher (the office when the Class has none)
 * and closes it at once: it tells, it asks nothing. The Class teacher finds
 * "Sunita Mehta says: Aarav was unwell on 10 November" under "For your
 * information", and on the conversation "Add to note"
 * while the register can still change; after that it is shown and proposes
 * nothing. No card per absent child, and no tap from the teacher to ask.
 *
 * WAS AT SCHOOL. "Was present" asks the Class teacher to check the
 * register: a question, needed by the last day the register can change, with
 * "Mark Aarav present on 3 November" on the conversation while it can.
 *
 * HOW ONE IS KNOWN, with no database change: an absence note is a family's
 * request about one day (`about_on`), which only the absence route writes
 * (app/api/parent/requests/absence); the parent's New message never sets the
 * day. A correction carries a needed-by day; a reason does not.
 *
 * Pure: no Supabase, no React.
 */

import { addDays, CHANGEABLE_DAYS, isChangeable } from "@/lib/attendance/register";
import { FIELD_LIMITS } from "@/lib/text-input";
import { INFO_DAYS } from "@/lib/waiting/information";
import { dayNoYearInWords } from "@/lib/school/dates";
import type { RequestPerson, RequestSummary } from "./read";

/** The reasons a parent taps, and "Other" with their own words. */
export const ABSENCE_REASONS = ["unwell", "family", "travelling", "other"] as const;
export type AbsenceReason = (typeof ABSENCE_REASONS)[number];

/** What the absence route takes: a reason, or "present" for the correction. */
export type AbsenceAnswer = AbsenceReason | "present";

export function isAbsenceAnswer(value: unknown): value is AbsenceAnswer {
  return value === "present" || (typeof value === "string" && (ABSENCE_REASONS as readonly string[]).includes(value));
}

/** The longest "Why absent" or "Note" a parent writes: what a register note holds. */
export const ABSENCE_WORDS_MAX = 500;

/** The first word of a child's name, as the screens call a child. */
export const firstNameOf = (fullName: string) => fullName.trim().split(/\s+/)[0] || fullName;

export const ABSENCE_WORDS = {
  parent: {
    tell: "Tell why",
    /** Said aloud only: it starts with the visible words and names the child and who gets the note. */
    tellAria: (to: string, child: string) => `Tell why ${child} was absent, to ${to}`,
    reasons: { unwell: "Unwell", family: "Family matter", travelling: "Travelling", other: "Other" } satisfies Record<AbsenceReason, string>,
    otherLabel: "Why absent",
    otherHint: (to: string) => `${to} sees it in their Messages. Up to ${ABSENCE_WORDS_MAX} characters.`,
    atSchool: "Was present",
    atSchoolAria: (child: string) => `${child} was present`,
    atSchoolAsk: (to: string, child: string, day: string) => `Ask ${to} to check the register? You're saying ${child} was at school on ${day}.`,
    atSchoolWords: "Note",
    optional: "Optional",
    send: "Send",
    sending: "Sending…",
    goBack: "Go back",
    sent: (to: string) => `Sent to ${to}.`,
    seeIt: "Open message",
    toldClosing: (to: string) => `You told ${to}. Nothing more is needed.`,
    theSchool: "the school",
  },
  title: {
    unwell: (child: string, day: string) => `${child} was unwell on ${day}`,
    family: (child: string, day: string) => `${child} was away on ${day} for a family matter`,
    travelling: (child: string, day: string) => `${child} was travelling on ${day}`,
    other: (child: string, day: string) => `${child} was absent on ${day}`,
    present: (child: string, day: string) => `${child} was present on ${day}`,
  } satisfies Record<AbsenceAnswer, (child: string, day: string) => string>,
  body: {
    unwell: "Unwell.",
    family: "A family matter.",
    travelling: "Travelling.",
    present: (child: string, day: string) => `${child} was at school on ${day}, but the register shows absent. Could you check it?`,
  },
  refusals: {
    notAbsent: (child: string) => `Rahat's register doesn't show ${child} absent on that day.`,
    tooLate: "That day's register can't be changed any more, so there's nothing to correct.",
    tooOld: "That absence is too long ago to tell the school about here. Write to them in Messages.",
    already: (title: string) => `Your family already sent this: ${title}.`,
    nobody: (child: string) => `There's nobody at ${child}'s school on Rahat to tell yet.`,
    otherWords: `Say why, in up to ${ABSENCE_WORDS_MAX} characters.`,
    tooLong: `Keep it to ${ABSENCE_WORDS_MAX} characters.`,
  },
  staff: {
    says: (who: string, title: string) => `${who} says: ${title}`,
    addToNote: "Add note",
    addButton: "Add note",
    /** The day the button works on, said above it, now that the button says only "Add to note". */
    addsTo: (day: string) => `Adds to ${day}'s register note.`,
    noteWillRead: (note: string) => `The note will read: ${note}`,
    added: "Added to the register note.",
    inNote: (day: string) => `It's in ${day}'s register note.`,
    noRoom: (day: string) => `There's no room for this in the register note for ${day}: a note keeps up to ${FIELD_LIMITS.notes} characters. You can shorten the note on the register.`,
    markPresent: "Mark present",
    /** Said above "Mark present", which no longer names the child or the day. */
    willMark: (child: string, day: string) => `Marks ${child} present on ${day}.`,
    marked: (child: string, who: string) => `Marked ${child} present. Write to ${who} below to say so.`,
    /** Said to a member of staff who marked present on their own family's correction: nobody else to tell, it is theirs to close. */
    markedOwn: (child: string) => `Marked ${child} present. Press Done below to close it.`,
    isPresent: (child: string, day: string) => `${child} is marked present on ${day}.`,
    locked: (day: string) => `The register for ${day} can't be changed any more, so there's nothing to change.`,
    notMarked: (child: string, day: string) => `${child} has no mark on ${day}'s register.`,
    working: "One moment…",
    theChild: "the child",
  },
} as const;

/** "today", "yesterday" or "3 November": how a day reads beside today. */
export function dayName(day: string, today: string): string {
  if (day === today) return "today";
  if (day === addDays(today, -1)) return "yesterday";
  return dayNoYearInWords(day) ?? day;
}

/** The note's title, as the other side's list shows it: "Aarav was unwell on 10 November". */
export function absenceTitle(answer: AbsenceAnswer, childFullName: string, day: string): string {
  return ABSENCE_WORDS.title[answer](firstNameOf(childFullName), dayNoYearInWords(day) ?? day);
}

/**
 * The message's words: the reason in a word or two, the parent's own words
 * for "Other", and for the correction the ask with the parent's words after
 * it when they wrote any. Null when "Other" has no words.
 */
export function absenceBody(answer: AbsenceAnswer, childFullName: string, day: string, words: string): string | null {
  const said = words.trim().replace(/[ \t]+/g, " ");
  if (answer === "other") return said || null;
  if (answer === "present") {
    const ask = ABSENCE_WORDS.body.present(firstNameOf(childFullName), dayNoYearInWords(day) ?? day);
    return said ? `${ask}\n\n${said}` : ask;
  }
  return ABSENCE_WORDS.body[answer];
}

/** Whether a day may still take a note: a reason within "For your information"'s 30 days, a correction while the register can change. */
export function canTell(answer: AbsenceAnswer, day: string, today: string): "ok" | "too_late" | "too_old" {
  if (answer === "present") return isChangeable(day, today) ? "ok" : "too_late";
  return day <= today && day >= addDays(today, -(INFO_DAYS - 1)) ? "ok" : "too_old";
}

/** The last day the register for `day` can still change: the correction's needed-by day. */
export function lastChangeableDay(day: string): string {
  return addDays(day, CHANGEABLE_DAYS - 1);
}

/**
 * Whom an absence note goes to, from the child's address book
 * (request_people()): the child's Class teacher (not a co-Class teacher,
 * while there is one), else the office, else nobody.
 */
export function absenceRecipient<T extends Pick<RequestPerson, "kind" | "via" | "label">>(people: readonly T[]): T | null {
  const classTeachers = people.filter((p) => p.kind === "staff" && p.via === "class_teacher");
  return classTeachers.find((p) => !p.label?.startsWith("Co-")) ?? classTeachers[0] ?? people.find((p) => p.kind === "office") ?? null;
}

/** Whether a request is a family's note about one day of their child's register. */
export function isAbsenceNote<T extends { askerKind: string; aboutOn: string | null }>(r: T): r is T & { aboutOn: string } {
  return r.askerKind === "family" && r.aboutOn !== null;
}

/** A reason (it tells), as against a correction (it asks, by a needed-by day). */
export function isAbsenceReason(r: Pick<RequestSummary, "askerKind" | "aboutOn" | "neededBy">): boolean {
  return isAbsenceNote(r) && r.neededBy === null;
}

/** How the family's own conversation ends for a reason they sent: they told, nothing waits. Null for anything else. */
export function toldLine(r: Pick<RequestSummary, "askerKind" | "aboutOn" | "neededBy" | "side" | "state" | "closedSide" | "recipient">): string | null {
  if (!isAbsenceReason(r) || r.side !== "asker" || r.state !== "done" || r.closedSide !== "asker") return null;
  return ABSENCE_WORDS.parent.toldClosing(r.recipient?.name ?? "the office");
}

/** Whether the family already sent this kind of note about the child's day, among the requests they can read. */
export function alreadyTold<T extends { askerKind: string; aboutOn: string | null; neededBy: string | null; aboutStudentId: string | null; state: string }>(
  requests: readonly T[],
  childId: string,
  day: string,
  answer: AbsenceAnswer,
): T | null {
  return (
    requests.find(
      (r) =>
        isAbsenceNote(r) &&
        r.aboutOn === day &&
        r.aboutStudentId === childId &&
        r.state !== "withdrawn" &&
        (r.neededBy !== null) === (answer === "present"),
    ) ?? null
  );
}

/** What the parent's reason does to the register note. */
export type NoteWith = { kind: "note"; note: string } | { kind: "said" } | { kind: "no_room" } | { kind: "empty" };

/**
 * The register note with the parent's reason added: "Unwell (Sunita
 * Mehta)" after whatever the note already says, within the note's 500
 * characters (FIELD_LIMITS.notes, the register's own limit). "said" when
 * the note already says it; "no_room" when the reason and the name don't
 * fit beside it, so the teacher is told that rather than that it's there.
 */
export function noteWith(existing: string | null, reason: string, askerName: string, max: number = FIELD_LIMITS.notes): NoteWith {
  const said = reason.trim().replace(/\s+/g, " ").replace(/\.$/, "");
  if (!said) return { kind: "empty" };
  const line = `${said} (${askerName})`;
  const before = (existing ?? "").trim();
  if (before.toLowerCase().includes(said.toLowerCase())) return { kind: "said" };
  const note = before ? `${before.replace(/[.;,\s]+$/, "")}. ${line}` : line;
  return note.length <= max ? { kind: "note", note } : { kind: "no_room" };
}

/** What the conversation offers the Class teacher about the day's register, from the mark as it stands. */
export type RegisterOffer =
  | { kind: "add_note"; note: string }
  | { kind: "in_note" }
  | { kind: "no_room" }
  | { kind: "mark_present" }
  | { kind: "is_present" }
  | { kind: "locked" }
  | { kind: "not_marked" }
  | { kind: "none" };

/**
 * Whether a member of staff receives a family's absence note: they read it on
 * its receiving side, or it reached them by name although their own family
 * wrote it from the parent side, which makes them its asker. That is a Class
 * teacher whose own child is in the Class, written to by the child's other
 * parent or reached as the Class's new Class teacher: it waits for them as for
 * any Class teacher (#934; the coordinator's choice of 22 December 2026).
 */
export function receivesNote(r: Pick<RequestSummary, "side" | "recipient">, staffId?: string): boolean {
  return r.side === "recipient" || (staffId !== undefined && r.recipient?.kind === "staff" && r.recipient.staffId === staffId);
}

/**
 * What "Mark present" says once pressed: to tell whoever sent the correction,
 * or, to a member of staff reading their own family's correction as its asker,
 * what is left to do. Ms Rao, the only Class teacher of 3-A, who sent "Kabir
 * was at school on 8 November" to the office as his mother, is never told to
 * write to herself (#934).
 */
export function markedLine(child: string, r: Pick<RequestSummary, "side" | "askerName">): string {
  return r.side === "asker" ? ABSENCE_WORDS.staff.markedOwn(child) : ABSENCE_WORDS.staff.marked(child, r.askerName);
}

/**
 * The register offer on an absence note while the day can still change: a
 * reason's "Add to note" (or that it's there already), a correction's "Mark
 * present" while it is open (or that the mark is present already). After the
 * register locks it says so and proposes nothing.
 *
 * Who may have it is whoever takes the child's attendance register that day,
 * which the database says (may_take_register(), asked by the conversation's
 * page, and again by the register's own action, app/actions/attendance.ts), not
 * whom the note was sent to. So on the staff side (a staff id given) it stands
 * for its receiving side and for a member of staff whose own family wrote it,
 * wherever Rahat sent it: Ms Rao, the only Class teacher of 3-A, keeps "Add
 * note" on the reason she sent about Kabir although Rahat never offers a
 * parent themselves and sent it to the office (#934; the coordinator's choice
 * of 22 December 2026, 13:32 UTC). On the family side it never stands.
 */
export function registerOffer(
  r: Pick<RequestSummary, "askerKind" | "aboutOn" | "neededBy" | "side" | "state" | "askerName">,
  mark: { status: string; notes: string | null } | null,
  reason: string | null,
  today: string,
  staffId?: string,
): RegisterOffer {
  if (!isAbsenceNote(r) || (r.side !== "recipient" && staffId === undefined)) return { kind: "none" };
  const correction = r.neededBy !== null;
  if (correction && r.state !== "open") return { kind: "none" };
  if (!isChangeable(r.aboutOn, today)) return { kind: "locked" };
  if (!mark) return { kind: "not_marked" };
  if (correction) return mark.status === "absent" ? { kind: "mark_present" } : { kind: "is_present" };
  if (!reason) return { kind: "none" };
  const note = noteWith(mark.notes, reason, r.askerName);
  if (note.kind === "note") return { kind: "add_note", note: note.note };
  if (note.kind === "said") return { kind: "in_note" };
  return note.kind === "no_room" ? { kind: "no_room" } : { kind: "none" };
}
