/**
 * A certificate a family asks for (the office plan's A3; migration
 * 20261223100000; docs/documents.md, "A certificate a family asks for"), on
 * the office's screens: the request as the office reads it, its item in
 * "Waiting for you", which of the school's certificates it is made from, the
 * note the clerk's Request issue starts with, and the words.
 *
 * What a request waits for is the document's state, as
 * certificate_request_document_state() answers it: none started, being made,
 * waiting to be issued, or out for signing. Only the first two are the
 * office's to do; the other two are the principal's and the signers'.
 *
 * Pure: no Supabase, no React.
 */

import { looksLikeTransferCertificate } from "@/lib/admissions/leaving";
import { istDayOf } from "@/lib/admissions/status-view";
import type { SchoolFormat } from "@/lib/documents/layouts";
import { REQUEST_NOTE_MAX } from "@/lib/documents/words";
import type { WaitingItem } from "@/lib/waiting/items";

/** The longest reason for declining, as answer_certificate_request() keeps it. */
export const DECLINE_REASON_MAX = 500;

export type RequestDocumentState = "none" | "making" | "waiting" | "signing";

/** One request, as certificate_requests_for_office() answers it. */
export type OfficeCertificateRequest = {
  id: string;
  studentId: string;
  childName: string;
  certificate: string;
  purpose: string;
  askedByName: string;
  /** When it was asked, an ISO time. */
  askedAt: string;
  documentId: string | null;
  documentState: RequestDocumentState;
  /** Whether the person may open the document started for it. */
  documentOpens: boolean;
  madeByName: string | null;
  takenBackAt: string | null;
  closedAt: string | null;
  closedByName: string | null;
  outcome: "issued" | "given" | "declined" | null;
  reply: string | null;
};

export const CERTIFICATE_REQUEST_WORDS = {
  heading: "Certificates asked for",
  intro: (child: string) =>
    `What ${child}'s family asked the school for. Once a certificate made here is issued, its request closes by itself and the family is told.`,
  asked: (by: string, day: string) => `Asked by ${by} on ${day}.`,
  purpose: (purpose: string) => `For: ${purpose}`,
  state: {
    making: (by: string | null) => `${by ?? "A colleague"} has started it.`,
    waiting: "It is waiting to be issued.",
    signing: "It is out for signing.",
  },
  closed: {
    issued: (day: string) => `Issued on ${day}.`,
    given: (by: string | null, day: string) => `Given on paper on ${day}${by ? `, by ${by}` : ""}.`,
    declined: (by: string | null, day: string) => `Declined on ${day}${by ? ` by ${by}` : ""}.`,
    takenBack: (day: string) => `The family took it back on ${day}.`,
  },
  reason: (reply: string) => `Reason: ${reply}`,
  from: "Certificate",
  ownPage: "Blank page",
  ownPageHint: "The school has no certificate by this name in Rahat. Start from a blank page, or from another of the school's certificates.",
  onlyBlank: "The school has no certificates of its own in Rahat yet, so this one starts as a blank page.",
  term: "Term",
  noTerms: "This certificate names a term's records, and the school has no terms set yet.",
  make: "Make certificate",
  makeAgain: "Start again",
  startsAgain: "A new one takes the place of the one already started, which stays in its maker's Workspace.",
  making: "Making…",
  open: "Open",
  given: "Given",
  givenSure: (child: string) => `Close this request because the certificate was given to ${child}'s family on paper? The family sees that it was given.`,
  decline: "Decline",
  declineReason: "Reason",
  declineHint: (child: string) => `${child}'s family reads it.`,
  confirmGiven: "Confirm",
  confirmDecline: "Decline",
  closing: "Closing…",
  cancel: "Cancel",
  /** The new document's name on a blank page. */
  title: (certificate: string, child: string) => `${certificate}, ${child}`,
  item: {
    what: (certificate: string, child: string) => `Certificate asked for: ${certificate}, ${child}`,
    detail: (by: string, purpose: string) => `By ${by}, for: ${purpose}`,
    started: (by: string | null) => `${by ?? "A colleague"} has started it`,
    make: "Make certificate",
    open: "Open",
  },
  /** What the clerk's Request issue starts with, for the principal. */
  note: (by: string, purpose: string) => `${by} asked for this for: ${purpose}`,
  errors: {
    certificate_not_office: "Only the office answers a family's request for a certificate.",
    certificate_closed: "This request is already closed. Reload the page to see how it ended.",
    certificate_on_its_way: "The certificate for this request is already on its way to be issued. Reload the page to see it.",
    certificate_started: "A colleague has already started this certificate. Reload the page to see it.",
    certificate_reply: `Write the reason for the family, in at most ${DECLINE_REASON_MAX} characters.`,
    signIn: "Your sign-in has ended. Sign in again, then try once more.",
    tryAgain: "Rahat couldn't do that just now. Try again in a moment.",
  },
} as const;

const w = CERTIFICATE_REQUEST_WORDS;

/** Whether the office has something to do for it: open, and not already with the principal or the signers. */
export function officeActsOn(r: OfficeCertificateRequest): boolean {
  return r.closedAt === null && r.takenBackAt === null && (r.documentState === "none" || r.documentState === "making");
}

/** The part of the child's record a request is answered on. */
export function certificateRequestHref(slug: string, studentId: string): string {
  return `/${slug}/students/${studentId}#certificate-requests`;
}

/** The office's item for a request, from the day it was asked until it is on its way or closed. */
export function certificateRequestItem(slug: string, r: OfficeCertificateRequest): WaitingItem | null {
  if (!officeActsOn(r)) return null;
  const started = r.documentState === "making";
  return {
    key: `certificate-request:${r.id}`,
    what: w.item.what(r.certificate, r.childName),
    detail: [w.item.detail(r.askedByName, r.purpose), started ? w.item.started(r.madeByName) : null].filter(Boolean).join(" · "),
    dueOn: null,
    arrivedOn: istDayOf(r.askedAt),
    arrived: "Asked",
    urgent: false,
    href: certificateRequestHref(slug, r.studentId),
    action: started ? w.item.open : w.item.make,
  };
}

/**
 * The school's certificates a request can be made from: every one a family may be offered
 * (certificates_a_family_may_ask_for()), one whose page names no record of the child included, since the request says
 * which child it is for. A transfer certificate is left out: it is made from Record leaving.
 */
export function certificatesToMake(formats: readonly SchoolFormat[]): SchoolFormat[] {
  return formats.filter((f) => f.kind === "certificate" && !looksLikeTransferCertificate(f.name));
}

/** The one the family asked for by name, whatever its capitals; null when the school has none by that name. */
export function certificateNamed(formats: readonly SchoolFormat[], certificate: string): SchoolFormat | null {
  const tidy = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();
  return formats.find((f) => tidy(f.name) === tidy(certificate)) ?? null;
}

/** The note Request issue starts with when the document was made for a family's request. */
export function issueNoteFor(r: { askedByName: string; purpose: string }): string {
  const note = w.note(r.askedByName, r.purpose);
  return note.length > REQUEST_NOTE_MAX ? `${note.slice(0, REQUEST_NOTE_MAX - 1).trimEnd()}…` : note;
}
