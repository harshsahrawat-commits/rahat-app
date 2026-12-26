/**
 * "Ask for a certificate" on a child's page for parents (the office plan's
 * A3; migration 20261223100000; docs/documents.md, "A certificate a family
 * asks for"): the words, the check made before anything is sent (the same
 * one ask_for_certificate() makes), what each request says about where it
 * has got to, and the notes in "For your information" once the school has
 * answered one.
 *
 * A certificate issued in Rahat and shown to the family already has its own
 * note, "A document for Zoya Khan: ..." (lib/waiting/document-items.ts), so
 * only the other answers add one here: given on paper, declined with the
 * school's reason, and issued without being shown in Rahat.
 *
 * Pure: no Supabase, no React.
 */

import { looksLikeTransferCertificate } from "@/lib/admissions/leaving";
import { istDayOf } from "@/lib/admissions/status-view";
import { addDays } from "@/lib/attendance/register";
import { charLength } from "@/lib/leaving/family-notice";
import { dayInWords } from "@/lib/school/dates";
import type { Database } from "@/lib/supabase/database.types";
import { INFO_DAYS, type InfoItem } from "@/lib/waiting/information";

/** The longest certificate name and the longest purpose, as ask_for_certificate() keeps them. */
export const CERTIFICATE_NAME_MAX = 100;
export const CERTIFICATE_PURPOSE_MAX = 200;

export const FAMILY_CERTIFICATE_WORDS = {
  heading: "Ask for a certificate",
  intro: (first: string) => `Ask the school office for a certificate about ${first}, such as a bonafide certificate for a passport or a bank account.`,
  transfer: "A transfer certificate comes with leaving the school: tell the school under Leaving the school below.",
  ask: "Request certificate",
  certificate: "Certificate",
  choose: "Choose one",
  another: "Another certificate",
  name: "Name",
  nameHint: "What the certificate is called, such as \"Character certificate\".",
  purpose: "Purpose",
  purposeHint: "What it is for, such as \"a passport\" or \"a bank account\".",
  sure: "The school office is told at once. You can take it back until the school answers.",
  send: "Send request",
  sending: "Sending…",
  cancel: "Cancel",
  askedBy: (name: string, day: string) => `Asked by ${name} on ${day}.`,
  for: (purpose: string) => `For: ${purpose}`,
  state: {
    asked: "The school office has your request.",
    making: "The school is making it.",
    /** No day: after a correction the number is the newest copy's, and only the first one's day is known here. Documents gives each its own. */
    issued: (number: string) => `Issued as ${number}. It is under Documents.`,
    issuedUnseen: (day: string) => `Issued on ${day}. Ask the school office for your copy.`,
    given: (day: string) => `Given on paper on ${day}.`,
    declined: (day: string) => `The school declined it on ${day}.`,
    takenBack: (day: string) => `Taken back on ${day}.`,
  },
  reason: (reply: string) => `Reason: ${reply}`,
  takeBack: "Take back",
  takeBackAria: (certificate: string) => `Take back the request for ${certificate}`,
  takeBackSure: (certificate: string) => `Take back your request for ${certificate}?`,
  takingBack: "Taking back…",
  keep: "Keep it",
  item: {
    given: (child: string, certificate: string) => `The school gave ${child}'s certificate on paper: ${certificate}`,
    declined: (child: string, certificate: string) => `The school declined a certificate for ${child}: ${certificate}`,
    issued: (child: string, certificate: string) => `The school issued a certificate for ${child}: ${certificate}`,
    ask: "Ask the school office for your copy.",
    action: "Open request",
  },
  errors: {
    name: `Choose a certificate, or write its name in at most ${CERTIFICATE_NAME_MAX} characters.`,
    transfer: "For a transfer certificate, tell the school under Leaving the school that the child is leaving.",
    /** For a child who has left, whose page no longer has Leaving the school. */
    transferLeft: "The school office gives the transfer certificate. Ask them for it.",
    purpose: `Write what it is for, in at most ${CERTIFICATE_PURPOSE_MAX} characters.`,
    open: "The school already has your family's request for this certificate.",
    tooMany: (first: string) => `Ten requests for ${first} are already waiting. Take one back, or wait for the school to answer.`,
    closed: "The school has already answered this request.",
    notYours: "This child isn't one of yours in Rahat.",
    failed: "Rahat couldn't do that just now. Try again.",
  },
} as const;

const W = FAMILY_CERTIFICATE_WORDS;

/** One of the family's requests, as GET /api/parent/children/[studentId]/certificates answers it. */
export type FamilyCertificateRequest = {
  id: string;
  certificate: string;
  purpose: string;
  askedByName: string;
  /** ISO times. */
  askedAt: string;
  beingMade: boolean;
  takenBackAt: string | null;
  closedAt: string | null;
  outcome: "issued" | "given" | "declined" | null;
  /** The school's reason, on a declined one. */
  reply: string | null;
  /** The issued document's number, once the family may see it. */
  issuedNumber: string | null;
};

type RpcRow = Database["public"]["Functions"]["parent_child_certificate_requests"]["Returns"][number];

/**
 * Built field by field, so a function that grows a column never widens what a family is sent. The ones the school has
 * still to answer come first, then the rest; the database gives each newest first.
 */
export function toFamilyCertificateRequests(rows: readonly RpcRow[]): FamilyCertificateRequest[] {
  const requests = rows.map((r) => ({
    id: r.id,
    certificate: r.certificate,
    purpose: r.purpose,
    askedByName: r.asked_by_name,
    askedAt: r.asked_at,
    beingMade: r.being_made,
    takenBackAt: r.taken_back_at,
    closedAt: r.closed_at,
    outcome: r.outcome as FamilyCertificateRequest["outcome"],
    reply: r.reply,
    issuedNumber: r.issued_number,
  }));
  return [...requests.filter(isOpenRequest), ...requests.filter((r) => !isOpenRequest(r))];
}

/** Whether the school has still to answer it, so either parent may take it back. */
export const isOpenRequest = (r: FamilyCertificateRequest) => r.closedAt === null && r.takenBackAt === null;

const dayOf = (iso: string) => dayInWords(istDayOf(iso)) ?? istDayOf(iso);

/** Where a request has got to, in one sentence. */
export function requestStateWords(r: FamilyCertificateRequest): string {
  if (r.takenBackAt !== null) return W.state.takenBack(dayOf(r.takenBackAt));
  if (r.closedAt === null) return r.beingMade ? W.state.making : W.state.asked;
  const day = dayOf(r.closedAt);
  if (r.outcome === "given") return W.state.given(day);
  if (r.outcome === "declined") return W.state.declined(day);
  return r.issuedNumber ? W.state.issued(r.issuedNumber) : W.state.issuedUnseen(day);
}

/** Spaces tidied, as the database tidies them; null for nothing. */
function tidy(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const t = text.replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
}

export type CertificateAsk = { certificate: string; purpose: string };
export type CertificateAskProblem = "name" | "transfer" | "purpose";

/** What the parent asks for, checked and tidied, or the first thing wrong with it. */
export function checkCertificateAsk(input: { certificate: unknown; purpose: unknown }): { ok: true; ask: CertificateAsk } | { ok: false; problem: CertificateAskProblem } {
  const certificate = tidy(input.certificate);
  if (certificate === null || charLength(certificate) > CERTIFICATE_NAME_MAX) return { ok: false, problem: "name" };
  if (looksLikeTransferCertificate(certificate)) return { ok: false, problem: "transfer" };
  const purpose = tidy(input.purpose);
  if (purpose === null || charLength(purpose) > CERTIFICATE_PURPOSE_MAX) return { ok: false, problem: "purpose" };
  return { ok: true, ask: { certificate, purpose } };
}

/** A parent's notes about one child's requests the school answered in the last 30 days, unless the document itself already tells them. */
export function certificateAnswerItems(child: { id: string; fullName: string }, requests: readonly FamilyCertificateRequest[], today: string): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return requests.flatMap((r) => {
    if (r.closedAt === null || r.outcome === null || istDayOf(r.closedAt) < first) return [];
    if (r.outcome === "issued" && r.issuedNumber !== null) return [];
    return [
      {
        key: `certificate-answer:${r.id}`,
        what: W.item[r.outcome](child.fullName, r.certificate),
        detail: r.outcome === "declined" ? (r.reply ? W.reason(r.reply) : null) : r.outcome === "issued" ? W.item.ask : null,
        arrivedAt: r.closedAt,
        href: `/parent/children/${encodeURIComponent(child.id)}#certificates`,
        action: W.item.action,
      },
    ];
  });
}
