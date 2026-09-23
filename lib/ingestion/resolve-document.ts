import { createClient } from "@/lib/supabase/server";
import { actorForAction } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import {
  assembleResolution,
  normalizeAdmissionNo,
  type ResolutionOutcome,
} from "@/lib/ingestion/resolution";
import {
  isExtractableIdentityType,
  type ExtractedField,
  type FieldsPayload,
} from "@/lib/ingestion/fields";
import type { Json } from "@/lib/supabase/database.types";

export type ResolveDocumentResult =
  | {
      ok: true;
      alreadyDone?: boolean;
      skipped?: "not-an-identity-form";
      outcome?: ResolutionOutcome;
    }
  | { ok: false; reason: "not-ready" | "not-found" | "resolve-failed" }
  | { ok: false; error: string };

/**
 * Tier-1 resolution — the I/O half. Reads a staged identity form's extracted
 * admission number, finds which existing students it could belong to, and
 * writes the resolution.v1 note to `documents.resolved_links` — the INPUT the
 * triage engine consumes (ADR 0012). Resolution itself never merges anything:
 * no student row is created or touched here, no `document_links` edge is
 * written. That is the commit's job, fired by TRIAGE when the match is
 * corroborated and the capturer's own authority covers it, and routed to a
 * person the moment anything is in doubt (the old always-human gate is
 * superseded; contradictions still always reach a human).
 *
 * Re-runnable by design (fork a): each run overwrites the note with a fresh
 * answer, so a re-triggered chain always triages today's truth. The write is
 * conditional on the document still being 'staged' (fork e): once the doc is
 * committed or rejected, nothing rewrites the note.
 */
export async function resolveDocument(documentId: string): Promise<ResolveDocumentResult> {
  const actor = await actorForAction({ signInAgain: "Please sign in again." });
  if (!actor.ok) return actor;

  const supabase = await createClient();

  // The caller's RLS read is the membership proof: a doc outside their school
  // comes back null here, and everything below runs under the same session.
  const { data: doc } = await supabase
    .from("documents")
    .select("id, doc_type, extraction_status, extraction")
    .eq("id", documentId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();

  if (!doc) return { ok: false, reason: "not-found" };

  // State machine: resolution enriches a 'staged' draft only.
  //  - pending/extracted → no typed fields yet; nothing to resolve against.
  //  - committed/rejected/reviewed → the pipeline (or the clerk) has
  //    concluded; a calm no-op. ('reviewed' is written only by the office's
  //    "Keep it on file", for a document that is not a form: keepOnFile in
  //    app/actions/verification.ts, issue #107.)
  if (doc.extraction_status === "pending" || doc.extraction_status === "extracted") {
    return { ok: false, reason: "not-ready" };
  }
  if (doc.extraction_status !== "staged") return { ok: true, alreadyDone: true };

  // Only identity-bearing forms carry a Tier-1 key; an 'other' document's
  // review flow has no student matching in it.
  if (!isExtractableIdentityType(doc.doc_type)) {
    return { ok: true, skipped: "not-an-identity-form" };
  }

  const fieldsPayload = (doc.extraction as unknown as { fields?: FieldsPayload } | null)
    ?.fields;
  const admissionField: ExtractedField | null =
    fieldsPayload?.fields?.admission_no ?? null;

  // Fork (d): the students lookup runs SCHOOL-WIDE — an admission number that
  // is unique across the school (school policy) searched in one division
  // manufactures duplicate children on a false "no match". Since ADR 0011,
  // student identity reads are school-wide for staff, so the CALLER's own
  // session sees the whole register: no privileged client anywhere in this
  // path. Archived students still match — a re-admitted child should link to
  // their old record, not spawn a duplicate.
  // PostgREST caps a single response at db-max-rows (1000 by default) and
  // truncates SILENTLY — and a truncated list here turns a real student into
  // a false "no match", the exact duplicate-manufacturing failure this lookup
  // exists to prevent. Page in stable id order; Indian schools routinely exceed
  // 1000 students.
  // Termination is CAP-AGNOSTIC: the cursor advances by the rows actually
  // RECEIVED and the loop stops only on an EMPTY page. Stopping at the first
  // page shorter than PAGE_SIZE would assume the server's cap is at least
  // PAGE_SIZE — set it lower and every page reads as "short", so the loop would
  // stop at the first one and hand this lookup a truncated register again. One
  // extra round trip at the boundary buys correctness under any cap.
  const PAGE_SIZE = 1000;
  let students: { id: string; admission_no: string | null }[] = [];
  if (normalizeAdmissionNo(admissionField?.value ?? null) !== null) {
    for (let from = 0; ; ) {
      const { data, error } = await supabase
        .from("students")
        .select("id, admission_no")
        .eq("school_id", actor.schoolId)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) {
        console.error("[resolve-document] students lookup failed:", error);
        return { ok: false, reason: "resolve-failed" };
      }
      if (!data || data.length === 0) break;
      students = students.concat(data);
      from += data.length;
    }
  }

  const payload = assembleResolution({
    field: admissionField,
    students,
    resolvedAt: new Date().toISOString(),
  });

  // Conditional on 'staged': zero rows means review advanced the doc
  // meanwhile → their decision stands, no note, no event.
  const { data: updated, error: upError } = await supabase
    .from("documents")
    .update({ resolved_links: payload as unknown as Json })
    .eq("id", documentId)
    .eq("school_id", actor.schoolId)
    .eq("extraction_status", "staged")
    .select("id");

  if (upError) {
    console.error("[resolve-document] resolved_links write failed:", upError);
    return { ok: false, reason: "resolve-failed" };
  }
  if (!updated || updated.length === 0) return { ok: true, alreadyDone: true };

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document",
    entityId: documentId,
    action: "document.resolution_recorded",
    sourceDocumentId: documentId,
    // Non-PII only — the admission number itself never enters the ledger.
    payload: {
      tier: "admission_no_exact",
      outcome: payload.outcome,
      candidate_count: payload.candidates.length,
      key_grounded: payload.key?.grounded ?? false,
    },
  });

  return { ok: true, outcome: payload.outcome };
}
