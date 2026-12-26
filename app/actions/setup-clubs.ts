"use server";

/**
 * School set-up › Clubs, houses and teams (docs/school-architecture.md,
 * "Houses, clubs and teams"): the admin makes a house, a club or a team,
 * changes its name, colour and note, closes it and opens it again. Nothing
 * is deleted. Who is in charge of one is a responsibility, given and ended
 * in ./setup-responsibilities.ts.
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
import { checkStudentGroup, isStudentGroupKind, type StudentGroupDetails, type StudentGroupKind } from "@/lib/school/student-groups";
import type { Json } from "@/lib/supabase/database.types";
import { COULDNT_REACH } from "@/lib/supabase/access";

const { errors: E, kinds: KINDS } = clubsCopy();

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
