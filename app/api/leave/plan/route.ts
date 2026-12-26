/**
 * POST /api/leave/plan: Rahat writes its plan for a long leave (docs/leave.md,
 * "The plan for a long leave"; the owner's answer F-279), when someone who
 * sees the plan opens it and none is written, or presses "Write again" once
 * something changed (app/[school]/leave/plan/WritePlan.tsx).
 *
 * Body `{ school, staffId, startsOn }`: the school in the address, whose
 * leave and its first day. Answers `{ ok: true }` once a plan is kept, else
 * `{ ok: false, error }` in words for the page.
 *
 * A route, not a server action: Next.js runs a page's actions one at a time,
 * and writing takes up to four minutes, so Apply pressed meanwhile would wait
 * behind it.
 *
 * The leave is looked up among those whose plan the signed-in person sees,
 * and every fact is read as them. Only then does Rahat's server say it begins
 * (long_leave_plan_begin(), migration 20261224150000: one writing at a time,
 * six a day for a leave), ask the model (lib/leave/rahat-plan-writer.ts) and
 * keep a plan that passed every check. A failed writing is recorded too, so
 * the page shows the plan by the school's rules and says so. Nothing is
 * handed over here: that is Apply (app/actions/leave-plan.ts).
 */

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

export const runtime = "nodejs";
// Two askings of the model of at most two minutes each, and the reads around them: five minutes, Vercel's default, stated.
export const maxDuration = 300;

const E = LEAVE_COPY.errors;

const answer = (body: { ok: true } | { ok: false; error: string }, status: number) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const refuse = (error: string, status: number) => answer({ ok: false, error }, status);

export async function POST(req: Request): Promise<Response> {
  if (!longLeavePlanEnabled()) return refuse(E.tryAgain, 404);
  const body: unknown = await req.json().catch(() => null);
  const input = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const { school, staffId, startsOn } = input;
  if (typeof school !== "string" || school.length === 0 || school.length > 100 || typeof staffId !== "string" || !isUuid(staffId) || typeof startsOn !== "string" || !isIsoDay(startsOn)) {
    return refuse(E.tryAgain, 400);
  }
  const gate = await staffForAction(school);
  if (!gate.ok) return gate.refusal === "sign_in" ? refuse(E.signIn, 401) : gate.refusal === "not_staff" ? refuse(E.notStaff, 403) : refuse(E.tryAgain, 502);
  const actor = gate.actor;
  const today = todayInIndia();
  try {
    const leave = (await readLongLeavesIPlan(actor, today)).find((l) => l.staffId === staffId && l.startsOn === startsOn);
    if (!leave) return refuse(E.planNotSeen, 403);
    const made = await readLongLeaveFacts(actor, leave, today, await schoolCalendars(actor.schoolId));
    if (!made) return refuse(E.planNothing, 409);

    const server = createAdminClient();
    const { data: writing, error: beginError } = await server.rpc("long_leave_plan_begin", {
      p_school: actor.schoolId,
      p_staff: leave.staffId,
      p_starts_on: leave.startsOn,
      p_from: madeFromText(made.from),
    });
    if (beginError) throw beginError;
    if (!writing) return refuse(E.planWriting, 409);

    const written = await writeRahatPlan(made.facts);
    if (!written.plan) console.error(`[long-leave-plan] no plan: ${written.failed}, ${written.problems.length} answers failed the checks`);
    const { data: saved, error: saveError } = await server.rpc("long_leave_plan_save", {
      p_writing: writing,
      // Null says it failed, and leaves the plan before it. The generated types know no null argument.
      p_plan: written.plan as never,
      p_model: (written.plan ? LONG_LEAVE_PLAN_MODEL : null) as never,
    });
    if (saveError) throw saveError;
    // Not kept: another writing began since, or the leave was declined or taken back meanwhile.
    return written.plan && saved ? answer({ ok: true }, 200) : refuse(E.planNotWritten, 502);
  } catch (err) {
    console.error("[long-leave-plan] writing the plan failed:", err);
    return refuse(E.tryAgain, 502);
  }
}
