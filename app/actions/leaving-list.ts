"use server";

/**
 * The list before Save (L7b of docs/leaving-plan.md, Part 4, check 5): what
 * a last day would leave standing, for the day being typed, before anything
 * is saved. For a member of staff, the admin's (staff_leaving_stands() with
 * the typed day); for a child, whoever records a child leaving
 * (pupils.admit; child_leaving_stands()). Both only read: nothing moves
 * until Save. Also the admin's choice of the colleague who receives a
 * leaver's working files (choose_files_receiver(), migration
 * 20261201140000), which until now had no screen.
 *
 * Every action re-checks who is asking and reads through the person's own
 * session, so the database's own gates still decide. The school comes from
 * the address (#34).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { readLeavingStands } from "@/app/[school]/admin/staff/[staffId]/leaving-read";
import { readChildLeavingStands } from "@/app/[school]/students/[studentId]/leaving-list-read";
import { can } from "@/lib/permissions/check";
import type { ChildStandItem, StandItem } from "@/lib/school/leaving-stands";
import { LEAVING_LIST_WORDS as words } from "@/lib/school/leaving-stands";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { isIsoDay } from "@/lib/timetable/cover-day";

type Refusal = { ok: false; error: string };

/** For the admin: what would stand on a member of staff after the day typed, before Save. */
export async function previewStaffLeaving(slug: string, input: { staffId: string; day: string }): Promise<{ ok: true; items: StandItem[] } | Refusal> {
  if (!isUuid(input?.staffId) || !isIsoDay(input?.day)) return { ok: false, error: words.tryAgain };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  try {
    return { ok: true, items: await readLeavingStands(gate.actor.supabase, gate.actor.schoolId, input.staffId.toLowerCase(), input.day) };
  } catch (e) {
    console.error("[leaving-list] staff list failed:", e);
    return { ok: false, error: words.tryAgain };
  }
}

/** For whoever records a child leaving: what already depends on the child after the day typed, before Save. */
export async function previewChildLeaving(slug: string, input: { studentId: string; day: string }): Promise<{ ok: true; items: ChildStandItem[] } | Refusal> {
  if (!isUuid(input?.studentId) || !isIsoDay(input?.day)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : words.tryAgain };
  if (!can(gate.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  try {
    return { ok: true, items: await readChildLeavingStands(gate.actor.supabase, gate.actor.schoolId, input.studentId.toLowerCase(), input.day) };
  } catch (e) {
    console.error("[leaving-list] child list failed:", e);
    return { ok: false, error: words.tryAgain };
  }
}

type DbError = { code?: string; hint?: string | null };

/** The database's refusal of a files receiver in words. */
function receiverRefusal(error: DbError): string {
  if (error.hint === "files_own") return words.filesOwn;
  if (error.hint === "files_not_admin" || error.code === "42501") return words.notAdmin;
  if (error.hint === "files_receiver") return words.receiverNotColleague;
  if (error.hint === "files_passed") return words.filesPassed;
  console.error("[leaving-list] choose_files_receiver failed:", error);
  return words.tryAgain;
}

/** For the admin: the colleague who receives a member of staff's working files the day after her last day, or none (the admin, by default). */
export async function chooseFilesReceiver(slug: string, input: { staffId: string; receiverId: string | null }): Promise<{ ok: true } | Refusal> {
  if (!isUuid(input?.staffId) || (input.receiverId !== null && !isUuid(input.receiverId))) return { ok: false, error: words.tryAgain };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const staffId = input.staffId.toLowerCase();
  const { error } = await gate.actor.supabase.rpc("choose_files_receiver", {
    p_school: gate.actor.schoolId,
    p_staff: staffId,
    p_receiver: input.receiverId ? input.receiverId.toLowerCase() : null,
  });
  if (error) return { ok: false, error: receiverRefusal(error) };
  revalidatePath(`/${slug}/admin/staff/${staffId}`);
  return { ok: true };
}
