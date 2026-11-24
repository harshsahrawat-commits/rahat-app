"use server";

/**
 * The office's decisions on an application (docs/admissions.md, step 7):
 * move it one step (under review, waiting list, seat offered, declined,
 * withdrawn, reopened), and record the admission test result for Classes IX
 * and XI. The owner decided on 5 October 2026 that whoever holds "admit
 * children" (pupils.admit) decides, and the admin holds it too since #1025
 * (the owner, 21 November 2026); the database
 * holds the same rule (decide_admission_application and
 * record_application_test_result, migration 20261005200000), and the checks
 * here come first so a refusal arrives in plain words.
 *
 * A decline or a seat offered emails the family's sign-in address, after the
 * decision is saved and best effort; the answer says whether it went. The
 * school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { childName, NEXT_STEPS, STATUSES, type Status } from "@/lib/admissions/applications";
import { sendDecisionEmail } from "@/lib/email/application-decision";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = applicationCopy(DEFAULT_TERMS).errors;

export type DecisionResult =
  | { ok: true; emailedTo: string | null; emailFailed: boolean }
  | { ok: false; error: string; field?: "note" | "result" };

type Gate = { ok: true; actor: StaffActor } | { ok: false; error: string };

/** Whoever holds "admit children" in the school from the address; not the admin, who only sees. */
async function gate(slug: string): Promise<Gate> {
  const g = await staffForAction(slug);
  if (!g.ok) return { ok: false, error: g.refusal === "try_again" ? words.tryAgain : g.refusal === "sign_in" ? words.signIn : words.notAllowed };
  if (!can(g.actor, "pupils.admit")) return { ok: false, error: words.notAllowed };
  return g;
}

function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): { ok: false; error: string } {
  if (error.hint === "application_moved") return { ok: false, error: words.moved };
  if (error.hint === "application_step_invalid") return { ok: false, error: words.invalid };
  if (error.hint === "application_unknown") return { ok: false, error: words.gone };
  if (error.hint === "application_decide_not_allowed" || error.code === "42501") return { ok: false, error: words.notAllowed };
  if (error.hint === "application_no_test") return { ok: false, error: words.noTest };
  console.error(`[admission-decisions] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

const isStatus = (s: string): s is Status => (STATUSES as readonly string[]).includes(s);

/** Moves an application from the status it was read at to the next one, and emails the family for a decline or an offer. */
export async function decideApplication(
  slug: string,
  applicationId: string,
  from: string,
  to: string,
  note: string,
): Promise<DecisionResult> {
  if (!isUuid(applicationId) || !isStatus(from) || !isStatus(to)) return { ok: false, error: words.gone };
  if (!NEXT_STEPS[from].includes(to)) return { ok: false, error: words.invalid };
  const tidied = note.trim().replace(/\s+/g, " ");
  if (tidied.length > 500) return { ok: false, error: words.noteTooLong, field: "note" };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { actor } = g;

  const { error } = await actor.supabase.rpc("decide_admission_application", {
    p_application_id: applicationId,
    p_from: from,
    p_to: to,
    p_note: tidied || undefined,
  });
  if (error) return refusal(error, "decide");
  revalidatePath("/[school]", "layout");

  if (to !== "declined" && to !== "offered") return { ok: true, emailedTo: null, emailFailed: false };
  return { ok: true, ...(await emailFamily(actor, applicationId, to, tidied || null)) };
}

/** The decline or offer email to the family's sign-in address; never throws. */
async function emailFamily(
  actor: StaffActor,
  applicationId: string,
  kind: "declined" | "offered",
  reason: string | null,
): Promise<{ emailedTo: string | null; emailFailed: boolean }> {
  try {
    const [app, person, school] = await Promise.all([
      actor.supabase
        .from("admission_applications")
        .select("reference, first_name, last_name, session_id, class_level_id")
        .eq("id", applicationId)
        .eq("school_id", actor.schoolId)
        .maybeSingle(),
      actor.supabase
        .from("admission_application_people")
        .select("full_name, email")
        .eq("application_id", applicationId)
        .eq("school_id", actor.schoolId)
        .eq("for_sign_in", true)
        .maybeSingle(),
      actor.supabase.from("schools").select("name").eq("id", actor.schoolId).maybeSingle(),
    ]);
    if (app.error || person.error || school.error || !app.data || !person.data?.email || !school.data) {
      return { emailedTo: null, emailFailed: true };
    }
    const [session, klass] = await Promise.all([
      actor.supabase.from("academic_sessions").select("name").eq("id", app.data.session_id).maybeSingle(),
      actor.supabase.from("class_levels").select("name").eq("id", app.data.class_level_id).maybeSingle(),
    ]);
    const sent = await sendDecisionEmail(kind, {
      to: person.data.email,
      parentName: person.data.full_name,
      childName: childName(app.data),
      school: school.data.name,
      className: klass.data?.name ?? "",
      sessionName: session.data?.name ?? "",
      reference: app.data.reference,
      reason,
    });
    return sent.ok ? { emailedTo: person.data.email, emailFailed: false } : { emailedTo: null, emailFailed: true };
  } catch (err) {
    console.error("[admission-decisions] email failed (the decision is saved):", err);
    return { emailedTo: null, emailFailed: true };
  }
}

/** Sets or clears the admission test result of a Class IX or XI application. */
export async function saveTestResult(slug: string, applicationId: string, result: string): Promise<DecisionResult> {
  if (!isUuid(applicationId)) return { ok: false, error: words.gone };
  const tidied = result.trim().replace(/\s+/g, " ");
  if (tidied.length > 200) return { ok: false, error: words.resultTooLong, field: "result" };
  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("record_application_test_result", {
    p_application_id: applicationId,
    p_result: tidied,
  });
  if (error) return refusal(error, "test result");
  revalidatePath("/[school]", "layout");
  return { ok: true, emailedTo: null, emailFailed: false };
}
