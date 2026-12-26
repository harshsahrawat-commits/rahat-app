/**
 * Issue (the documents' core, pull request 10, part a; docs/documents-plan.md,
 * decision 8, and docs/documents.md, section 4): the rules plain enough for the browser and the server
 * alike. Which kinds a Workspace document can be issued as, which of them are
 * about a child, the check code's shape, and the page Issue prints: the
 * number and date filled in, and the school's letterhead at the top when the
 * document has none ("The school's header marks an official document").
 *
 * The code is what anyone types at app.userahat.com/check, or reaches from
 * the QR along the bottom of every page (the owner's answer 1a of 3 November
 * 2026). It is twelve characters from an alphabet without 0, O, 1 and I, so
 * it can be read off paper and typed without doubt; the database keeps only
 * its sha256 (issued_documents.verification_hash), so Rahat itself cannot
 * print it again. Making it and hashing it are the server's
 * (issue-print.ts).
 */

import { draftWordsOff, fillOnIssue, type OnIssue } from "./fill";
import { SCHOOL_DOCUMENT_KINDS, type SchoolDocumentKind } from "./school-documents";

/**
 * The kinds a Workspace document is issued as: the school's own kinds. A
 * report card is issued from its Section's cards (pull request 11), after
 * which the family sees it after the parent-teacher meeting.
 */
export const ISSUE_KINDS = SCHOOL_DOCUMENT_KINDS;

export type IssueKind = SchoolDocumentKind;

/**
 * Whether an issued document of this kind names a child: a certificate always
 * does, a circular never (it is the school's), and the rest may
 * (issued_documents_student_check in the database).
 */
export function childRule(kind: IssueKind): "required" | "none" | "optional" {
  if (kind === "certificate") return "required";
  if (kind === "circular") return "none";
  return "optional";
}

/** The check code's alphabet: no 0, O, 1 or I, which look alike on paper. */
export const CHECK_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** How many characters a check code has: 60 bits, far past guessing. */
export const CHECK_CODE_LENGTH = 12;

const CODE_PATTERN = new RegExp(`^[${CHECK_CODE_ALPHABET}]{${CHECK_CODE_LENGTH}}$`);

/**
 * A code as typed or scanned, in the one form the database hashed: capitals,
 * without the spaces and hyphens people add. Null when it cannot be a code
 * Rahat gives.
 */
export function normalizeCheckCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 64) return null;
  const code = input.toUpperCase().replace(/[\s\-–.]/g, "");
  return CODE_PATTERN.test(code) ? code : null;
}

/** A code as it is printed: three groups of four, K7P2-9QXM-4DHT. */
export function formatCheckCode(code: string): string {
  return code.match(/.{1,4}/g)?.join("-") ?? code;
}

type Node = { type?: unknown; attrs?: Record<string, unknown>; content?: unknown };

/** Whether the document places the school's letterhead anywhere. */
export function hasLetterhead(body: unknown): boolean {
  const node = body as Node;
  if (!node || typeof node !== "object") return false;
  if (node.type === "letterhead") return true;
  return Array.isArray(node.content) && (node.content as unknown[]).some(hasLetterhead);
}

/**
 * The page Issue prints: the number and date of issue filled in where the
 * document has places for them, the draft's own words for whoever prepared
 * it left off (#1873), and the school's letterhead first when the document
 * has none.
 */
export function issuedBody<T>(body: T, issue: OnIssue): T {
  const filled = fillOnIssue(draftWordsOff(body), issue) as Node;
  if (hasLetterhead(filled)) return filled as T;
  const content = Array.isArray(filled.content) ? (filled.content as Node[]) : [];
  return { ...filled, content: [{ type: "letterhead" }, ...content] } as T;
}
