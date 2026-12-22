/**
 * A student list read again from the file its case keeps whole
 * (docs/adapting-plan.md, section 5.2, step 2, and section 5.5). Its reading
 * keeps how the list was read and a fingerprint of its records, never a
 * second copy of every child (./list-proposals.ts), so the records are made
 * again with the same answers wherever they are needed: when the Rahat team
 * downloads them (app/api/team/readings) and when the plan is applied
 * (./apply-lists-db.ts). They are handed on only when they carry the kept
 * fingerprint: what goes further is what the team checked, or nothing.
 */

import { createHash } from "node:crypto";
import { proposeRequest } from "./case-reading";
import type { StudentListProposal } from "./list-proposals";
import { readList } from "./propose";

/** The list's one file, as the case recorded it. */
export type ListFile = { content_type: string; sha256: string };

/**
 * The records as the import format's files, with the phones and emails on
 * the list that nobody is known by (./student-list.ts), or why not: the stored file no
 * longer carries the fingerprint the case recorded, it could not be read, or
 * it reads differently now. `reason` is for the log, never for a person.
 */
export type ListAgain = { ok: true; files: Record<string, string>; sharedContacts: string[] } | { ok: false; why: "fileChanged" | "failed" | "changed"; reason: string };

export async function readStudentListAgain(proposal: StudentListProposal, file: ListFile, bytes: Buffer): Promise<ListAgain> {
  if (createHash("sha256").update(bytes).digest("hex") !== file.sha256) return { ok: false, why: "fileChanged", reason: "the stored file's fingerprint differs" };
  const request = proposeRequest({ reader: "student_list", session: proposal.session, answers: proposal.answers }, [{ contentType: file.content_type, bytes }]);
  if (request.reader !== "student_list") return { ok: false, why: "failed", reason: "not a student list's request" };
  const read = await readList(request);
  if (!read.ok || read.proposal.kind !== "student_list") return { ok: false, why: "changed", reason: read.ok ? "not a student list" : read.reason };
  if (read.proposal.fingerprint !== proposal.fingerprint) return { ok: false, why: "changed", reason: "the records' fingerprint differs" };
  return { ok: true, files: read.files, sharedContacts: read.sharedContacts };
}
