/**
 * The Board rules of this school year, for the shortage list's item in "For
 * your information" (app/[school]/information.ts;
 * lib/attendance-rules/shortage.ts, shortageInfoItems). Apart from
 * ./attendance-rules-read.ts because every page's frame reads it, so it keeps
 * to the few small reads it needs.
 *
 * Server-only.
 */

import type { ShortageNews } from "@/lib/attendance-rules/shortage";
import { isAdminRole } from "@/lib/roles";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { isThePrincipal } from "../cover/month-read";

/**
 * The Board rules of this school year, for the admin and the principal of the
 * whole school, as the home page's tile is; empty for everyone else.
 */
export async function readShortageNews(actor: StaffActor): Promise<ShortageNews[]> {
  const { supabase, schoolId } = actor;
  if (!isAdminRole(actor.role) && !(await isThePrincipal(actor))) return [];
  const school = readData(await supabase.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle());
  if (!school?.current_session_id) return [];
  const [sessionRead, rulesRead] = await Promise.all([
    supabase.from("academic_sessions").select("ends_on").eq("school_id", schoolId).eq("id", school.current_session_id).maybeSingle(),
    // A Class has at most one Board rule a year, so this is a handful of rows; the 30 days are kept by shortageInfoItems.
    supabase
      .from("attendance_rules")
      .select("id, class_level_id, min_percent, counted_until, class_levels(name)")
      .eq("school_id", schoolId)
      .eq("session_id", school.current_session_id)
      .eq("set_by", "board")
      .is("removed_at", null),
  ]);
  const session = readData(sessionRead);
  if (!session) return [];
  return (readData(rulesRead) ?? []).map((r) => ({
    ruleId: r.id,
    classLevelId: r.class_level_id,
    className: r.class_levels?.name ?? "",
    minPercent: r.min_percent,
    // A rule that names no day counts up to the school year's last, as ruleOf takes it.
    countedUntil: r.counted_until ?? session.ends_on,
  }));
}
