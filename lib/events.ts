import type { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * One row in the append-only `events` ledger. `schoolId` is the tenancy anchor;
 * RLS requires the caller be on its staff, up to their last day (#307).
 * `actorId` is the staff.id of who did this (the `staffId` that
 * `staffForAction()` gives the action). `entityId` is the
 * affected row's id, or null for an aggregate action (e.g. a roster import).
 * `payload` carries the action's salient detail (new values, a count) — keep PII
 * to what the audit genuinely needs.
 */
export type RecordEventInput = {
  schoolId: string;
  actorId?: string | null;
  entityType: string;
  entityId?: string | null;
  action: string;
  payload?: Json | null;
  sourceDocumentId?: string | null;
};

/**
 * Append one row to the `events` ledger via the RLS client.
 *
 * Best-effort by design: a failed audit insert is logged but never thrown, so a
 * transient ledger hiccup can't break a teacher's save. The data-integrity floor
 * does not depend on this — the DB-enforced history trigger on marks/attendance
 * (migration 20260628130000) captures every correction's prior value even if this
 * richer, actor-attributed event is lost. This adds the "who and what", on top.
 *
 * Call it on the SUCCESS path, after the write lands and before revalidatePath.
 */
export async function recordEvent(
  supabase: ServerSupabase,
  input: RecordEventInput,
): Promise<void> {
  const { error } = await supabase.from("events").insert({
    school_id: input.schoolId,
    actor_id: input.actorId ?? null,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    action: input.action,
    payload: input.payload ?? {},
    source_document_id: input.sourceDocumentId ?? null,
  });

  if (error) {
    console.error("[events] recordEvent failed:", input.action, error);
  }
}
