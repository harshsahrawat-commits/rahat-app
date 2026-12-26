"use server";

/**
 * School set-up › Clubs, houses and teams (docs/school-architecture.md,
 * "Houses, clubs and teams"): the admin makes a house, a club or a team,
 * changes its name, colour and note, closes it and opens it again. Nothing
 * is deleted. Who is in charge of one is a responsibility, given and ended
 * in ./setup-responsibilities.ts. The admin also gives a whole Section its
 * houses here (saveHouses), and writes the houses' points (giveHousePoints,
 * takeBackHousePoints).
 *
 * Every action re-checks who is asking (gateAdmin) and writes through the
 * admin's own Supabase session, so the rules of migration 20261223080000
 * still decide: only the admin writes, two running ones of a kind never
 * share a name, and closing takes today and ends every place in it.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { clubsCopy } from "@/app/[school]/admin/clubs/copy";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import { runsOnOrAfterFilter } from "@/lib/school/still-running";
import { checkStudentGroup, isStudentGroupKind, type StudentGroupDetails, type StudentGroupKind } from "@/lib/school/student-groups";
import type { Json } from "@/lib/supabase/database.types";
import { COULDNT_REACH } from "@/lib/supabase/access";

const { errors: E, kinds: KINDS, points: P } = clubsCopy();

type Refusal = { ok: false; error: string; field?: SetupField };
type Typed = { name: string; colour: string | null; note: string | null };

const WRONG: Record<Extract<ReturnType<typeof checkStudentGroup>, { ok: false }>["wrong"], { error: string; field: SetupField }> = {
  nameMissing: { error: E.nameMissing, field: "name" },
  nameTooLong: { error: E.nameTooLong, field: "name" },
  noteTooLong: { error: E.noteTooLong, field: "description" },
  colour: { error: E.colour, field: "value" },
};

function checked(kind: StudentGroupKind, input: Typed): { ok: true; details: StudentGroupDetails } | Refusal {
  const result = checkStudentGroup(kind, input);
  return result.ok ? result : { ok: false, ...WRONG[result.wrong] };
}

function writeRefusal(error: { code?: string; message?: string; hint?: string }, kind: StudentGroupKind, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "duplicate":
      return { ok: false, error: E.nameTaken(KINDS[kind].one), field: "name" };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      console.error(`[setup-clubs] ${where} failed:`, error);
      return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
  }
}

/** One of the school's houses, clubs or teams, or a refusal saying why not. */
async function readGroup(
  actor: AdminActor,
  groupId: string,
): Promise<{ ok: true; group: { id: string; kind: StudentGroupKind; name: string; closed: boolean } } | Refusal> {
  if (!isUuid(groupId ?? "")) return { ok: false, error: E.gone };
  const res = await actor.supabase
    .from("student_groups")
    .select("id, kind, name, closed_on")
    .eq("school_id", actor.schoolId)
    .eq("id", groupId)
    .maybeSingle();
  if (res.error) return { ok: false, error: COULDNT_REACH };
  if (!res.data || !isStudentGroupKind(res.data.kind)) return { ok: false, error: E.gone };
  return { ok: true, group: { id: res.data.id, kind: res.data.kind, name: res.data.name, closed: res.data.closed_on !== null } };
}

async function recorded(actor: AdminActor, groupId: string, action: string, payload: Json): Promise<SetupResult> {
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "student_group",
    entityId: groupId,
    action,
    payload,
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: groupId };
}

export async function addStudentGroup(slug: string, input: Typed & { kind: string }): Promise<SetupResult> {
  const kind = input?.kind;
  if (!isStudentGroupKind(kind)) return { ok: false, error: E.gone };
  const typed = checked(kind, input);
  if (!typed.ok) return typed;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const row = await actor.supabase
    .from("student_groups")
    .insert({ school_id: actor.schoolId, kind, ...typed.details })
    .select("id")
    .single();
  if (row.error) return writeRefusal(row.error, kind, "insert");
  return recorded(actor, row.data.id, "student_group.added", { kind, ...typed.details });
}

/** Changes a running one's name, colour and note; what it is (a house, a club, a team) never changes. */
export async function changeStudentGroup(slug: string, groupId: string, input: Typed): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readGroup(actor, groupId);
  if (!found.ok) return found;
  const { group } = found;
  if (group.closed) return { ok: false, error: E.closed };
  const typed = checked(group.kind, input);
  if (!typed.ok) return typed;

  const row = await actor.supabase
    .from("student_groups")
    .update(typed.details)
    .eq("school_id", actor.schoolId)
    .eq("id", group.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, group.kind, "update");
  if (!row.data) return { ok: false, error: E.gone };
  return recorded(actor, group.id, "student_group.changed", { from: { name: group.name }, to: typed.details });
}

/** Closes one today: every child's place in it and its teachers' time in charge end the day before (the database does it). */
export async function closeStudentGroup(slug: string, groupId: string): Promise<SetupResult> {
  return setClosed(slug, groupId, true);
}

/** Opens a closed one again, empty. Refused while another running one of its kind has its name. */
export async function reopenStudentGroup(slug: string, groupId: string): Promise<SetupResult> {
  return setClosed(slug, groupId, false);
}

async function setClosed(slug: string, groupId: string, close: boolean): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const found = await readGroup(actor, groupId);
  if (!found.ok) return found;
  const { group } = found;
  // Someone else did it first, or the button was pressed twice.
  if (group.closed === close) return { ok: true, id: group.id };

  const row = await actor.supabase
    .from("student_groups")
    .update({ closed_on: close ? todayInIndia() : null })
    .eq("school_id", actor.schoolId)
    .eq("id", group.id)
    .select("id")
    .maybeSingle();
  if (row.error) return writeRefusal(row.error, group.kind, close ? "close" : "reopen");
  if (!row.data) return { ok: false, error: E.gone };
  return recorded(actor, group.id, close ? "student_group.closed" : "student_group.opened", { name: group.name });
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** What the database said to a change of the houses' points, in words. */
function pointsRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "house_points_amount":
      return { ok: false, error: P.wrong };
    case "house_points_day":
      return { ok: false, error: E.pointsDay, field: "from" };
    case "house_points_reason":
      return { ok: false, error: E.pointsReason, field: "description" };
    case "house_points_saved":
      // The list shows what the lost answer had kept.
      revalidatePath("/[school]", "layout");
      return { ok: false, error: E.pointsSaved };
    case "house_points_gone":
      return { ok: false, error: E.pointsGone };
    case "student_group_closed":
      return { ok: false, error: E.houseClosed };
    case "student_group_gone":
      return { ok: false, error: E.gone };
    case "student_group_not_yours":
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      console.error(`[setup-clubs] ${where} failed:`, error);
      return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
  }
}

/**
 * Saves what the houses earned, or lost, at one event: all of it or none.
 * Who may, how many and for which day is give_house_points()'s to decide
 * (migration 20261224020000), and its table is the record, so the ledger
 * takes no second line of it.
 *
 * Changed after a save whose answer was lost, it is refused with `kept`: the
 * houses that have their points from that save, whose boxes the page empties
 * before the next one.
 */
export async function giveHousePoints(
  slug: string,
  input: { points: readonly { house: string; points: number }[]; key: string; reason: string; on: string },
): Promise<SetupResult | (Refusal & { kept: string[] })> {
  const points = Array.isArray(input?.points) ? input.points : [];
  if (points.length === 0) return { ok: false, error: P.nothing };
  if (!points.every((p) => isUuid(p?.house ?? ""))) return { ok: false, error: E.gone };
  if (!points.every((p) => Number.isInteger(p.points))) return { ok: false, error: P.wrong };
  if (typeof input.on !== "string" || !DAY.test(input.on)) return { ok: false, error: E.pointsDay, field: "from" };
  if (!isUuid(input.key ?? "")) return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const saved = await actor.supabase.rpc("give_house_points", {
    p_school: actor.schoolId,
    p_points: points.map((p) => ({ house: p.house, points: p.points })),
    p_key: input.key,
    p_reason: typeof input.reason === "string" ? input.reason : "",
    p_on: input.on,
  });
  if (saved.error) {
    const refusal = pointsRefusal(saved.error, "giving house points");
    if (setupErrorKind(saved.error) !== "house_points_saved") return refusal;
    const already = await actor.supabase.from("house_points").select("group_id").eq("school_id", actor.schoolId).eq("request_key", input.key).is("taken_back_at", null);
    // Not told which houses have theirs, the page goes on with this save's key, and is refused until it is.
    if (already.error) return { ok: false, error: COULDNT_REACH };
    const kept = already.data.map((p) => p.group_id);
    return kept.length > 0 ? { ...refusal, kept } : { ok: false, error: E.pointsTakenBack, kept };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Takes back one entry written by mistake: it stays on record and no longer counts. */
export async function takeBackHousePoints(slug: string, entryId: string): Promise<SetupResult> {
  if (!isUuid(entryId ?? "")) return { ok: false, error: E.pointsGone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;

  const saved = await gate.actor.supabase.rpc("take_back_house_points", { p_entry: entryId });
  if (saved.error) return pointsRefusal(saved.error, "taking back house points");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** More children than any Section holds; the database takes up to 500 changes in one save. */
const HOUSES_MAX = 200;

/**
 * Saves the houses the admin chose on Give houses, all of them or none: each
 * child's new house from today, or null for no house. Joining one ends the
 * child's place in the other (change_student_group_children() does it, and
 * writes the ledger's line for each house).
 */
export async function saveHouses(
  slug: string,
  chosen: readonly { student: string; house: string | null }[],
): Promise<{ ok: true; changed: number } | Refusal> {
  const students = Array.isArray(chosen) ? chosen.map((c) => c?.student) : [];
  const wellFormed =
    students.length > 0 &&
    students.length <= HOUSES_MAX &&
    new Set(students).size === students.length &&
    chosen.every((c) => isUuid(c.student ?? "") && (c.house === null || isUuid(c.house ?? "")));
  if (!wellFormed) return { ok: false, error: E.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // The database ends a place by its house, so a child who is to have none
  // leaves whichever house they are in now.
  const leaving = chosen.filter((c) => c.house === null).map((c) => c.student);
  let places: { student_id: string; group_id: string }[] = [];
  if (leaving.length > 0) {
    const read = await actor.supabase
      .from("student_group_members")
      .select("student_id, group_id, student_groups!inner(kind)")
      .eq("school_id", actor.schoolId)
      .eq("student_groups.kind", "house")
      .in("student_id", leaving)
      .or(runsOnOrAfterFilter(todayInIndia()));
    if (read.error) return { ok: false, error: COULDNT_REACH };
    places = read.data ?? [];
  }
  const changes = [
    ...chosen.flatMap((c) => (c.house === null ? [] : [{ group: c.house, student: c.student, joins: true }])),
    // Two places in one house (a child already admitted again) are one change.
    ...[...new Map(places.map((p) => [`${p.group_id}:${p.student_id}`, p] as const)).values()].map((p) => ({ group: p.group_id, student: p.student_id, joins: false })),
  ];
  if (changes.length === 0) return { ok: true, changed: 0 };

  const saved = await actor.supabase.rpc("change_student_group_children", { p_school: actor.schoolId, p_changes: changes });
  if (saved.error) {
    switch (setupErrorKind(saved.error)) {
      case "student_group_closed":
        return { ok: false, error: E.houseClosed };
      case "student_group_gone":
        return { ok: false, error: E.gone };
      case "student_group_child_gone":
        return { ok: false, error: E.childLeft };
      case "student_group_not_yours":
      case "not_admin":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      default:
        console.error("[setup-clubs] saving houses failed:", saved.error);
        return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
    }
  }
  // Nothing is redrawn here: the page loads itself afresh once this answers (HousesManager.tsx).
  return { ok: true, changed: chosen.length };
}
