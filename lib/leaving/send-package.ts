/**
 * "Send to the new school" (L9 of docs/leaving-plan.md, Part 7, the owner's
 * answer B (a) of 29 November 2026; check 6): when Aarav's family gives the
 * office his new school's email address and asks for it, the office emails
 * the school transfer package there, each document attached with its check
 * line, and sees when it went and to which address. The family keeps the
 * package in Documents on his page as well.
 *
 * What goes is what is ready of the package as the office reads it
 * (transfer_package(), migration 20261202180000): the cover page, the
 * transfer certificate, a character certificate and the progress record by
 * the issue each part names, and his report cards that no printed correction
 * has replaced, the same "standing" the database counts them by
 * (transfer_package_rows()), compared on a real database in
 * supabase/rls.integration.test.ts. The order is the family's download's
 * (familyPackage() in ./transfer-package.ts): the cover page first.
 *
 * Pure: no Supabase, no React. The action is app/actions/transfer-package.ts;
 * the office's part of the child's page is
 * app/[school]/students/[studentId]/TransferPackage.tsx.
 */

import { dayWithWeekday } from "@/lib/school/dates";
import type { PackageRow } from "./transfer-package";

export const SEND_WORDS = {
  heading: "Send to the new school",
  explain: (first: string) =>
    `When ${first}'s family gives you the new school's email address and asks for it, Rahat emails the package there, each document attached with its check line. The family still has it in Documents.`,
  email: "The new school's email address",
  send: "Send to the new school",
  sending: "Sending…",
  confirm: (email: string) => `Email every ready document of the package to ${email}? The new school sees the address you send from.`,
  yes: "Yes, send it",
  no: "Not yet",
  nothingReady: "Nothing in the package is ready to send yet.",
  sent: (email: string, n: number) => `Sent ${n === 1 ? "1 document" : `${n} documents`} to ${email}.`,
  errors: {
    email: "Type the new school's email address, such as office@newschool.in.",
    notAllowed: "Only the office and the admin can send a child's transfer package.",
    notRecorded: "Record the child's leaving first.",
    nothingReady: "Nothing in the package is ready to send yet.",
    noEmail: "Rahat can't send emails right now, so nothing was sent. Please try again later.",
    tooLarge: "The documents are too large to send in one email. Download them and send them another way.",
    failed: "The email didn't go. Nothing was sent. Please try again.",
    tryAgain: "That didn't go through. Please try again.",
    signIn: "Please sign in again.",
  },
} as const;

/** One of the child's printed issues, as the action reads them (issued_documents). */
export type SendIssue = { id: string; kind: string; number: string; title: string; issued_at: string; replaces_id: string | null };

/**
 * The issues to send, in the order the new school reads them: the cover
 * page, the transfer certificate, a character certificate, each standing
 * report card (oldest first) and the progress record. Only parts that apply
 * and are ready; one certificate standing for two parts goes once.
 */
export function packageToSend(rows: readonly PackageRow[], issues: readonly SendIssue[]): string[] {
  const ready = (part: string): string[] => {
    const r = rows.find((x) => x.part === part);
    return r && r.applies && r.ready && r.issue_id ? [r.issue_id] : [];
  };
  const cardsApply = rows.some((r) => r.part === "report_cards" && r.applies);
  // A copy stands while no printed correction names it (the issues read are only the printed ones).
  const replaced = new Set(issues.flatMap((i) => (i.replaces_id ? [i.replaces_id] : [])));
  const cards = cardsApply
    ? issues
        .filter((i) => i.kind === "report_card" && !replaced.has(i.id))
        .sort((a, b) => a.issued_at.localeCompare(b.issued_at) || a.number.localeCompare(b.number))
        .map((i) => i.id)
    : [];
  const ids = [...ready("cover_page"), ...ready("transfer_certificate"), ...ready("character_certificate"), ...cards, ...ready("progress_record")];
  return [...new Set(ids)];
}

/** The address the office typed, trimmed, or why it is not one. */
export function checkNewSchoolEmail(raw: string): { ok: true; email: string } | { ok: false; error: string } {
  const email = raw.trim();
  // One address, nothing that breaks a line or adds another: what transfer_package_sends keeps (3 to 254 characters).
  const ok = email.length <= 254 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/.test(email);
  return ok ? { ok: true, email } : { ok: false, error: SEND_WORDS.errors.email };
}

/** A document's file name, as the family's own download names it. */
export function packageFileName(d: { number: string; title: string }): string {
  return `${d.number.replaceAll("/", "-")} ${d.title}.pdf`;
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
