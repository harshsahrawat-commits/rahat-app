/**
 * Reads the certificates families asked for, for the office
 * (certificate_requests_for_office(), migration 20261223100000, which answers
 * whoever admits children and nobody else). A failed read throws (readData).
 *
 * Someone in the office who is also a parent never reads their own family's
 * request here: they asked on the parent side, and the admin or a colleague
 * answers it, as with their family's questions (#934, #1595). The admin, who
 * can do anything inside the school, still reads their own. Every list, the
 * child's page and the actions read through this one function, so it holds
 * for all of them; the database's own functions still allow it (#1825).
 *
 * Server-only.
 */

import { isAdminRole } from "@/lib/roles";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { OfficeCertificateRequest, RequestDocumentState } from "./certificate-requests";

type Reader = Pick<StaffActor, "supabase" | "schoolId" | "role">;

/** The school's open requests, the oldest first; or every one of a child's, open and closed; without those about the person's own children, unless the person is the admin. */
export async function readCertificateRequests(reader: Reader, studentId: string | null = null): Promise<OfficeCertificateRequest[]> {
  const rows = readData(await reader.supabase.rpc("certificate_requests_for_office", { p_school: reader.schoolId, p_student: studentId })) ?? [];
  if (rows.length === 0) return [];
  const own = isAdminRole(reader.role) ? new Set<string>() : new Set((readData(await reader.supabase.rpc("parent_children_display")) ?? []).map((c) => c.student_id));
  return rows.filter((r) => !own.has(r.student_id)).map((r) => ({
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
