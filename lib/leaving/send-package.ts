/**
 * "Send to the new school" (L9 of docs/leaving-plan.md, Part 7, the owner's
 * answer B (a) of 29 November 2026; check 6): when Aarav's family gives the
 * office his new school's email address and asks for it, the office emails
 * the school transfer package there, each document attached with its check
 * line, and sees when it went and to which address. The family keeps the
 * package in Documents on his page as well.
 *
 * What goes is the cover page and exactly the documents it lists: the
 * newest cover page transfer_package() names (migration 20261202180000), and
 * the documents transfer_cover_data() lists for it now (the TC of this stay,
 * his report cards and this leaving's progress record, each as shown to his
 * family: transfer_cover_parts(); a character certificate is given
 * separately, audit F-097), found among
 * his printed issues by their numbers. So the email never carries a document
 * the family has not been shown (a report card held back for the
 * parent-teacher meeting, a correction not yet released), and agrees with
 * the cover page it carries; compared with the database on a real one in
 * supabase/rls.integration.test.ts. The order is the family's download's
 * (familyPackage() in ./transfer-package.ts): the cover page first, then the
 * transfer certificate, the report cards and the progress record.
 *
 * Pure: no Supabase, no React. The action is app/actions/transfer-package.ts;
 * the office's part of the child's page is
 * app/[school]/students/[studentId]/TransferPackage.tsx.
 */

import { dayWithWeekday } from "@/lib/school/dates";
import { addDays } from "@/lib/calendar/days";
import type { PackageRow, TransferClockState } from "./transfer-package";

/** When the cover page comes, for an email sent before it is printed (coverComing()). */
export type CoverComing = "evening" | "soon" | "never";

const NO_COVER: Record<CoverComing, string> = {
  evening: "Rahat makes the cover page on the evening of the last day, so this email goes without it.",
  // No time is promised: the cover page waits for the progress record, which the clock makes in an earlier hourly run
  // (docs/leaving.md, "Rahat's clock"), so on the last evening it can come one to two hours after 6 PM (#1179).
  soon: "Rahat is still making the cover page, so this email goes without it.",
  never: "Rahat will not make a cover page for this package, so this email goes without one.",
};

/**
 * Until when the family keeps the package in Documents (familyReadsUntil() in
 * ./leaver-days), and whether that day has passed: with a school's own number
 * of days, as few as 0, the family can lose it long before the package is
 * sent, so the office is told the day rather than that the family still has it
 * (#1572 review).
 */
export type FamilyKeeps = { until: string; over: boolean };

function familyKeepsLine(family: FamilyKeeps): string {
  const day = dayWithWeekday(family.until) ?? family.until;
  return family.over
    ? `The family no longer has it in Documents: their days on Rahat ended on ${day}.`
    : `The family has it in Documents until ${day}.`;
}

export const SEND_WORDS = {
  heading: "Send to the new school",
  explain: (first: string, family: FamilyKeeps) =>
    `When ${first}'s family gives you the new school's email address and asks for it, Rahat emails the package there, each document attached with its check line. ${familyKeepsLine(family)}`,
  email: "School email",
  send: "Email school",
  sending: "Sending…",
  confirm: (email: string) =>
    `Email the cover page and every document it lists to ${email}? A document the family has not been shown yet, such as a report card held for the parent-teacher meeting, stays behind. The new school sees the address you send from.`,
  confirmNoCover: (email: string, cover: CoverComing) =>
    `Email every document ready so far to ${email}? ${NO_COVER[cover]} A document the family has not been shown yet, such as a report card held for the parent-teacher meeting, stays behind. The new school sees the address you send from.`,
  yes: "Email school",
  no: "Not yet",
  nothingReady: "Nothing in the package is ready to send yet.",
  sent: (email: string, n: number) => `Sent ${n === 1 ? "1 document" : `${n} documents`} to ${email}.`,
  sentNotKept: (email: string, n: number) =>
    `Sent ${n === 1 ? "1 document" : `${n} documents`} to ${email}, but Rahat could not keep a note of it, so it is not listed below. Please don't send it again.`,
  errors: {
    email: "Type the new school's email address, such as office@newschool.in.",
    notAllowed: "Only the office and the admin can send a child's transfer package.",
    notRecorded: "Record the child's leaving first.",
    nothingReady: "Nothing in the package is ready to send yet.",
    unreadable: "Some of the package's documents are ones you can't open, so nothing was sent. Ask the admin to send it.",
    coverBehind: "The cover page is being reprinted to list a document the family was shown since it was made. Nothing was sent. Please try again in an hour.",
    coverOutOfDate:
      "The cover page no longer lists every document the family was shown, and Rahat reprints it only in the 60 days after the last day. Nothing was sent. Download the documents from this page and send them another way.",
    noEmail: "Rahat can't send emails right now, so nothing was sent. Please try again later.",
    tooLarge: "The documents are too large to send in one email. Download them and send them another way.",
    failed: "The email didn't go. Nothing was sent. Please try again.",
    tryAgain: "That didn't go through. Please try again.",
    signIn: "Please sign in again.",
  },
} as const;

/** One of the child's printed issues, as the action reads them (issued_documents), with when the family was shown it. */
export type SendIssue = { id: string; kind: string; number: string; title: string; issued_at: string; family_visible_from?: string | null };

/** Where a listed document goes in the email: the TC, other certificates, report cards, the progress record. */
function rank(i: SendIssue, tc: string | null): number {
  if (i.kind === "certificate") return i.id === tc ? 0 : 1;
  return i.kind === "report_card" ? 2 : i.kind === "progress_record" ? 3 : 4;
}

/**
 * The issues to send, in the order the new school reads them: the cover
 * page when it is ready, then each document the cover page lists
 * (`listed`, their numbers, from transfer_cover_data()), each once.
 */
export function packageToSend(rows: readonly PackageRow[], issues: readonly SendIssue[], listed: readonly string[]): string[] {
  const cover = rows.find((r) => r.part === "cover_page" && r.applies && r.ready && r.issue_id)?.issue_id ?? null;
  const numbers = new Set(listed);
  // The database says which one is the TC: a title ends with the child's name, which may hold "T.C." (#1970).
  const tc = rows.find((r) => r.part === "transfer_certificate")?.issue_id ?? null;
  const inside = issues
    .filter((i) => numbers.has(i.number) && i.id !== cover)
    .sort((a, b) => rank(a, tc) - rank(b, tc) || a.issued_at.localeCompare(b.issued_at) || a.number.localeCompare(b.number))
    .map((i) => i.id);
  return [...new Set([...(cover ? [cover] : []), ...inside])];
}

/**
 * Why the package must not go as it stands, or null when it may:
 *   - "unreadable": the person cannot open the cover page or a document it
 *     lists (an office member who is also in charge of some Classes, say),
 *     so the email would carry less than the cover page says;
 *   - "cover_behind": a document the cover page lists now was shown to the
 *     family after the printed cover page was made (a corrected TC), so the
 *     attached cover page would not list it; or the child's APAAR ID or PEN
 *     was added, corrected or taken off after it (`idsChangedAt`,
 *     child_ids().changed_at), so it would print the old one. The clock
 *     reprints the cover page then, as transfer_cover_wanted() says
 *     (migrations 20261202120000 and 20261222170000), within 60 days of the
 *     last day.
 */
export function packageProblem(
  rows: readonly PackageRow[],
  issues: readonly SendIssue[],
  listed: readonly string[],
  idsChangedAt: string | null = null,
): "unreadable" | "cover_behind" | null {
  const coverId = rows.find((r) => r.part === "cover_page" && r.applies && r.ready && r.issue_id)?.issue_id ?? null;
  const cover = coverId ? issues.find((i) => i.id === coverId) : null;
  if (coverId && !cover) return "unreadable";
  const byNumber = new Map(issues.map((i) => [i.number, i] as const));
  if (listed.some((n) => !byNumber.has(n))) return "unreadable";
  // As moments, not text: the database writes some with microseconds and some without.
  const made = cover ? Date.parse(cover.issued_at) : NaN;
  if (cover && listed.some((n) => Date.parse(byNumber.get(n)!.family_visible_from ?? "") > made)) return "cover_behind";
  if (cover && Date.parse(idsChangedAt ?? "") > made) return "cover_behind";
  return null;
}

/**
 * Whether Rahat's clock still reprints a cover page that is behind on a
 * day: within 60 days of the last day, as transfer_packages_due() looks
 * (migration 20261202120000; compared on a real database in
 * supabase/rls.integration.test.ts).
 */
export function reprintsCover(lastDay: string, today: string): boolean {
  return today <= addDays(lastDay, 60);
}

/**
 * When the cover page comes while it is not printed: never, when Rahat's
 * clock no longer makes it (more than 60 days after the last day, or no
 * number prefix: transferClockState()); soon, once the last day's 6 PM in
 * India has passed, when transfer_packages_due() takes the child; else that
 * evening.
 */
export function coverComing(clock: TransferClockState, lastDay: string, now: Date): CoverComing {
  if (clock !== "on") return "never";
  return now.getTime() >= Date.parse(`${lastDay}T18:00:00+05:30`) ? "soon" : "evening";
}

/** Whether the package's cover page is printed, so the email carries it. */
export function hasCover(rows: readonly PackageRow[]): boolean {
  return rows.some((r) => r.part === "cover_page" && r.applies && r.ready && r.issue_id !== null);
}

/** The address the office typed, trimmed, or why it is not one. */
export function checkNewSchoolEmail(raw: string): { ok: true; email: string } | { ok: false; error: string } {
  const email = raw.trim();
  // One address, nothing that breaks a line or adds another: what transfer_package_sends keeps (3 to 254 characters).
  const ok = email.length <= 254 && /^[^\s@,;<>"]+@(?:[^\s@,;<>".]+\.)+[^\s@,;<>".]{2,}$/.test(email);
  return ok ? { ok: true, email } : { ok: false, error: SEND_WORDS.errors.email };
}

/**
 * A document's file name, as the family's own download names it ("NGPS-CT-2026-27-0004 Transfer Certificate.pdf"),
 * made safe for an email: no slash, backslash or control character, and at most 200 characters in all, as the
 * email's own check asks (lib/email/resend.ts).
 */
export function packageFileName(d: { number: string; title: string }): string {
  const clean = (t: string) => t.replace(/[\u0000-\u001f\u007f/\\]+/g, "-").replace(/\s+/g, " ").trim();
  const number = clean(d.number);
  const title = Array.from(clean(d.title));
  const name = () => (title.length > 0 ? `${number} ${title.join("").trim()}.pdf` : `${number}.pdf`);
  while (name().length > 200 && title.length > 0) title.pop();
  return name();
}

/** The email Aarav's new school reads, with the names of the files it carries. */
export function packageEmail(p: {
  childName: string;
  schoolName: string;
  lastDay: string;
  documents: readonly { number: string; title: string }[];
  checkPage: string;
}): { subject: string; text: string; fileNames: string[] } {
  const day = dayWithWeekday(p.lastDay) ?? p.lastDay;
  const lines = [
    "Dear colleague,",
    "",
    `${p.schoolName} sends the school transfer package of ${p.childName}, whose last day at the school was ${day}. ${p.childName}'s family asked for it to reach you.`,
    "",
    "Attached, each as its own file:",
    ...p.documents.map((d) => `- ${d.number}: ${d.title}`),
    "",
    `Each document carries a check line at its foot. To confirm a document is genuine, scan its QR code, or type its code at ${p.checkPage}. No countersignature is needed.`,
    "",
    `With regards,`,
    p.schoolName,
    "",
    "Sent through Rahat.",
  ];
  return {
    subject: `${p.childName}'s school transfer package from ${p.schoolName}`,
    text: lines.join("\n"),
    fileNames: p.documents.map(packageFileName),
  };
}

const TIME = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const DAY_IN_INDIA = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

/** "Sent to office@punepublic.edu.in on Wednesday, 16 December 2026 at 11:00 AM, 5 documents, by Meena Clerk". */
export function sentLine(s: { toEmail: string; sentAt: string; documents: number; byName: string | null }): string {
  const at = new Date(s.sentAt);
  const day = dayWithWeekday(DAY_IN_INDIA.format(at)) ?? "";
  const count = s.documents === 1 ? "1 document" : `${s.documents} documents`;
  return `Sent to ${s.toEmail} on ${day} at ${TIME.format(at)}, ${count}${s.byName ? `, by ${s.byName}` : ""}`;
}
