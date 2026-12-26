/**
 * "The office today" (the office and Accounts plan, A1; the owner, 30
 * November and 2 December 2026): one box at the top of the home page of
 * whoever is in the school's Office department today, the office's own
 * "at a glance", so Mrs Gupta sees at 8:45 what waits for the office
 * without opening each list:
 *   - each family's open message to the Office, one line, opening the
 *     message in Messages: its title and who wrote, then "Mrs Das is
 *     handling it" beside one a colleague is handling ("You're handling it"
 *     beside Mrs Gupta's own). The ones nobody is handling stay in the list as
 *     still to do, ahead of the others and the longest waiting first, the
 *     first eight, then one line "and 4 more messages" opening Messages so a
 *     term-end rush never makes the home page a long list. No line
 *     says "taken" or "not taken" (the owner, 5 December 2026, audit F-170;
 *     until then one line counted "4 families' messages not taken"). Only
 *     what reached the office is listed: a parent's simple question (the
 *     bus, a holiday, an exam) is answered by Rahat from what the parent
 *     can already see and never becomes a message (the owner, 2 December
 *     2026, Rahat's core rule; docs/rahat-bar.md, "look first");
 *   - "2 applications to decide": new applications nobody has moved on yet,
 *     for whoever admits children, as "Waiting for you" counts them
 *     (lib/waiting/admissions-items.ts);
 *   - "Bonafide certificate for Zoya Khan · Asked by Imran Khan": each
 *     certificate a family asked for that is still to be made (A3), the
 *     longest waiting first, opening the child's record, and "Mrs Das has
 *     started it" beside one begun; eight, then "and 2 more certificates"
 *     opening the person's own waiting list, which has them all; every one
 *     for an admin beside a clerk, whose own list has none of them (#1867);
 *   - "Riya Sharma joins 5-A on Monday 7 December": each child whose first
 *     place at the school begins in the next seven days, opening the record.
 * Early collections and visitors still inside join it as those pieces are
 * built (A5b, A9a).
 *
 * This file is the pure half: which messages are listed, which places are a
 * child joining, and the words. app/[school]/office-today-read.ts reads.
 */

import { addDays } from "@/lib/attendance/register";
import { certificateRequestHref, type OfficeCertificateRequest } from "@/lib/documents/certificate-requests";
import { isDepartmentRequest } from "@/lib/requests/messages";
import type { RequestSummary } from "@/lib/requests/read";

/** A child joining the school soon. */
export type JoiningChild = { studentId: string; name: string; sectionLabel: string; firstDay: string };

/** Who is handling a family's message: nobody yet, the person looking, or a colleague (null when the name cannot be read). */
export type OfficeMessageHandling = { by: "nobody" } | { by: "you" } | { by: "colleague"; name: string | null };

/** One family's open message to the Office, as the box lists it. */
export type OfficeMessage = { id: string; title: string; from: string; handling: OfficeMessageHandling };

export type OfficeToday = {
  /** Families' open messages to the Office as the box lists them: the ones nobody is handling first, at most OFFICE_MESSAGES_SHOWN. */
  messages: OfficeMessage[];
  /** How many more open messages there are than are listed; 0 when all are. */
  moreMessages: number;
  /** New applications to decide; null for someone who does not admit children. */
  applications: number | null;
  /** The certificates families asked for that are still to be made, the oldest first; none for someone who does not admit children. */
  certificates: OfficeCertificateRequest[];
  /** Lists every certificate, for someone whose "Waiting for you" does not hold them: an admin in the Office beside a clerk (#1867). */
  everyCertificate?: boolean;
  /** Children whose first day at the school is in the next seven days, the soonest first. */
  joining: JoiningChild[];
};

/** How far ahead "joins" looks: the next seven days. */
export const JOINING_DAYS = 7;

/** How many certificates asked for the box lists before "and 2 more certificates". */
export const OFFICE_CERTIFICATES_SHOWN = 8;

/** How many of the families' messages the box lists before "and 4 more messages": it is a glance, never a long page. */
export const OFFICE_MESSAGES_SHOWN = 8;

export const OFFICE_TODAY_WORDS = {
  heading: "The office today",
  none: "Nothing is waiting for the office right now.",
  failed: "Couldn't read what is waiting for the office. Reload the page to try again.",
  /** A family's message: "Fee receipt for Aarav · From Sunita Mehta". */
  message: (title: string, from: string) => `${title} · From ${from}`,
  /** Beside a message a colleague is handling, and beside the person's own. */
  handling: (name: string) => `${name} is handling it`,
  handlingYou: "You're handling it",
  /** Someone whose name cannot be read, at the start of a line. */
  aColleague: "A colleague",
  /** The last line when more messages wait than the box lists; it opens Messages. */
  moreMessages: (n: number) => (n === 1 ? "and 1 more message" : `and ${n} more messages`),
  applications: (n: number) => (n === 1 ? "1 application to decide" : `${n} applications to decide`),
  certificate: (certificate: string, child: string, by: string) => `${certificate} for ${child} · Asked by ${by}`,
  started: (name: string) => `${name} has started it`,
  moreCertificates: (n: number) => (n === 1 ? "and 1 more certificate" : `and ${n} more certificates`),
  joins: (name: string, section: string, when: string) => `${name} joins ${section} ${when}`,
  tomorrow: "tomorrow",
  on: (day: string) => `on ${day}`,
  /** Messages' line when it shows only these. */
  narrowed: "Only families' messages to the office that nobody is handling yet.",
  showAll: "Show unhandled",
};

/**
 * The messages "The office today" lists: open, sent by a family to the Office
 * department, read on its receiving side, whoever is handling them. A
 * colleague's message, one to another department and a closed one are not.
 */
export function familiesWritingToOffice(list: readonly RequestSummary[], officeDepartmentId: string): RequestSummary[] {
  return list.filter(
    (r) =>
      isDepartmentRequest(r) &&
      r.state === "open" &&
      r.askerKind === "family" &&
      r.recipient!.kind === "office" &&
      r.recipient!.departmentId === officeDepartmentId,
  );
}

/**
 * The families' messages to the Office that nobody is handling yet: what
 * Messages' "Nobody handling yet" shows when it is opened narrowed to
 * families and the Office (`?view=waiting&from=families&to=`).
 */
export function familiesWaitingForOffice(list: readonly RequestSummary[], officeDepartmentId: string): RequestSummary[] {
  return familiesWritingToOffice(list, officeDepartmentId).filter((r) => r.recipient!.claimedBy === null);
}

/** The messages in the box's order: those nobody is handling first, then those someone is, each group the longest waiting first. */
function inBoxOrder(list: readonly RequestSummary[]): RequestSummary[] {
  return [...list].sort(
    (a, b) => Number(a.recipient!.claimedBy !== null) - Number(b.recipient!.claimedBy !== null) || a.sentAt.localeCompare(b.sentAt) || a.id.localeCompare(b.id),
  );
}

/**
 * The messages the box lists, in its order, and how many more there are: so
 * the ones still to do are the ones shown when a hundred families write.
 */
export function messagesShown(list: readonly RequestSummary[]): { shown: RequestSummary[]; more: number } {
  const ordered = inBoxOrder(list);
  return { shown: ordered.slice(0, OFFICE_MESSAGES_SHOWN), more: Math.max(0, ordered.length - OFFICE_MESSAGES_SHOWN) };
}

/**
 * The messages as the box lists them, in its order (those nobody is handling
 * first, the longest waiting first). `names` are the colleagues' names by
 * staff id.
 */
export function officeMessages(list: readonly RequestSummary[], staffId: string, names: ReadonlyMap<string, string>): OfficeMessage[] {
  const handlingOf = (r: RequestSummary): OfficeMessageHandling => {
    const by = r.recipient!.claimedBy;
    if (by === null) return { by: "nobody" };
    if (by === staffId) return { by: "you" };
    return { by: "colleague", name: names.get(by) ?? null };
  };
  return inBoxOrder(list).map((r) => ({ id: r.id, title: r.title, from: r.askerName, handling: handlingOf(r) }));
}

/** "Monday 7 December": a day close enough that its year goes without saying. */
function dayWithoutYear(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" }).format(d);
  return `${part({ weekday: "long" })} ${part({ day: "numeric" })} ${part({ month: "long" })}`;
}

/** One line of the box: its words and where it opens, and for a message who is handling it (none while nobody is). */
export type OfficeLine = { text: string; href: string; note?: string };

/** The box's lines, each with where it opens, in the order above; none when nothing waits. */
export function officeTodayLines(today: OfficeToday, slug: string, day: string): OfficeLine[] {
  const w = OFFICE_TODAY_WORDS;
  const lines: OfficeLine[] = [];
  for (const m of today.messages) {
    const note = m.handling.by === "nobody" ? undefined : m.handling.by === "you" ? w.handlingYou : w.handling(m.handling.name ?? w.aColleague);
    lines.push({ text: w.message(m.title, m.from), href: `/${slug}/messages/${m.id}`, ...(note ? { note } : {}) });
  }
  if (today.moreMessages > 0) lines.push({ text: w.moreMessages(today.moreMessages), href: `/${slug}/messages` });
  if (today.applications !== null && today.applications > 0) lines.push({ text: w.applications(today.applications), href: `/${slug}/admissions?status=submitted` });
  const listed = today.everyCertificate ? today.certificates.length : OFFICE_CERTIFICATES_SHOWN;
  for (const r of today.certificates.slice(0, listed)) {
    lines.push({
      text: w.certificate(r.certificate, r.childName, r.askedByName),
      href: certificateRequestHref(slug, r.studentId),
      ...(r.documentState === "making" ? { note: w.started(r.madeByName ?? w.aColleague) } : {}),
    });
  }
  const moreCertificates = today.certificates.length - listed;
  if (moreCertificates > 0) lines.push({ text: w.moreCertificates(moreCertificates), href: `/${slug}#waiting` });
  const joining = [...today.joining].sort((a, b) => a.firstDay.localeCompare(b.firstDay) || a.name.localeCompare(b.name, "en"));
  for (const c of joining) {
    const when = c.firstDay === addDays(day, 1) ? w.tomorrow : w.on(dayWithoutYear(c.firstDay));
    lines.push({ text: w.joins(c.name, c.sectionLabel, when), href: `/${slug}/students/${c.studentId}` });
  }
  return lines;
}

type Place = { student_id: string; admission_id: string; section_id: string; valid_from: string };
type AdmissionPlace = { admission_id: string; section_id: string; valid_from: string; status: string };

/**
 * Of the places beginning after today and within the next seven days, those
 * that are a child joining the school: the first place of their admission.
 * A move from another Section, or a promotion, is a later place of the same
 * admission and is left out.
 */
export function joiningPlaces<P extends Place>(places: readonly P[], admissionPlaces: readonly AdmissionPlace[], today: string): P[] {
  const horizon = addDays(today, JOINING_DAYS);
  const firstOf = new Map<string, AdmissionPlace>();
  for (const p of admissionPlaces) {
    const known = firstOf.get(p.admission_id);
    if (!known || p.valid_from < known.valid_from) firstOf.set(p.admission_id, p);
  }
  return places.filter((p) => {
    if (p.valid_from <= today || p.valid_from > horizon) return false;
    const first = firstOf.get(p.admission_id);
    return first !== undefined && first.valid_from === p.valid_from && first.section_id === p.section_id;
  });
}
