/**
 * What a notice carries for one family, child by child (the signing tail's
 * S4 and S6; docs/documents.md, section 4, "What a notice carries"), as
 * family_notice_items() (migration 20261111060000) reads it for a confirmed
 * parent: the issued document it carries, whether the family signs it once
 * or twice and how far they are, and the file it asks them to upload.
 *
 * Pure, so the parent's page and Rahat's server read it the same way; the
 * page gets it from GET /api/parent/notices/[noticeId], and never sees where a
 * file is kept.
 */

/** One row of family_notice_items(), as the database answers it. */
export type FamilyNoticeItemRow = {
  notice_id: string;
  school_id: string;
  student_id: string;
  title: string;
  due_on: string | null;
  withdrawn: boolean;
  issue_id: string | null;
  issue_number: string | null;
  issue_title: string | null;
  issue_path: string | null;
  families_sign: number | null;
  copy_id: string | null;
  signatures_done: number;
  copy_path: string | null;
  copy_completed_at: string | null;
  asks_file: string | null;
  file_given_at: string | null;
  done_at: string | null;
};

/** What a notice asks of the family for one child, for the page. */
export type FamilyCarry = {
  studentId: string;
  /** The issued document it carries, to read and download. */
  document: { issueId: string; number: string; title: string } | null;
  /** "Each family signs this": one signature or two, how many are in, and when the signed copy was finished. */
  sign: { needed: 1 | 2; done: number; copyId: string | null; completedAt: string | null } | null;
  /** The file the family is asked to upload, and when they last gave one. */
  asksFile: string | null;
  fileGivenAt: string | null;
};

/** Where a family's signature on a notice stands for one child. */
export type FamilySignState = "open" | "finishing" | "complete" | "closed";

/**
 * open: a signature is still to give; finishing: every signature is in but the
 * copy wasn't finished (a failed last step, which Finish tries again);
 * complete: the signed copy is finished; closed: the notice was withdrawn,
 * or its sender closed it after its deadline (should-have a46) before every
 * signature was in. A family whose signatures were all in when the notice was
 * closed has already answered, so its copy is still finished ("finishing"):
 * closing keeps the answers already in.
 */
export function signState(c: Pick<FamilyCarry, "sign">, withdrawn: boolean, closed = false): FamilySignState | null {
  if (!c.sign) return null;
  if (c.sign.completedAt) return "complete";
  if (withdrawn) return "closed";
  if (c.sign.done >= c.sign.needed) return "finishing";
  return closed ? "closed" : "open";
}

/** The rows of one notice, child by child, in the order the database gave them. */
export function familyCarries(rows: readonly FamilyNoticeItemRow[], noticeId: string): FamilyCarry[] {
  const id = noticeId.toLowerCase();
  return rows
    .filter((r) => r.notice_id.toLowerCase() === id)
    .map((r) => ({
      studentId: r.student_id,
      document: r.issue_id && r.issue_number && r.issue_title ? { issueId: r.issue_id, number: r.issue_number, title: r.issue_title } : null,
      sign:
        r.families_sign === 1 || r.families_sign === 2
          ? { needed: r.families_sign, done: r.signatures_done, copyId: r.copy_id, completedAt: r.copy_completed_at }
          : null,
      asksFile: r.asks_file,
      fileGivenAt: r.file_given_at,
    }));
}
