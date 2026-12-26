/**
 * Reads the certificates families asked for, for the office
 * (certificate_requests_for_office(), migration 20261223100000, which answers
 * whoever admits children and nobody else). A failed read throws (readData).
 *
 * Server-only.
 */

import { can } from "@/lib/permissions/check";
import { isAdminRole } from "@/lib/roles";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { OfficeCertificateRequest, RequestDocumentState } from "./certificate-requests";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

/** The school's open requests, the oldest first; or every one of a child's, open and closed. */
export async function readCertificateRequests(reader: Reader, studentId: string | null = null): Promise<OfficeCertificateRequest[]> {
  const rows = readData(await reader.supabase.rpc("certificate_requests_for_office", { p_school: reader.schoolId, p_student: studentId })) ?? [];
  return rows.map((r) => ({
    id: r.id,
    studentId: r.student_id,
    childName: r.child_name,
    certificate: r.certificate,
    purpose: r.purpose,
    askedByName: r.asked_by_name,
    askedAt: r.asked_at,
    documentId: r.document_id,
    documentState: r.document_state as RequestDocumentState,
    documentOpens: r.document_opens,
    madeByName: r.made_by_name,
    takenBackAt: r.taken_back_at,
    closedAt: r.closed_at,
    closedByName: r.closed_by_name,
    outcome: r.outcome as OfficeCertificateRequest["outcome"],
    reply: r.reply,
  }));
}

/**
 * The open requests "Waiting for you" puts to this person. Whoever admits
 * children by their own place (`own`, ownCodes()) is asked about each one they
 * read. The admin is not asked to do the office's work (#1025), so an admin
 * without it is asked only about those nobody in the Office can answer, being
 * their own family's or the Office being empty (#1844); which those are is the
 * database's answer (certificate_requests_only_the_admin_can_answer(),
 * migration 20261226130000).
 */
export async function readCertificateRequestsWaiting(actor: Reader & Pick<StaffActor, "role">, own: readonly string[]): Promise<OfficeCertificateRequest[]> {
  if (can({ codes: own }, "pupils.admit")) return readCertificateRequests(actor);
  if (!isAdminRole(actor.role)) return [];
  const mine = new Set(readData(await actor.supabase.rpc("certificate_requests_only_the_admin_can_answer", { p_school: actor.schoolId })) ?? []);
  return mine.size === 0 ? [] : (await readCertificateRequests(actor)).filter((r) => mine.has(r.id));
}
