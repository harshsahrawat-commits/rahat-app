"use server";

/**
 * School set-up › Timetable (docs/timetable.md): the admin's bell times for
 * each session (the periods of the school day) and the school's rooms. A
 * period's times change in place when summer or winter timings start; a
 * period or a room that a lesson uses is never removed.
 *
 * Every action re-checks who is asking (gateAdmin, which re-reads the user)
 * and writes through the admin's own Supabase session, so row-level security
 * and the migration's guard (20261115060000, timetable_periods_guard) still
 * decide: only the admin writes, no two periods of a session overlap, a
 * period keeps its session. The page checks overlaps first so the refusal can
 * name the other period. A read that fails answers "couldn't reach", never
 * "no longer there" (#142).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { timetableCopy } from "@/app/[school]/admin/timetable/copy";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { cleanName } from "@/lib/school/validate";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";
import { checkTime, clockInWords, endsAfter, overlapping } from "@/lib/timetable/times";

const copy = timetableCopy();
const P = copy.periods.errors;
const R = copy.rooms.errors;

type Refusal = { ok: false; error: string; field?: "name" | "times" };

export type PeriodInput = {
  name: string;
  /** "08:00" */
  startsAt: string;
  /** "08:40" */
  endsAt: string;
};

export type RoomInput = { name: string };

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-timetable] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

// ─── bell times ──────────────────────────────────────────────────────────────

type CheckedPeriod = { ok: true; name: string; startsAt: string; endsAt: string } | Refusal;

/** What the form sent, checked before anything is asked of the database. */
function checkPeriod(input: PeriodInput | undefined): CheckedPeriod {
  const name = cleanName(input?.name);
  if (!name) return { ok: false, error: P.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.periodName)) return { ok: false, error: P.nameTooLong, field: "name" };
  const starts = checkTime(input?.startsAt);
  const ends = checkTime(input?.endsAt);
  if (!starts.ok || !ends.ok) return { ok: false, error: P.timesRequired, field: "times" };
  if (!endsAfter(starts.time, ends.time)) return { ok: false, error: P.endsBeforeStarts, field: "times" };
  return { ok: true, name, startsAt: starts.time, endsAt: ends.time };
}

function periodRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "duplicate":
      return { ok: false, error: P.duplicate, field: "name" };
    case "period_overlap":
      return { ok: false, error: P.overlapsAnother, field: "times" };
    case "period_moves":
      return { ok: false, error: P.gone };
    case "in_use":
      // An insert refused by its key: the session has just gone.
      return { ok: false, error: P.sessionGone };
    case "invalid":
      return { ok: false, error: P.endsBeforeStarts, field: "times" };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

/**
 * The session's other periods, to name the one a new time would overlap. The
 * guard refuses an overlap anyway; this only lets the refusal say which.
 */
async function overlapWithin(
  supabase: AdminActor["supabase"],
  schoolId: string,
  sessionId: string,
  period: { id?: string; startsAt: string; endsAt: string },
): Promise<Refusal | null> {
  const others = await supabase
    .from("timetable_periods")
    .select("id, name, starts_at, ends_at")
    .eq("school_id", schoolId)
    .eq("session_id", sessionId);
  if (others.error) return { ok: false, error: COULDNT_REACH };
  const hit = overlapping(
    period,
    (others.data ?? []).map((o) => ({ id: o.id, name: o.name, startsAt: o.starts_at, endsAt: o.ends_at })),
  );
  return hit
    ? { ok: false, error: P.overlaps(hit.name, clockInWords(hit.startsAt), clockInWords(hit.endsAt)), field: "times" }
    : null;
}

export async function addPeriod(slug: string, sessionId: string, input: PeriodInput): Promise<SetupResult> {
  if (!isUuid(sessionId ?? "")) return { ok: false, error: P.sessionGone };
  const checked = checkPeriod(input);
  if (!checked.ok) return checked;

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const session = await actor.supabase
    .from("academic_sessions")
    .select("id")
    .eq("school_id", actor.schoolId)
    .eq("id", sessionId)
    .maybeSingle();
  if (session.error) return { ok: false, error: COULDNT_REACH };
  if (!session.data) return { ok: false, error: P.sessionGone };

  const clash = await overlapWithin(actor.supabase, actor.schoolId, sessionId, checked);
  if (clash) return clash;

  const row = await actor.supabase
    .from("timetable_periods")
    .insert({
      school_id: actor.schoolId,
      session_id: sessionId,
      name: checked.name,
      starts_at: checked.startsAt,
      ends_at: checked.endsAt,
    })
    .select("id")
    .single();
  if (row.error) return periodRefusal(row.error, "period insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "timetable_period",
    entityId: row.data.id,
    action: "timetable_period.added",
    payload: { session_id: sessionId, name: checked.name, starts_at: checked.startsAt, ends_at: checked.endsAt },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: row.data.id };
}

export async function updatePeriod(slug: string, periodId: string, input: PeriodInput): Promise<SetupResult> {
  if (!isUuid(periodId ?? "")) return { ok: false, error: P.gone };
  const checked = checkPeriod(input);
  if (!checked.ok) return checked;

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const before = await actor.supabase
    .from("timetable_periods")
    .select("id, session_id, name, starts_at, ends_at")
    .eq("school_id", actor.schoolId)
    .eq("id", periodId)
    .maybeSingle();
  if (before.error) return { ok: false, error: COULDNT_REACH };
  if (!before.data) return { ok: false, error: P.gone };

  const clash = await overlapWithin(actor.supabase, actor.schoolId, before.data.session_id, { id: periodId, ...checked });
  if (clash) return clash;

  const row = await actor.supabase
    .from("timetable_periods")
    .update({ name: checked.name, starts_at: checked.startsAt, ends_at: checked.endsAt })
    .eq("school_id", actor.schoolId)
    .eq("id", periodId)
    .select("id")
    .maybeSingle();
  if (row.error) return periodRefusal(row.error, "period update");
  if (!row.data) return { ok: false, error: P.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "timetable_period",
    entityId: periodId,
    action: "timetable_period.changed",
    payload: {
      session_id: before.data.session_id,
      from: { name: before.data.name, starts_at: before.data.starts_at, ends_at: before.data.ends_at },
      to: { name: checked.name, starts_at: checked.startsAt, ends_at: checked.endsAt },
    },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: periodId };
}

export async function removePeriod(slug: string, periodId: string): Promise<SetupResult> {
  if (!isUuid(periodId ?? "")) return { ok: false, error: P.gone };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const row = await actor.supabase
    .from("timetable_periods")
    .delete()
    .eq("school_id", actor.schoolId)
    .eq("id", periodId)
    .select("id, session_id, name")
    .maybeSingle();
  if (row.error) {
    // A lesson still uses the period: its key refuses the delete.
    if (setupErrorKind(row.error) === "in_use") return { ok: false, error: P.inUse };
    return periodRefusal(row.error, "period delete");
  }
  if (!row.data) return { ok: false, error: P.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "timetable_period",
    entityId: periodId,
    action: "timetable_period.removed",
    payload: { session_id: row.data.session_id, name: row.data.name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: periodId };
}

// ─── rooms ───────────────────────────────────────────────────────────────────

function checkRoom(input: RoomInput | undefined): { ok: true; name: string } | Refusal {
  const name = cleanName(input?.name);
  if (!name) return { ok: false, error: R.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.roomName)) return { ok: false, error: R.nameTooLong, field: "name" };
  return { ok: true, name };
}

function roomRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "duplicate":
      return { ok: false, error: R.duplicate, field: "name" };
    case "in_use":
      return { ok: false, error: R.inUse };
    case "invalid":
      return { ok: false, error: R.nameRequired, field: "name" };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

export async function addRoom(slug: string, input: RoomInput): Promise<SetupResult> {
  const checked = checkRoom(input);
  if (!checked.ok) return checked;

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const row = await actor.supabase
    .from("rooms")
    .insert({ school_id: actor.schoolId, name: checked.name })
    .select("id")
    .single();
  if (row.error) return roomRefusal(row.error, "room insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "room",
    entityId: row.data.id,
    action: "room.added",
    payload: { name: checked.name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: row.data.id };
}

export async function renameRoom(slug: string, roomId: string, input: RoomInput): Promise<SetupResult> {
  if (!isUuid(roomId ?? "")) return { ok: false, error: R.gone };
  const checked = checkRoom(input);
  if (!checked.ok) return checked;

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const row = await actor.supabase
    .from("rooms")
    .update({ name: checked.name })
    .eq("school_id", actor.schoolId)
    .eq("id", roomId)
    .select("id")
    .maybeSingle();
  if (row.error) return roomRefusal(row.error, "room update");
  if (!row.data) return { ok: false, error: R.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "room",
    entityId: roomId,
    action: "room.renamed",
    payload: { name: checked.name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: roomId };
}

export async function removeRoom(slug: string, roomId: string): Promise<SetupResult> {
  if (!isUuid(roomId ?? "")) return { ok: false, error: R.gone };

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const row = await actor.supabase
    .from("rooms")
    .delete()
    .eq("school_id", actor.schoolId)
    .eq("id", roomId)
    .select("id, name")
    .maybeSingle();
  if (row.error) return roomRefusal(row.error, "room delete");
  if (!row.data) return { ok: false, error: R.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "room",
    entityId: roomId,
    action: "room.removed",
    payload: { name: row.data.name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: roomId };
}
