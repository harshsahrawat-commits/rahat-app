/**
 * The admin check every School set-up action starts with, and its refusals in
 * plain words. A thin layer over lib/school/admin-action.ts, which finds the
 * school from the address and the signed-in person's staff row there.
 */

import { isAdminRole } from "@/lib/roles";
import { adminForAction, type AdminActor } from "@/lib/school/admin-action";
import { staffForAction } from "@/lib/school/staff-actor";
import { ADMIN_COPY } from "./copy";
import { sectionsIEnterTimetable } from "./timetable/access";
import { timetableCopy } from "./timetable/copy";

export async function gateAdmin(
  slug: string,
): Promise<{ ok: true; actor: AdminActor } | { ok: false; error: string }> {
  const result = await adminForAction(slug);
  if (result.ok) return result;
  const refusals = ADMIN_COPY.refusals;
  const error =
    result.refusal === "sign_in"
      ? refusals.signIn
      : result.refusal === "not_admin"
        ? refusals.notAdmin
        : refusals.tryAgain;
  return { ok: false, error };
}

/** Who enters a week of the timetable: the admin (every Section, `sections` null) or the Timetable in Charge (their Sections). */
export type TimetableActor = AdminActor & { sections: ReadonlySet<string> | null };

/**
 * The check the timetable's week actions start with (docs/timetable.md, "Who
 * enters the week"): the admin, or the Timetable in Charge of some Section of
 * this school today (sections_i_timetable(), audit F-250). The bell times and
 * the rooms stay gateAdmin()'s. Each action still checks the Section or the
 * lesson is one of `sections`, and the database refuses anything else anyway.
 */
export async function gateTimetable(
  slug: string,
): Promise<{ ok: true; actor: TimetableActor } | { ok: false; error: string }> {
  const refusals = ADMIN_COPY.refusals;
  const found = await staffForAction(slug);
  if (!found.ok) {
    return { ok: false, error: found.refusal === "sign_in" ? refusals.signIn : found.refusal === "not_staff" ? NOT_TIMETABLE : refusals.tryAgain };
  }
  const { supabase, schoolId, slug: at, staffId, role } = found.actor;
  const actor: AdminActor = { supabase, schoolId, slug: at, staffId };
  if (isAdminRole(role)) return { ok: true, actor: { ...actor, sections: null } };
  let sections: Set<string>;
  try {
    sections = await sectionsIEnterTimetable(supabase, schoolId);
  } catch (error) {
    console.error("[action-gate] reading the Timetable in Charge's Sections failed:", error);
    return { ok: false, error: refusals.tryAgain };
  }
  if (sections.size === 0) return { ok: false, error: NOT_TIMETABLE };
  return { ok: true, actor: { ...actor, sections } };
}

const NOT_TIMETABLE = timetableCopy().holder.notTimetable;
