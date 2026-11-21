"use server";

/**
 * Apply on the plan for a long leave (docs/leave.md, "The plan for a long
 * leave"; the owner's answer "1. a" of 20 November 2026): whoever arranges
 * cover for her classes hands each of her teaching groups to the colleague
 * Rahat's plan names, and her Class teacher post to its stand-in, for her
 * leave's days.
 *
 * The plan is made again here, from the timetable as it stands, never taken
 * from the page: the press carries what the person saw, and if the plan has
 * changed since, nothing is applied and the page says so. Only the groups and
 * posts of Sections the person arranges are handed over. The database's
 * apply_long_leave_plan() (migration 20261121150000) checks every rule again
 * inside the save, all or nothing, with every check the timetable's guards
 * make for the admin; its refusals are worded in
 * app/[school]/leave/plan-refusals.ts. Its own rows (leave_plan_changes) say
 * who applied what and when, so nothing is written to the events ledger.
 */

import { revalidatePath } from "next/cache";
import { LEAVE_COPY } from "@/app/[school]/leave/copy";
import { planRefusalWords } from "@/app/[school]/leave/plan-refusals";
import { readLongLeavePlan, readLongLeavesIArrange } from "@/app/[school]/leave/plan-read";
import { sectionsIArrange } from "@/app/[school]/cover/read";
import { schoolCalendars } from "@/app/[school]/calendar-reads";
import { todayInIndia } from "@/lib/attendance/register";
import { itemsToApply, sameItems, type PlanItems } from "@/lib/leave/long-leave-plan";
import { staffForAction } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { isIsoDay } from "@/lib/timetable/cover-day";

const E = LEAVE_COPY.errors;

export type ApplyPlanInput = {
  /** Her staff row and her leave's first day, as the plan page's address names them. */
  staffId: string;
  startsOn: string;
  /** What the person saw on the page and confirmed. */
  items: PlanItems;
};

export type ApplyPlanResult = { ok: true; applied: number } | { ok: false; error: string };

const MAX_ITEMS = { groups: 60, posts: 20 };

function wellFormed(items: PlanItems | undefined): items is PlanItems {
  return (
    Array.isArray(items?.groups) &&
    Array.isArray(items?.posts) &&
    items.groups.length <= MAX_ITEMS.groups &&
    items.posts.length <= MAX_ITEMS.posts &&
    items.groups.every((g) => isUuid(g?.group ?? "") && isUuid(g?.staff ?? "")) &&
    items.posts.every((p) => isUuid(p?.section ?? "") && isUuid(p?.staff ?? ""))
  );
}

/** "Hand these over" on the plan page. */
export async function applyLongLeavePlan(slug: string, input: ApplyPlanInput): Promise<ApplyPlanResult> {
  if (!isUuid(input?.staffId ?? "") || !isIsoDay(input?.startsOn) || !wellFormed(input?.items)) return { ok: false, error: E.planChanged };
  if (input.items.groups.length + input.items.posts.length === 0) return { ok: false, error: E.planNothing };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? E.signIn : gate.refusal === "not_staff" ? E.notStaff : E.tryAgain };
  const actor = gate.actor;
  const { supabase, schoolId } = actor;
  const today = todayInIndia();

  try {
    // Her approved leave among those whose cover the person arranges.
    const leave = (await readLongLeavesIArrange(actor, today)).find((l) => l.staffId === input.staffId && l.startsOn === input.startsOn);
    if (!leave) return { ok: false, error: E.planNotYours };
    const [page, mine] = await Promise.all([readLongLeavePlan(actor, leave, today, await schoolCalendars(schoolId)), sectionsIArrange(supabase, schoolId)]);
    if (page.kind !== "plan") return { ok: false, error: E.planChanged };
    const items = itemsToApply(page.plan, page.groupSections, mine);
    if (items.groups.length + items.posts.length === 0) return { ok: false, error: E.planNothing };
    if (!sameItems(items, input.items)) return { ok: false, error: E.planChanged };

    const { data: absence, error: absenceError } = await supabase
      .from("staff_absences")
      .select("id")
      .eq("school_id", schoolId)
      .eq("staff_id", leave.staffId)
      .eq("starts_on", leave.startsOn)
      .eq("source", "leave")
      .is("withdrawn_at", null)
      .maybeSingle();
    if (absenceError) throw absenceError;
    if (!absence) return { ok: false, error: E.planNotYours };

    const { data, error } = await supabase.rpc("apply_long_leave_plan", {
      p_absence: absence.id,
      p_groups: items.groups,
      p_class_teachers: items.posts,
    });
    if (error) {
      const words = planRefusalWords(error, E);
      if (words === E.tryAgain) console.error("[leave-plan] apply_long_leave_plan failed:", error);
      return { ok: false, error: words };
    }
    // The plan page, the Leave page, the Cover page, each colleague's calendar and Your Class, and the bell.
    revalidatePath("/[school]", "layout");
    return { ok: true, applied: typeof data === "number" ? data : items.groups.length + items.posts.length };
  } catch (err) {
    console.error("[leave-plan] reading the plan failed:", err);
    return { ok: false, error: E.tryAgain };
  }
}
