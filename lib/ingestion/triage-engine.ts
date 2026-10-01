import { createClient } from "@/lib/supabase/server";
import { actorForAction } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import { istToday } from "@/lib/dates";
import {
  FIELD_KEYS,
  isExtractableIdentityType,
  type ExtractedField,
  type FieldKey,
  type FieldsPayload,
} from "@/lib/ingestion/fields";
import { normalizeAdmissionNo, type ResolutionPayload } from "@/lib/ingestion/resolution";
import { pageRotate, type OcrPayload } from "@/lib/ingestion/ocr";
import { verifyCropFidelity } from "@/lib/ingestion/crop-fidelity";
import {
  triageDocument,
  type Doubt,
  type DoubtReason,
  type TriageCandidate,
  type TriageDecision,
} from "@/lib/ingestion/triage";
import type { Json } from "@/lib/supabase/database.types";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type TriageRunResult =
  | {
      ok: true;
      outcome: "committed" | "attached" | "queued";
      studentId?: string;
      taskCount?: number;
    }
  | { ok: true; skipped: "not-an-identity-form" | "already-done" | "not-ready" }
  | { ok: false; reason: "not-found" | "triage-failed" }
  | { ok: false; error: string };

/**
 * The triage engine — the I/O half around the pure policy (ADR 0012). Runs
 * server-side right after Tier-1 resolution, under the CAPTURER's own session
 * (the capturer-authority rule: the commit is theirs or it is nobody's):
 *
 *   read the staged doc → derive the capturer's authority → hydrate the
 *   resolution candidates → triageDocument() → execute the decision:
 *     auto_commit_new / auto_attach → the atomic commit function (one
 *       transaction, SECURITY INVOKER, idempotent);
 *     exception → one verification_tasks row per doubt, routed (7b).
 *
 * Re-runnable by design: the commit is idempotent (staged→committed gate),
 * task writes dedupe against the doc's open tasks, and a failed run leaves the
 * document 'staged' for the next resolve→triage pass. A failure here never
 * un-saves anything — the document and its extraction are already on file.
 */
export async function runTriage(documentId: string): Promise<TriageRunResult> {
  const actor = await actorForAction();
  if (!actor.ok) return actor;
  const schoolId = actor.schoolId;

  const supabase = await createClient();

  // Caller-RLS read is the membership fence, as everywhere in this pipeline.
  const { data: doc } = await supabase
    .from("documents")
    .select("id, doc_type, extraction_status, extraction, resolved_links, storage_path, mime")
    .eq("id", documentId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (!doc) return { ok: false, reason: "not-found" };
  if (doc.extraction_status === "pending" || doc.extraction_status === "extracted") {
    return { ok: true, skipped: "not-ready" };
  }
  if (doc.extraction_status !== "staged") return { ok: true, skipped: "already-done" };
  if (!isExtractableIdentityType(doc.doc_type)) {
    return { ok: true, skipped: "not-an-identity-form" };
  }

  const fieldsPayload = (doc.extraction as unknown as { fields?: FieldsPayload } | null)
    ?.fields;
  const fields = fieldsPayload?.fields ?? null;
  const resolution = (doc.resolved_links as unknown as ResolutionPayload | null) ?? null;
  if (!fields || resolution?.schema !== "resolution.v1") {
    return { ok: true, skipped: "not-ready" };
  }

  // The capturer's divisions — a SET derived from what they hold today: the
  // teaching groups they teach and the Sections they are Class teacher of
  // (step 5a; the same rule as the database's in_division()).
  const divisions = await staffDivisions(supabase, schoolId, actor.staffId);
  if (divisions === null) return { ok: false, reason: "triage-failed" };

  // Hydrate resolution candidates with the fields corroboration compares —
  // school-wide staff read (ADR 0011) under the caller's own session.
  const candidateIds = resolution.candidates.map((c) => c.student_id);
  let candidates: TriageCandidate[] = [];
  if (candidateIds.length > 0) {
    const { data, error } = await supabase
      .from("students")
      .select("id, full_name, date_of_birth, admission_no, father_name, mother_name, division")
      .eq("school_id", schoolId)
      .in("id", candidateIds);
    if (error) {
      console.error("[triage-engine] candidate hydration failed:", error);
      return { ok: false, reason: "triage-failed" };
    }
    candidates = (data ?? []).map((s) => ({ student_id: s.id, ...s }));
  }

  const decision = triageDocument({
    fields,
    resolution,
    candidates,
    capturer: { role: actor.role, divisions },
  });

  if (decision.action === "exception") {
    return writeExceptionTasks(supabase, {
      schoolId,
      staffId: actor.staffId,
      documentId,
      resolution,
      doubts: decision.doubts,
      routeTarget: decision.routeTarget,
    });
  }

  // The measured rotation of EVERY page a field was read from (Phase D), from
  // the same extraction blob we already loaded, for the post-commit crop
  // fidelity check. One entry per distinct page, so a multi-page form whose
  // sheets were photographed at different angles orients each crop to its own
  // page; a legacy payload without a rotate resolves to 0 for every page.
  const ocr = (doc.extraction as unknown as { ocr?: OcrPayload } | null)?.ocr ?? null;
  const pageRotations: Record<number, 0 | 90 | 180 | 270> = {};
  for (const key of FIELD_KEYS) {
    const page = fields[key]?.source_region?.page;
    if (page != null && pageRotations[page] === undefined) {
      pageRotations[page] = pageRotate(ocr, page);
    }
  }

  return executeCommit(supabase, {
    schoolId,
    staffId: actor.staffId,
    documentId,
    fields,
    decision,
    resolution,
    storagePath: doc.storage_path,
    mime: doc.mime,
    pageRotations,
  });
}

/** The halves of the hidden primary/secondary split a staff member holds
 * TODAY (the day in India): the Sections of the open teaching groups they
 * teach, and the Sections they are Class teacher or co-class teacher of. The
 * same rule as the database's in_division() (migration 20261001120000), so a
 * teacher's capture authority matches what the database lets them write.
 * Returns null on a query error — triage must not guess authority. */
export async function staffDivisions(
  supabase: ServerSupabase,
  schoolId: string,
  staffId: string,
): Promise<string[] | null> {
  const t = istToday();
  const today = `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;
  const currentToday = `valid_to.is.null,valid_to.gte.${today}`;
  const [teaching, responsibilities] = await Promise.all([
    supabase
      .from("teaching_assignments")
      .select("teaching_groups!inner(closed_on, teaching_group_sections(sections(division)))")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .lte("valid_from", today)
      .or(currentToday),
    supabase
      .from("responsibility_assignments")
      .select("sections!inner(division)")
      .eq("school_id", schoolId)
      .eq("staff_id", staffId)
      .in("code", ["class_teacher", "co_class_teacher"])
      .lte("valid_from", today)
      .or(currentToday),
  ]);
  if (teaching.error || responsibilities.error) {
    console.error("[triage-engine] who-teaches-what lookup failed:", teaching.error ?? responsibilities.error);
    return null;
  }
  const divisions = new Set<string>();
  for (const row of teaching.data ?? []) {
    const group = row.teaching_groups;
    // A group counts until the day it closes, as in_division() counts it.
    if (!group || (group.closed_on !== null && group.closed_on < today)) continue;
    for (const gs of group.teaching_group_sections ?? []) {
      if (gs.sections?.division) divisions.add(gs.sections.division);
    }
  }
  for (const row of responsibilities.data ?? []) {
    if (row.sections?.division) divisions.add(row.sections.division);
  }
  return [...divisions];
}

/** The jsonb the commit function consumes: every GROUNDED non-null extracted
 * value with its provenance, sourced 'document' and stamped 'unconfirmed'
 * (invariant 7a — the pipeline never mints a confirmed value).
 *
 * Ungrounded values are NEVER promoted to the golden record. A Phase-B commit
 * can carry an ungrounded non-key residual (a parent name the model could not
 * trace to its cited tokens); that value stays in the draft
 * (`documents.extraction.fields`) and its field-level residual clerk task —
 * written before this commit — captures the human follow-up, until a person
 * confirms it. It is deliberately NOT sent here: `commit_document_identity`
 * (migration 20260706140000) raises `ungrounded_commit` for any document-sourced
 * value with `grounded != true` — the wall's last line so only grounded or
 * human-entered values reach a child's record. This mirrors triage: a grounded
 * field commits; an ungrounded non-key field commits the RECORD (via its
 * grounded siblings) and routes only that one field. */
function commitFields(fields: Record<FieldKey, ExtractedField>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of FIELD_KEYS) {
    const f = fields[key];
    if (!f || f.value === null || f.grounded !== true) continue;
    out[key] = {
      value: f.value,
      confidence: f.confidence,
      grounded: f.grounded,
      source: "document",
      status: "unconfirmed",
      source_region: f.source_region,
    };
  }
  return out;
}

/** Raise messages from the commit function → the shared doubt vocabulary.
 * Anything unmapped is treated as transient (the doc stays 'staged' and the
 * next resolve→triage pass retries) rather than spamming the clerk queue. */
function doubtFromCommitError(message: string): DoubtReason | null {
  if (/register_conflict/i.test(message)) return "register_conflict";
  if (/stale_resolution|not_found/i.test(message)) return "stale_resolution";
  if (/row-level security|not_member/i.test(message)) return "out_of_authority";
  // Defense in depth. After the commitFields grounded-only guard no ungrounded
  // value is ever sent to the commit function, so this belt MUST NEVER fire in
  // normal operation. Kept as a safety net: if a future regression sends one,
  // the wall's `ungrounded_commit` raise routes the form calmly as a field-level
  // ungrounded doubt instead of triage-failing the whole run.
  if (/ungrounded_commit/i.test(message)) return "ungrounded_field";
  return null;
}

type TaskInsertRow = {
  school_id: string;
  document_id: string;
  student_id: string | null;
  field: FieldKey | null;
  reason: DoubtReason;
  route_target: "clerk";
  created_by: string;
  // The column is never empty (it defaults to {}), so the generated insert
  // type refuses a bare null.
  details: Exclude<Json, null>;
};

/** Shape one verification_tasks row from a doubt — the SAME non-PII details
 * payload for both the exception path and the residual-commit path (the queue
 * reads the doubted values from the document under the reader's own RLS, never
 * from a copy here). `studentId` is the caller's pin: the exception path pins a
 * single-candidate doubt to that student; the residual path pins to the attach
 * target (or null for a new student, back-filled after the commit creates it). */
function buildTaskRow(
  base: {
    schoolId: string;
    documentId: string;
    staffId: string;
    resolution: ResolutionPayload;
    routeTarget: "clerk";
  },
  doubt: Doubt,
  studentId: string | null,
): TaskInsertRow {
  const details: Record<string, unknown> = {
    resolution_outcome: base.resolution.outcome,
    key_grounded: base.resolution.key?.grounded ?? null,
    key_confidence: base.resolution.key?.confidence ?? null,
  };
  // Only pin the candidate array when there IS one. An EMPTY array is not
  // nullish, so the tasks-page hydration fallback (`details.candidate_student_ids
  // ?? student_id`, in review-items.ts / tasks/page.tsx) would read the empty
  // array and SHADOW the pinned student_id — losing the student link on every
  // residual task. Omitting the key entirely (the crop-fidelity precedent, whose
  // details carry no candidate array) lets that fallback reach student_id.
  if (doubt.candidateStudentIds.length > 0) {
    details.candidate_student_ids = doubt.candidateStudentIds;
  }
  return {
    school_id: base.schoolId,
    document_id: base.documentId,
    student_id: studentId,
    field: doubt.field,
    reason: doubt.reason,
    route_target: base.routeTarget,
    created_by: base.staffId,
    details: details as Exclude<Json, null>,
  };
}

/**
 * Read the document's open tasks, drop any row whose `reason|field` is already
 * queued, then insert the rest ONE STATEMENT AT A TIME. A 23505 on an individual
 * row means "that specific doubt is already queued": skip it and keep going; any
 * other error fails the run. One-per-statement, not a batch, because the
 * partial-unique open-doubt index means a concurrent run that already queued a
 * SUBSET of these doubts would abort a single batch insert wholesale — silently
 * dropping the genuinely-new doubts while the 23505 still read as success
 * (invariant 7b broken in exactly the race the index exists to handle).
 *
 * Returns the count inserted, or null on a hard read/insert failure. Shared by
 * the exception path and the residual-commit path so both dedupe identically
 * against the same open-tasks fence.
 */
async function insertDedupedTasks(
  supabase: ServerSupabase,
  schoolId: string,
  documentId: string,
  rows: TaskInsertRow[],
): Promise<number | null> {
  // Dedupe against the doc's open tasks so a re-run (or a chain retry) never
  // stacks duplicate doubts in the clerk's queue.
  const { data: existing, error: readError } = await supabase
    .from("verification_tasks")
    .select("reason, field")
    .eq("school_id", schoolId)
    .eq("document_id", documentId)
    .eq("status", "open");
  if (readError) {
    console.error("[triage-engine] open-tasks read failed:", readError);
    return null;
  }

  const seen = new Set((existing ?? []).map((t) => `${t.reason}|${t.field ?? ""}`));
  const fresh = rows.filter((r) => !seen.has(`${r.reason}|${r.field ?? ""}`));

  let insertedCount = 0;
  for (const row of fresh) {
    const { error: insertError } = await supabase.from("verification_tasks").insert([row]);
    if (insertError) {
      if (insertError.code === "23505") continue;
      console.error("[triage-engine] task insert failed:", insertError);
      return null;
    }
    insertedCount++;
  }
  return insertedCount;
}

async function executeCommit(
  supabase: ServerSupabase,
  input: {
    schoolId: string;
    staffId: string;
    documentId: string;
    fields: Record<FieldKey, ExtractedField>;
    decision: Extract<TriageDecision, { action: "auto_commit_new" | "auto_attach" }>;
    resolution: ResolutionPayload;
    storagePath: string;
    mime: string | null;
    pageRotations: Record<number, 0 | 90 | 180 | 270>;
  },
): Promise<TriageRunResult> {
  const { decision } = input;
  const attach = decision.action === "auto_attach";
  // The NON-blocking residuals a Phase-B commit carries: ungrounded non-key
  // values that commit (marked unconfirmed) with a field-level clerk task.
  const residuals = decision.doubts;

  // Residual field tasks are written BEFORE the commit — a routed doubt must
  // never be droppable by a commit that then fails (invariant 7b). Each is
  // pinned to the attach target now; a new student doesn't exist yet, so its
  // tasks carry a null student_id, back-filled after the commit creates it.
  let residualTaskCount = 0;
  if (residuals.length > 0) {
    const rows = residuals.map((d) =>
      buildTaskRow(
        {
          schoolId: input.schoolId,
          documentId: input.documentId,
          staffId: input.staffId,
          resolution: input.resolution,
          routeTarget: "clerk",
        },
        d,
        attach ? decision.studentId : null,
      ),
    );
    const inserted = await insertDedupedTasks(supabase, input.schoolId, input.documentId, rows);
    if (inserted === null) return { ok: false, reason: "triage-failed" };
    residualTaskCount = inserted;
  }

  // The generated Args type can't express SQL nullability of function
  // parameters — attach passes a null division, new passes a null student, the
  // automatic path never names a Class (the office places the child later;
  // ADR 0012, #77), and a no-key commit passes a null normalized number. All
  // legal in SQL.
  const { data, error } = await supabase.rpc("commit_document_identity", {
    p_school_id: input.schoolId,
    p_document_id: input.documentId,
    // Deterministic per document: a retried chain re-commits with the same key
    // and lands on the idempotent no-op.
    p_commit_key: input.documentId,
    p_mode: attach ? "attach" : "new",
    p_student_id: (attach ? decision.studentId : null) as string,
    p_class_level_id: null as unknown as string,
    p_division: (attach ? null : decision.division) as string,
    p_fields: commitFields(input.fields) as Json,
    p_admission_normalized: normalizeAdmissionNo(input.fields.admission_no.value) as string,
  });

  if (error) {
    const reason = doubtFromCommitError(error.message ?? "");
    if (!reason) {
      console.error("[triage-engine] commit failed:", error);
      return { ok: false, reason: "triage-failed" };
    }
    // The wall refused the commit — that refusal IS a doubt; route it (7b). Any
    // pre-written residual tasks stay open on the still-staged doc: the
    // exception path dedupes on reason|field, so nothing here duplicates them,
    // and the doubts stay visible either way.
    const doubt: Doubt = {
      reason,
      field: reason === "register_conflict" ? "admission_no" : null,
      candidateStudentIds: attach ? [decision.studentId] : [],
    };
    return writeExceptionTasks(supabase, {
      schoolId: input.schoolId,
      staffId: input.staffId,
      documentId: input.documentId,
      resolution: input.resolution,
      doubts: [doubt],
      routeTarget: "clerk",
    });
  }

  const result = (data ?? {}) as {
    outcome?: string;
    student_id?: string;
    created?: boolean;
  };
  if (result.outcome === "already_committed" || result.outcome === "not_staged") {
    return { ok: true, skipped: "already-done" };
  }
  if (result.outcome !== "committed") {
    console.error("[triage-engine] unexpected commit outcome:", result);
    return { ok: false, reason: "triage-failed" };
  }

  // A new student didn't exist when its residual tasks were written, so they
  // carry a null student_id. The commit's link from the form to the child pins
  // them in the same transaction (the document_links_pin_tasks trigger,
  // migration 20261001120000), so a teacher's commit links them too (#110).

  // The provenance-fidelity SOFT check (plan 1.7): blind-re-read the crops
  // the committed values came from; a mismatch becomes a routed task, never
  // an un-commit. Watches the auto-path only — the clerk queue has human eyes.
  await verifyCropFidelity(supabase, {
    schoolId: input.schoolId,
    staffId: input.staffId,
    documentId: input.documentId,
    studentId: result.student_id ?? null,
    storagePath: input.storagePath,
    mime: input.mime,
    fields: input.fields,
    pageRotations: input.pageRotations,
  });

  // A commit that carried residual doubts gets ONE extra ledger line so the
  // committed-with-a-sticky-note decision is auditable — non-PII, counts and
  // reasons only. A fully clean commit emits nothing extra (today's behavior).
  if (residuals.length > 0) {
    await recordEvent(supabase, {
      schoolId: input.schoolId,
      actorId: input.staffId,
      entityType: "document",
      entityId: input.documentId,
      action: "document.triaged",
      sourceDocumentId: input.documentId,
      payload: {
        decision: "committed_with_residual_doubts",
        route_target: "clerk",
        doubt_count: residuals.length,
        new_task_count: residualTaskCount,
        reasons: [...new Set(residuals.map((d) => d.reason))],
      },
    });
  }

  return {
    ok: true,
    outcome: attach ? "attached" : "committed",
    studentId: result.student_id,
    // Omitted on a fully clean commit, so its return stays byte-identical to
    // today; present (even as 0 after a dedupe) when the form carried residuals.
    ...(residuals.length > 0 ? { taskCount: residualTaskCount } : {}),
  };
}

async function writeExceptionTasks(
  supabase: ServerSupabase,
  input: {
    schoolId: string;
    staffId: string;
    documentId: string;
    resolution: ResolutionPayload;
    doubts: Doubt[];
    routeTarget: "clerk";
  },
): Promise<TriageRunResult> {
  const rows = input.doubts.map((d) =>
    buildTaskRow(
      {
        schoolId: input.schoolId,
        documentId: input.documentId,
        staffId: input.staffId,
        resolution: input.resolution,
        routeTarget: input.routeTarget,
      },
      d,
      // A doubt about one specific existing student pins the task to them —
      // except stale_resolution, whose whole meaning is "that student changed
      // or vanished": pinning it would FK-fail against the vanished row and
      // turn the routed doubt into an unrouted failure.
      d.reason !== "stale_resolution" && d.candidateStudentIds.length === 1
        ? d.candidateStudentIds[0]!
        : null,
    ),
  );

  const insertedCount = await insertDedupedTasks(
    supabase,
    input.schoolId,
    input.documentId,
    rows,
  );
  if (insertedCount === null) return { ok: false, reason: "triage-failed" };

  await recordEvent(supabase, {
    schoolId: input.schoolId,
    actorId: input.staffId,
    entityType: "document",
    entityId: input.documentId,
    action: "document.triaged",
    sourceDocumentId: input.documentId,
    // Ingestion event: non-PII — reasons and counts, never values.
    payload: {
      decision: "exception",
      route_target: input.routeTarget,
      doubt_count: input.doubts.length,
      new_task_count: insertedCount,
      reasons: [...new Set(input.doubts.map((d) => d.reason))],
    },
  });

  return { ok: true, outcome: "queued", taskCount: insertedCount };
}
