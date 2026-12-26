/**
 * Reads the certificates families asked for, for the office
 * (certificate_requests_for_office(), migration 20261223100000, which answers
 * whoever admits children and nobody else). A failed read throws (readData).
 *
 * Server-only.
 */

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
