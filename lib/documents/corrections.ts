/**
 * A child's issued documents in the order their pages list them (the
 * documents' core, pull request 10, part c): the newest first, and a copy a
 * correction replaced right below the correction, so the two read together
 * (the owner's answer of 3 November 2026, "Both, old one marked replaced").
 * A correction of a correction carries on down the same way.
 *
 * The database lets one printed correction replace an issue
 * (issued_documents_one_correction), so each copy sits under one at most.
 *
 * And what a new issue can replace, as a correction (part c, second half):
 * a printed copy no printed correction has replaced yet.
 *
 * Pure: no Supabase, no React.
 */

import type { IssueEntry } from "./issued";

export type Corrected = {
  number: string;
  /** The number of the printed correction that replaced it, or null. */
  replacedBy: string | null;
};

/** The rows, newest first, with each replaced copy moved to just below the one that replaced it; a new array. */
export function correctionsTogether<T extends Corrected>(rows: readonly T[]): T[] {
  // The copy each correction replaced, by the correction's number.
  const replacedBy = new Map<string, T>();
  for (const r of rows) if (r.replacedBy) replacedBy.set(r.replacedBy, r);
  const listed = new Set(rows.map((r) => r.number));
  const placed = new Set<T>();
  const out: T[] = [];
  for (const r of rows) {
    // A replaced copy waits for its correction, when the correction is listed too.
    if (placed.has(r) || (r.replacedBy !== null && listed.has(r.replacedBy))) continue;
    let next: T | undefined = r;
    while (next && !placed.has(next)) {
      out.push(next);
      placed.add(next);
      next = replacedBy.get(next.number);
    }
  }
  // Nothing is ever dropped: a row left over keeps its place at the end.
  for (const r of rows) if (!placed.has(r)) out.push(r);
  return out;
}

/**
 * An issued copy a new issue can replace, as a correction (the tenth pull
 * request, part c; the owner's answer of 3 November 2026, "Yes, it
 * replaces it"): printed, and not replaced yet by a printed correction.
 * start_issue() asks the same of it, and also the same kind and child.
 */
export type Replaceable = {
  id: string;
  number: string;
  kind: string;
  studentId: string | null;
  issuedOn: string;
  shownToFamily: boolean;
};

/** The copies of this document that a new issue of it can replace, newest first. */
export function replaceableOf(issues: readonly IssueEntry[]): Replaceable[] {
  return issues
    .filter((x) => x.printed && x.replacedBy === null)
    .map((x) => ({ id: x.id, number: x.number, kind: x.kind, studentId: x.studentId, issuedOn: x.issuedOn, shownToFamily: x.shownToFamily }));
}

/**
 * Whether a document's page names the copy its Issue corrects in the line
 * above it ("You're correcting …", with Save copy for someone who can only
 * read it) and carries it into a copy saved from it. A document about a
 * member of staff (a relieving letter) is corrected only from itself: a
 * copy is about nobody (saveAsCopy()), so start_issue() refuses it as the
 * correction, and issued plainly it would be a letter about nobody, which
 * every member of staff reads. So there the line shows only to someone who
 * can edit it; Issue, where offered, still names the letter that stands
 * (part 46's third review of #1573).
 */
export function namesCorrecting(page: { aboutStaff: boolean; canEdit: boolean }): boolean {
  return page.canEdit || !page.aboutStaff;
}
