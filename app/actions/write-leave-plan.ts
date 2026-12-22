"use server";

/**
 * Rahat writes its plan for a long leave (docs/leave.md, "The plan for a long
 * leave"; the owner's answer F-279), when someone who sees the plan opens it
 * and none is written, or presses "Write again" once something changed.
 *
 * The leave is looked up among those whose plan the signed-in person sees,
 * and every fact is read as them. Only then does Rahat's server say it begins
 * (long_leave_plan_begin(), migration 20261224150000: one writing at a time,
 * six a day for a leave), ask the model (lib/leave/rahat-plan-writer.ts) and
 * keep a plan that passed every check. A failed writing is recorded too, so
 * the page shows the plan by the school's rules and says so. Nothing is
 * handed over here: that is Apply (./leave-plan.ts).
 */

import { revalidatePath } from "next/cache";
import { LEAVE_COPY } from "@/app/[school]/leave/copy";
import { readLongLeaveFacts, readLongLeavesIPlan } from "@/app/[school]/leave/plan-read";
import { schoolCalendars } from "@/app/[school]/calendar-reads";
import { LONG_LEAVE_PLAN_MODEL } from "@/lib/ai-models";
import { todayInIndia } from "@/lib/attendance/register";
import { longLeavePlanEnabled } from "@/lib/feature-flags";
import { madeFromText } from "@/lib/leave/rahat-plan";
import { writeRahatPlan } from "@/lib/leave/rahat-plan-writer";
import { staffForAction } from "@/lib/school/staff-actor";
import { isUuid } from "@/lib/school/sessions";
import { createAdminClient } from "@/lib/supabase/admin";
import { isIsoDay } from "@/lib/timetable/cover-day";

const E = LEAVE_COPY.errors;

export type WritePlanResult = { ok: true } | { ok: false; error: string };

export async function writeLongLeavePlan(slug: string, input: { staffId: string; startsOn: string }): Promise<WritePlanResult> {
  if (!longLeavePlanEnabled() || !isUuid(input?.staffId ?? "") || !isIsoDay(input?.startsOn)) return { ok: false, error: E.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? E.signIn : gate.refusal === "not_staff" ? E.notStaff : E.tryAgain };
  const actor = gate.actor;
  const today = todayInIndia();
  try {
    const leave = (await readLongLeavesIPlan(actor, today)).find((l) => l.staffId === input.staffId && l.startsOn === input.startsOn);
    if (!leave) return { ok: false, error: E.planNotSeen };
    const made = await readLongLeaveFacts(actor, leave, today, await schoolCalendars(actor.schoolId));
    if (!made) return { ok: false, error: E.planNothing };

    const server = createAdminClient();
    const { data: writing, error: beginError } = await server.rpc("long_leave_plan_begin", {
      p_school: actor.schoolId,
      p_staff: leave.staffId,
      p_starts_on: leave.startsOn,
      p_from: madeFromText(made.from),
    });
    if (beginError) throw beginError;
    if (!writing) return { ok: false, error: E.planWriting };

    const written = await writeRahatPlan(made.facts);
    if (!written.plan) console.error(`[long-leave-plan] no plan: ${written.failed}, ${written.problems.length} answers failed the checks`);
    const { error: saveError } = await server.rpc("long_leave_plan_save", {
      p_writing: writing,
      // Null says it failed, and leaves the plan before it. The generated types know no null argument.
      p_plan: written.plan as never,
      p_model: (written.plan ? LONG_LEAVE_PLAN_MODEL : null) as never,
    });
    if (saveError) throw saveError;
    // Written or failed, the page reads again and says which.
    revalidatePath("/[school]/leave/plan", "page");
    return written.plan ? { ok: true } : { ok: false, error: E.planNotWritten };
  } catch (err) {
    console.error("[long-leave-plan] writing the plan failed:", err);
    return { ok: false, error: E.tryAgain };
  }
}
