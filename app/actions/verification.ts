"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { actorForAction, ownsStudent } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import {
  FIELD_KEYS,
  isExtractableIdentityType,
  isSchoolField,
  type ExtractedField,
  type FieldKey,
  type FieldsPayload,
} from "@/lib/ingestion/fields";
import { normalizeAdmissionNo } from "@/lib/ingestion/resolution";
import { isImplausible } from "@/lib/ingestion/triage";
import { resolveDocument } from "@/lib/ingestion/resolve-document";
import { runTriage } from "@/lib/ingestion/triage-engine";
import { extractDocument } from "@/lib/ingestion/extract";
import { extractFields } from "@/lib/ingestion/extract-fields";
import { unreadStage } from "@/lib/ingestion/unread";
import { createRateLimiter } from "@/lib/rate-limit";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";
import { fieldLabel } from "@/app/[school]/tasks/task-copy";
import type { Json } from "@/lib/supabase/database.types";

/**
 * The clerk's actions on the exceptions queue (parent program P1.5, ADR 0012).
 *
 * Everything here runs AS the clerk under their own session — the
 * capturer-authority rule again: the office role's school-wide authority is
 * what lets it resolve doubts other captures couldn't commit. The commit runs
 * through the SAME atomic function as auto-commit; the difference is WHO the
 * committed values are attributed to, which follows the locked
 * verification-ownership rule (founder, 2026-07-21):
 *
 *   "Only personal details of parents and students can be confirmed by the
 *    parents. Any values that sit at the intersection of Student and School
 *    should be sent to the clerk to review and confirm."
 *
 * So the clerk confirms the SCHOOL-assigned values only (`SCHOOL_FIELDS` in
 * lib/ingestion/fields.ts — the admission number today). A parent-verifiable
 * value the clerk types is human-entered but NOT verified: it waits for the
 * parent's own confirmation (Phase 2). Nothing else changes — the DB confirm
 * floor still verifies a 'confirmed' claim is attributed to the caller.
 */

const CLERK_ROLES = ["principal", "office"];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QueueActionResult =
  | { ok: true; studentId?: string; outcome?: string }
  | { ok: false; error: string };

type DocRow = {
  id: string;
  doc_type: string | null;
  extraction_status: string;
  extraction: unknown;
};

async function clerkAndDoc(
  documentId: string,
): Promise<
  | {
      ok: true;
      actor: { schoolId: string; staffId: string };
      supabase: Awaited<ReturnType<typeof createClient>>;
      doc: DocRow;
    }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const actor = await actorForAction({
    roles: CLERK_ROLES,
    notAllowed: "Only the office can do this.",
  });
  if (!actor.ok) return actor;

  const { data: doc } = await supabase
    .from("documents")
    .select("id, doc_type, extraction_status, extraction")
    .eq("id", documentId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (!doc) return { ok: false, error: "That document no longer exists." };

  return { ok: true, actor, supabase, doc };
}

/**
 * Close the document's open doubts under the clerk's name.
 *
 * `taskIds` is the caller's explicit list of doubts this act actually settled.
 * The commit path passes it because a doubt whose field was OMITTED from the
 * commit was NOT settled: the value isn't on the record and nobody vouched for
 * it, so closing it would drop both the value and the question silently
 * (invariant 7b). Those tasks stay open and surface in "committed forms to
 * double-check" — and in Phase 2 they are exactly the values the parent will be
 * asked to supply. Omit `taskIds` (the reject and crash-recovery paths) to
 * close every open doubt on the document, as before.
 *
 * `keepResidualDoubts` is for the sweeps that run on a document which has
 * ALREADY left 'staged'. An open `ungrounded_field` task on such a document can
 * only be a residual doubt a previous commit deliberately left open — so it
 * belongs to the same "still needs a human, or the parent" set as
 * `crop_mismatch`, and a stale retry must never sweep it closed. Rejecting a
 * document is different: setting the form aside genuinely settles everything.
 */
async function resolveOpenTasks(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: {
    schoolId: string;
    staffId: string;
    documentId: string;
    resolutionAction: "added" | "attached" | "rejected";
    taskIds?: string[];
    keepResidualDoubts?: boolean;
  },
): Promise<{ ok: true; count: number } | { ok: false }> {
  // Every open doubt is one this act did NOT settle — nothing to close, and an
  // unfiltered update here would close them all.
  if (input.taskIds !== undefined && input.taskIds.length === 0) {
    return { ok: true, count: 0 };
  }
  const update = supabase
    .from("verification_tasks")
    .update({
      status: "resolved",
      resolved_by: input.staffId,
      resolved_at: new Date().toISOString(),
      resolution_action: input.resolutionAction,
    })
    .eq("school_id", input.schoolId)
    .eq("document_id", input.documentId)
    .eq("status", "open")
    // A crop_mismatch is a post-commit, document-independent doubt: it must only
    // be closed via resolveReviewedTask (label 'reviewed'), never swept up by
    // this doc-level commit/reject/crash-recovery cleanup (which labels
    // 'added'/'attached'/'rejected'). A staged doc has no crop_mismatch anyway,
    // so this only guards the crash-recovery calls against a committed doc.
    .neq("reason", "crop_mismatch");
  // Same guard, one step further, for a document that already left 'staged':
  // an open ungrounded_field doubt there is one a previous commit deliberately
  // kept open (the only way it can exist on a committed document), so a stale
  // retry must leave it alone too.
  const scoped = input.keepResidualDoubts
    ? update.neq("reason", "ungrounded_field")
    : update;
  const { data, error } = await (
    input.taskIds !== undefined ? scoped.in("id", input.taskIds) : scoped
  ).select("id");
  // A silently-dropped update leaves the doubts open forever with no path to
  // close them (red-team #9). Propagate the failure so the caller can surface a
  // calm retry rather than reporting a false success.
  if (error) {
    console.error("[verification] task resolution failed:", error);
    return { ok: false };
  }
  const count = data?.length ?? 0;

  if (count > 0) {
    await recordEvent(supabase, {
      schoolId: input.schoolId,
      actorId: input.staffId,
      entityType: "verification_task",
      entityId: null,
      action: "verification_task.resolved",
      sourceDocumentId: input.documentId,
      // Non-PII: ids and counts only.
      payload: {
        document_id: input.documentId,
        task_count: count,
        resolution_action: input.resolutionAction,
      },
    });
  }
  return { ok: true, count };
}

/**
 * Commit a queued document from the exceptions queue — as a new student or an
 * attach to an existing one. `fixes` carries the clerk's corrections, keyed by
 * field (the admission number is always editable, doubted or not, so a misread
 * number can be corrected instead of dead-ending on a register conflict).
 *
 * Who a committed value is attributed to follows the locked
 * verification-ownership rule (see the module comment):
 *  - a SCHOOL field (`SCHOOL_FIELDS`) the clerk entered or reviewed → the
 *    clerk's own CONFIRMED claim: source 'staff', status 'confirmed';
 *  - a parent-verifiable field the clerk TYPED → source 'staff' (human-entered,
 *    so the wall's grounded-only belt lets it through) but status
 *    'unconfirmed': supplying a value is not verifying it, and only the parent
 *    can verify their own details;
 *  - a parent-verifiable field left untouched → the document read it was,
 *    unconfirmed — and OMITTED entirely when ungrounded, mirroring the
 *    auto-commit path's grounded-only rule (`commitFields` in triage-engine)
 *    and the DB's `ungrounded_commit` belt. An omitted field's doubt STAYS
 *    OPEN: the value isn't on the record, so the question isn't answered, and
 *    it resurfaces in "committed forms to double-check" (invariant 7b).
 */
export async function commitFromQueue(input: {
  documentId: string;
  mode: "new" | "attach";
  studentId?: string | null;
  /** For a new child: the Class they join (#84). The child is admitted into
   * it and listed "Not placed in a Section" until someone places them. */
  classLevelId?: string | null;
  fixes?: Partial<Record<FieldKey, string>>;
}): Promise<QueueActionResult> {
  const gate = await clerkAndDoc(input.documentId);
  if (!gate.ok) return gate;
  const { actor, supabase, doc } = gate;

  if (doc.extraction_status !== "staged") {
    // A retry after a crash between the RPC commit and task resolution lands
    // here (the document is already 'committed'): clean any still-open tasks so
    // the doubts don't strand. Best-effort — the "already handled" answer stands
    // regardless (red-team #9; Fix 3's committed-doc surfacing is the backstop).
    // The commit that DID land ran its own ownership rule, so this stale sweep
    // must not close the residual doubts it deliberately left open.
    await resolveOpenTasks(supabase, {
      schoolId: actor.schoolId,
      staffId: actor.staffId,
      documentId: input.documentId,
      resolutionAction: input.mode === "attach" ? "attached" : "added",
      keepResidualDoubts: true,
    });
    // The register moved on (this doc committed elsewhere) — revalidate so the
    // stale queue card clears rather than lingering on a red "already handled".
    revalidatePath("/[school]", "layout");
    return { ok: false, error: "That document was already handled." };
  }
  if (!isExtractableIdentityType(doc.doc_type)) {
    return { ok: false, error: "That document isn't an identity form." };
  }
  if (input.mode === "attach" && !input.studentId) {
    return { ok: false, error: "Pick the student to attach to." };
  }
  if (input.mode === "attach" && input.studentId) {
    // Ownership pre-check (the owns* convention): the attach target must be a
    // student of the active school — a friendly error before the commit
    // function's own stale-target raise.
    const target = await ownsStudent(supabase, actor.schoolId, input.studentId);
    if (!target) {
      return { ok: false, error: "That student no longer exists — take another look." };
    }
  }
  if (input.mode === "new" && !UUID_RE.test(input.classLevelId ?? "")) {
    const t = termsFor(await readSchoolSettings(supabase, actor.schoolId));
    return { ok: false, error: `Choose the ${t.Class} the child joins first.` };
  }

  const payload = (doc.extraction as { fields?: FieldsPayload } | null)?.fields;
  const extracted = payload?.fields;
  if (!extracted) return { ok: false, error: "That document has no readable details yet." };

  // Split the clerk's corrections three ways per field:
  //  - a new non-empty value → a reviewed fix (committed as the clerk's own
  //    confirmed claim below);
  //  - an EXPLICITLY emptied input → the field is cleared: omitted from the
  //    commit entirely, never resurrected from the original read. Deleting a
  //    wrong OCR value is the natural act; it must NOT store that exact value
  //    as human-verified (invariant 7a);
  //  - untouched (undefined) → falls through to the original extracted value.
  const fixes: Partial<Record<FieldKey, string>> = {};
  const cleared = new Set<FieldKey>();
  for (const key of FIELD_KEYS) {
    const raw = input.fixes?.[key];
    if (raw === undefined) continue;
    const value = raw.trim();
    if (value === "") {
      cleared.add(key);
      continue;
    }
    fixes[key] = value;
  }

  // Which fields did a person actually look at? The doubted ones (open
  // field-scoped tasks) and the fixed ones. On a SCHOOL field that makes the
  // value the clerk's own confirmed claim; on a parent-verifiable one it does
  // NOT — the parent is the only one who can confirm their own details.
  const { data: openTasks, error: tasksError } = await supabase
    .from("verification_tasks")
    .select("id, field")
    .eq("school_id", actor.schoolId)
    .eq("document_id", input.documentId)
    .eq("status", "open");
  if (tasksError) return { ok: false, error: "Couldn't load this. Try again in a moment." };
  const reviewed = new Set<string>([
    ...(openTasks ?? []).map((t) => t.field).filter((f): f is string => f !== null),
    ...Object.keys(fixes),
  ]);

  const p_fields: Record<string, unknown> = {};
  // Fields dropped from the commit because nobody vouched for them (untouched
  // AND ungrounded). Their doubts must NOT close — see resolveOpenTasks.
  const omitted = new Set<FieldKey>();
  for (const key of FIELD_KEYS) {
    if (cleared.has(key)) continue; // explicitly emptied → omit, never resurrect
    const original: ExtractedField | undefined = extracted[key];
    const value = fixes[key] ?? original?.value ?? null;
    if (value === null || value.trim() === "") continue;

    const typed = fixes[key] !== undefined;
    const grounded = original?.grounded ?? false;
    // The clerk confirms the SCHOOL's own values, never a parent's details.
    const clerkConfirms = isSchoolField(key) && reviewed.has(key);

    // Decide whether the value is stored at all BEFORE validating it: we don't
    // validate what we don't store. Untouched AND ungrounded means nobody
    // vouched for it and it couldn't be traced to the form — the same
    // grounded-only rule the auto-commit path follows, applied before the DB's
    // `ungrounded_commit` belt has to fire. Its doubt stays open below, so an
    // unreadable value is asked about again rather than dropped in silence.
    if (!clerkConfirms && !typed && !grounded) {
      omitted.add(key);
      continue;
    }

    // Validate EVERY value that IS entering the commit — a clerk's fix AND an
    // original read alike. An over-length OCR-junk name or a malformed original
    // DOB must not ride in unchecked (worse: as a CONFIRMED claim on a doubted
    // field). Name the field and stay format-agnostic — isImplausible rejects
    // both length AND content-format failures, so "too long" would be wrong
    // copy for a name that's all digits.
    if (isImplausible(key, value)) {
      return {
        ok: false,
        error:
          key === "date_of_birth"
            ? "Enter the date of birth as YYYY-MM-DD."
            : `Check the ${fieldLabel(key)} — it doesn't look right.`,
      };
    }

    const base = { value, grounded, source_region: original?.source_region ?? null };
    if (clerkConfirms) {
      // The school's own value, looked at by the office: the clerk's confirmed
      // claim. The DB stamps them as its verifier.
      p_fields[key] = { ...base, confidence: 1, source: "staff", status: "confirmed" };
    } else if (typed) {
      // A parent-verifiable value the clerk TYPED. 'staff' because a human
      // entered it (that is what the wall's grounded-only belt asks); still
      // 'unconfirmed' because only the parent can verify their own details.
      // Confidence 1 describes the TRANSCRIPTION (a person read the form and
      // typed it, so there is no OCR doubt left) — verification is the `status`
      // axis, and it says unconfirmed.
      p_fields[key] = { ...base, confidence: 1, source: "staff", status: "unconfirmed" };
    } else {
      // Untouched and traceable to the form: the document read it always was.
      p_fields[key] = {
        ...base,
        confidence: original?.confidence ?? 0,
        source: "document",
        status: "unconfirmed",
      };
    }
  }
  if (input.mode === "new" && !p_fields["full_name"]) {
    return { ok: false, error: "A student needs a name — fill it in first." };
  }

  // The doubts this commit actually settles: everything open on the document
  // EXCEPT the field-scoped doubts whose value was omitted above. Those stay
  // open — the value isn't on the record, so the question isn't answered.
  // Document-level doubts (no field) always settle: the commit IS the answer.
  const settledTaskIds = (openTasks ?? [])
    .filter((t) => t.field === null || !omitted.has(t.field as FieldKey))
    .map((t) => t.id);

  const admissionValue =
    (p_fields["admission_no"] as { value?: string } | undefined)?.value ?? null;

  const { data, error } = await supabase.rpc("commit_document_identity", {
    p_school_id: actor.schoolId,
    p_document_id: input.documentId,
    p_commit_key: input.documentId,
    p_mode: input.mode,
    p_student_id: (input.mode === "attach" ? input.studentId : null) as string,
    p_class_level_id: (input.mode === "new" ? input.classLevelId : null) as string,
    // The office always names a Class; only the automatic path passes a half.
    p_division: null as unknown as string,
    p_fields: p_fields as Json,
    p_admission_normalized: normalizeAdmissionNo(admissionValue) as string,
  });

  if (error) {
    const message = error.message ?? "";
    if (/register_conflict/i.test(message)) {
      return { ok: false, error: "That admission number is already on the register." };
    }
    if (/stale_resolution/i.test(message)) {
      return { ok: false, error: "That student no longer exists — take another look." };
    }
    // `not_found` is raised about the DOCUMENT ("no such document in this
    // school"), not the student — say so, or the clerk goes hunting for a
    // student that was never the problem.
    if (/not_found/i.test(message)) {
      return { ok: false, error: "That document no longer exists." };
    }
    // Every OTHER raise the commit function can make used to land on the generic
    // "try again" below — but none of them is fixed by trying again, so the
    // clerk was left tapping a button that could never succeed. Each one now
    // says what to actually do. (`ungrounded_commit` names its field in the
    // raise, so we can point straight at it; it is reachable only through an
    // upstream bug today, and is mapped defensively regardless.)
    const ungroundedField = message.match(/ungrounded_commit: field (\w+)/i);
    if (ungroundedField) {
      return {
        ok: false,
        error: `Check the ${fieldLabel(ungroundedField[1])} — retype it from the form, or clear it, then save.`,
      };
    }
    if (/ungrounded_commit/i.test(message)) {
      return {
        ok: false,
        error: "Check the flagged value — retype it from the form, or clear it, then save.",
      };
    }
    if (/missing_name/i.test(message)) {
      return { ok: false, error: "A student needs a name — fill it in first." };
    }
    if (/missing_class|unknown_class/i.test(message)) {
      const t = termsFor(await readSchoolSettings(supabase, actor.schoolId));
      return { ok: false, error: `Choose the ${t.Class} the child joins first.` };
    }
    if (/invalid_mode|invalid_fields/i.test(message)) {
      return { ok: false, error: "Something's off with this form. Refresh the page and try again." };
    }
    if (/not_member/i.test(message)) {
      return { ok: false, error: "Sign in again." };
    }
    console.error("[verification] queue commit failed:", error);
    return { ok: false, error: "Couldn't save. Try again in a moment." };
  }

  const result = (data ?? {}) as { outcome?: string; student_id?: string };
  if (result.outcome === "not_staged" || result.outcome === "already_committed") {
    // The RPC no-op'd on an already-committed document — a retry after a crash,
    // or the clerk pressing the button twice. Clean any tasks the crash left
    // open (best-effort) so they don't strand — but only the ones this attempt
    // settles, or the retry would close the very doubts the successful commit
    // deliberately left open. Both guards apply: this attempt's own settled
    // list (precise — it catches a doubt of any reason on an omitted field),
    // and the residual-doubt exclusion (robust — it holds even if the commit
    // that actually landed saw a different extraction than this attempt did).
    await resolveOpenTasks(supabase, {
      schoolId: actor.schoolId,
      staffId: actor.staffId,
      documentId: input.documentId,
      resolutionAction: input.mode === "attach" ? "attached" : "added",
      taskIds: settledTaskIds,
      keepResidualDoubts: true,
    });
    // The doc committed already — revalidate so the stale card clears.
    revalidatePath("/[school]", "layout");
    return { ok: false, error: "That document was already handled." };
  }

  // Pin the surviving doubts to the student this commit landed on. A doubt
  // triage wrote before the student existed carries a null student_id (and no
  // candidates), so without this the "committed forms to double-check" row has
  // no student to link — directly under copy telling the clerk to open the
  // student and compare. It matters past the UI too: Phase 2 asks the PARENT
  // about exactly these tasks, and that ask needs the student pinned. Mirrors
  // the auto-commit path's back-fill (`runTriage` in triage-engine.ts).
  //
  // Runs BEFORE the doubts are settled, so a resolve that fails can't cost us
  // the pin; pinning a task that is about to close is harmless and still true.
  // `.is("student_id", null)` keeps an existing pin (a contradiction's own
  // student) untouched. Best-effort: a failure is logged, never fatal — a
  // missing link must not turn a saved record into an error for the clerk.
  //
  // The auto path's RLS caveat does NOT apply here: verification_tasks UPDATE is
  // privileged-roles-only (migration 20260706120000), and this action is gated
  // to principal/office by actorForAction above, so the caller always holds update
  // rights. (In the auto path the capturer can be a teacher, where it no-ops.)
  if (result.student_id) {
    const { error: pinError } = await supabase
      .from("verification_tasks")
      .update({ student_id: result.student_id })
      .eq("school_id", actor.schoolId)
      .eq("document_id", input.documentId)
      .eq("status", "open")
      .is("student_id", null);
    if (pinError) {
      console.error("[verification] surviving task student pin failed (soft):", pinError);
    }
  }

  const resolved = await resolveOpenTasks(supabase, {
    schoolId: actor.schoolId,
    staffId: actor.staffId,
    documentId: input.documentId,
    resolutionAction: input.mode === "attach" ? "attached" : "added",
    taskIds: settledTaskIds,
  });
  if (!resolved.ok) {
    // The commit landed but the doubts didn't close. Revalidate anyway (the
    // register DID change — the student was added), and surface a calm retry:
    // the commit is idempotent, so re-running hits the already-committed path
    // above and clears the open tasks rather than double-committing.
    revalidatePath("/[school]", "layout");
    return { ok: false, error: "Saved, but a check didn't close. Try it again in a moment." };
  }

  revalidatePath("/[school]", "layout");
  return { ok: true, studentId: result.student_id };
}

/** Reject a queued document: wrong photo, not this school's form, unusable.
 * The blob stays on file (evidence is never deleted); the doubts resolve. */
export async function rejectFromQueue(input: {
  documentId: string;
}): Promise<QueueActionResult> {
  const gate = await clerkAndDoc(input.documentId);
  if (!gate.ok) return gate;
  const { actor, supabase } = gate;

  const { data: flipped, error } = await supabase
    .from("documents")
    .update({ extraction_status: "rejected" })
    .eq("id", input.documentId)
    .eq("school_id", actor.schoolId)
    .eq("extraction_status", "staged")
    .select("id");
  if (error) return { ok: false, error: "Couldn't save. Try again in a moment." };
  if (!flipped || flipped.length === 0) {
    // Already left 'staged' — a retry after a crash. Clean any tasks the crash
    // left open (best-effort) so the doubts don't strand.
    await resolveOpenTasks(supabase, {
      schoolId: actor.schoolId,
      staffId: actor.staffId,
      documentId: input.documentId,
      resolutionAction: "rejected",
    });
    // The doc already left 'staged' — revalidate so the stale card clears.
    revalidatePath("/[school]", "layout");
    return { ok: false, error: "That document was already handled." };
  }

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document",
    entityId: input.documentId,
    action: "document.rejected",
    sourceDocumentId: input.documentId,
    payload: { via: "exceptions_queue" },
  });

  const resolved = await resolveOpenTasks(supabase, {
    schoolId: actor.schoolId,
    staffId: actor.staffId,
    documentId: input.documentId,
    resolutionAction: "rejected",
  });
  if (!resolved.ok) {
    // The document is set aside, but the doubts didn't close. Revalidate anyway
    // (the doc DID flip to rejected), and surface a calm retry — re-running hits
    // the already-handled path above and clears them.
    revalidatePath("/[school]", "layout");
    return { ok: false, error: "Rejected, but a check didn't close. Try again in a moment." };
  }

  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Mark ONE open task reviewed — the resolve path for a committed-document
 * doubt (a post-commit crop_mismatch, or a task orphaned by a crash) surfaced
 * in the queue's "committed forms to double-check" section. The clerk has
 * looked at the value on the student's own record; this closes the doubt
 * (invariant 7b) under the clerk's name. Idempotent and safe: a task already
 * resolved matches zero rows and is a calm "already handled", never a false
 * success.
 */
export async function resolveReviewedTask(input: {
  taskId: string;
}): Promise<QueueActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again." };

  const actor = await actorForAction({
    roles: CLERK_ROLES,
    notAllowed: "Only the office can do this.",
  });
  if (!actor.ok) return actor;

  const { data, error } = await supabase
    .from("verification_tasks")
    .update({
      status: "resolved",
      resolved_by: actor.staffId,
      resolved_at: new Date().toISOString(),
      resolution_action: "reviewed",
    })
    .eq("id", input.taskId)
    .eq("school_id", actor.schoolId)
    .eq("status", "open")
    .select("id, document_id");
  if (error) return { ok: false, error: "Couldn't save. Try again in a moment." };
  // A zero-rows update is not an error — the task is already resolved (or
  // never belonged to this school). Report it calmly, never a fresh success.
  if (!data || data.length === 0) {
    return { ok: false, error: "That check was already handled." };
  }

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "verification_task",
    entityId: data[0].id,
    action: "verification_task.resolved",
    sourceDocumentId: data[0].document_id ?? null,
    // Non-PII: ids and counts only.
    payload: {
      document_id: data[0].document_id,
      task_count: 1,
      resolution_action: "reviewed",
    },
  });

  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Re-run resolve → triage for a document whose chain died mid-way (the
 * "unfinished" list). Runs as the clerk — whoever runs the check is the
 * authority the commit executes under, so a clean form commits right here.
 */
export async function rerunCheck(input: {
  documentId: string;
}): Promise<QueueActionResult> {
  const gate = await clerkAndDoc(input.documentId);
  if (!gate.ok) return gate;
  return checkRegister(input.documentId);
}

/** Resolve then triage: the register check "Run the check" and "Try again"
 * both end with, once a form's details have been read. */
async function checkRegister(documentId: string): Promise<QueueActionResult> {
  const resolved = await resolveDocument(documentId);
  if (!resolved.ok) {
    return { ok: false, error: "Couldn't finish the check. Try again in a moment." };
  }

  let triage: Awaited<ReturnType<typeof runTriage>>;
  try {
    triage = await runTriage(documentId);
  } catch (e) {
    // A throw out of triage can land AFTER its commit rpc already saved the
    // student. Letting it escape would throw the server action — the clerk sees
    // a failure (and a button stuck mid-check) for a record that IS on the
    // register. The document is safely committed or still staged and the check
    // is re-runnable either way, so report it calmly and refresh the list.
    console.error("[verification] rerun triage threw:", e);
    revalidatePath("/[school]", "layout");
    return { ok: true, outcome: "saved" };
  }
  if (!triage.ok) {
    return { ok: false, error: "Couldn't finish the check. Try again in a moment." };
  }

  revalidatePath("/[school]", "layout");
  return { ok: true, outcome: "outcome" in triage ? triage.outcome : "done" };
}

// "Try again" calls the paid readers (Google's OCR, then the AI), so the office's
// presses are limited like the capture routes' are. In memory per server
// instance, as lib/rate-limit.ts explains.
const retryLimiter = createRateLimiter({ windowMs: 5 * 60_000, max: 20 });

const ALREADY_HANDLED = "That document was already handled.";

/**
 * "Try again" on a document Rahat couldn't finish reading (issue #107):
 * restart from the step that failed. An unread page is read, then its details;
 * unread details are read; a document judged not to be a form steps back one
 * stage so its details, and what kind of document it is, are read again. A form
 * whose details are now read goes on to the register check, exactly as at
 * capture. Every step only ever advances from the status it expects, so a
 * press that races the capture, or a second press, does no harm.
 */
export async function retryReading(input: {
  documentId: string;
}): Promise<QueueActionResult> {
  const gate = await clerkAndDoc(input.documentId);
  if (!gate.ok) return gate;
  const { actor, supabase, doc } = gate;

  const stage = unreadStage(doc);
  if (!stage) {
    revalidatePath("/[school]", "layout");
    return { ok: false, error: ALREADY_HANDLED };
  }
  if (!retryLimiter.check(actor.staffId).ok) {
    return { ok: false, error: "Too many tries at once. Wait a minute, then try again." };
  }

  if (stage === "not-a-form") {
    const { data: back, error } = await supabase
      .from("documents")
      .update({ extraction_status: "extracted" })
      .eq("id", input.documentId)
      .eq("school_id", actor.schoolId)
      .eq("extraction_status", "staged")
      .is("doc_type", null)
      .select("id");
    if (error) return { ok: false, error: "Couldn't save. Try again in a moment." };
    if (!back || back.length === 0) {
      revalidatePath("/[school]", "layout");
      return { ok: false, error: ALREADY_HANDLED };
    }
  }

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document",
    entityId: input.documentId,
    action: "document.read_retried",
    sourceDocumentId: input.documentId,
    payload: { stage },
  });

  if (stage === "page") {
    const page = await extractDocument(input.documentId);
    if (!page.ok) {
      revalidatePath("/[school]", "layout");
      return {
        ok: false,
        error: "Still couldn't read it. Try again later, or photograph the page again.",
      };
    }
  }

  const details = await extractFields(input.documentId);
  revalidatePath("/[school]", "layout");
  if (!details.ok) {
    return {
      ok: false,
      error: "Rahat read the page, but still couldn't read the details. Try again later.",
    };
  }

  // A concurrent run can finish the step first ("alreadyDone", with no type in
  // hand), so the type is read back rather than assumed.
  let docType: string | null | undefined = details.documentType;
  if (docType === undefined) {
    const { data: now } = await supabase
      .from("documents")
      .select("doc_type")
      .eq("id", input.documentId)
      .eq("school_id", actor.schoolId)
      .maybeSingle();
    docType = now?.doc_type ?? null;
  }
  if (!isExtractableIdentityType(docType)) {
    return { ok: true, outcome: "not-a-form" };
  }
  return checkRegister(input.documentId);
}

/**
 * "Keep it on file": the office has looked at a document the reader judged not
 * to be an admission or ID-card form, and it is not one (a certificate, a fee
 * receipt). It stays on file, as every document does, and leaves the Tasks
 * list. It uses the 'reviewed' status, which the documents table has always
 * allowed and nothing wrote until now: a person reviewed it.
 */
export async function keepOnFile(input: {
  documentId: string;
}): Promise<QueueActionResult> {
  const gate = await clerkAndDoc(input.documentId);
  if (!gate.ok) return gate;
  const { actor, supabase } = gate;

  const { data: kept, error } = await supabase
    .from("documents")
    .update({ extraction_status: "reviewed" })
    .eq("id", input.documentId)
    .eq("school_id", actor.schoolId)
    .eq("extraction_status", "staged")
    .is("doc_type", null)
    .select("id");
  if (error) return { ok: false, error: "Couldn't save. Try again in a moment." };
  revalidatePath("/[school]", "layout");
  if (!kept || kept.length === 0) return { ok: false, error: ALREADY_HANDLED };

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document",
    entityId: input.documentId,
    action: "document.kept_on_file",
    sourceDocumentId: input.documentId,
    payload: { via: "exceptions_queue" },
  });
  return { ok: true };
}
