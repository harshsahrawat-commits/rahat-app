/**
 * The parent's sign-in (docs/admissions.md, step 9): once an application is
 * accepted, the parent the family chose on the form ("for_sign_in") gets a
 * Rahat sign-in for the email they gave, ready to use, and a plain welcome
 * email with no link (#3). It runs right after accepting, and again from the
 * application's page when it failed ("Give the sign-in").
 *
 * The person became a guardian when the application was accepted
 * (admission_application_people.guardian_id, migration 20261005240000):
 *  - a guardian who already signs in (a brother's or sister's parent the
 *    office linked) keeps that sign-in; the child has joined it, and the
 *    welcome goes to the address that sign-in uses;
 *  - otherwise the email's sign-in is found or made (lib/auth/resolve-account.ts,
 *    the same as for staff) and put on the guardian. A parent with a child at
 *    another Rahat school, or who works at one, keeps the sign-in they have.
 *
 * Every link starts unconfirmed: the parent sees nothing of the child until
 * they say the child is theirs, which is what protects a family whose email
 * was mistyped on the form. The sign-in is put on the guardian through the
 * office's own session, so the table rules and the triggers decide (only
 * whoever admits children, and never a school admin's sign-in); only finding,
 * making or reading the account uses the secret key. A sign-in made here and then not
 * linked is removed again, as for staff. The ledger gets ids, never an email.
 *
 * Server-only on purpose, not a server action: it takes an actor the caller
 * has already checked holds "admit children".
 */

import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { resolveAccount } from "@/lib/auth/resolve-account";
import { sendParentWelcome } from "@/lib/email/parent-welcome";
import { recordEvent } from "@/lib/events";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TERMS } from "@/lib/terms";
import { childName } from "./applications";

const words = applicationCopy(DEFAULT_TERMS).parentSignIn.errors;

export type SignInOutcome = { ok: true; kind: "created" | "existing"; email: string; emailed: boolean } | { ok: false; error: string };

export async function giveParentSignIn(actor: StaffActor, applicationId: string): Promise<SignInOutcome> {
  const { supabase, schoolId } = actor;
  const [appRow, personRow, schoolRow] = await Promise.all([
    supabase
      .from("admission_applications")
      .select("id, status, student_id, first_name, last_name, class_level_id, session_id")
      .eq("id", applicationId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    supabase
      .from("admission_application_people")
      .select("id, full_name, email, guardian_id")
      .eq("application_id", applicationId)
      .eq("school_id", schoolId)
      .eq("for_sign_in", true)
      .maybeSingle(),
    supabase.from("schools").select("name").eq("id", schoolId).maybeSingle(),
  ]);
  if (appRow.error || personRow.error || schoolRow.error) return { ok: false, error: words.tryAgain };
  const app = appRow.data;
  const person = personRow.data;
  if (!app || app.status !== "accepted" || !app.student_id) return { ok: false, error: words.notAccepted };
  if (!person?.email || !person.guardian_id) return { ok: false, error: words.noEmail };

  const [guardianRow, childRow, classRow, sessionRow] = await Promise.all([
    supabase.from("guardians").select("id, user_id").eq("id", person.guardian_id).eq("school_id", schoolId).maybeSingle(),
    // The name the office recorded on accepting, which may correct the form's.
    supabase.from("students").select("full_name").eq("id", app.student_id).eq("school_id", schoolId).maybeSingle(),
    supabase.from("class_levels").select("name").eq("id", app.class_level_id).maybeSingle(),
    supabase.from("academic_sessions").select("name").eq("id", app.session_id).maybeSingle(),
  ]);
  if (guardianRow.error || !guardianRow.data) return { ok: false, error: words.tryAgain };
  const guardian = guardianRow.data;
  const email = person.email;
  const welcome = (kind: "new" | "existing", to: string) =>
    sendParentWelcome({
      kind,
      to,
      parentName: person.full_name,
      childName: childRow.data?.full_name ?? childName(app),
      school: schoolRow.data?.name ?? "",
      className: classRow.data?.name ?? "",
      sessionName: sessionRow.data?.name ?? "",
    });
  const record = (account: "created" | "existing" | "already", emailed: boolean) =>
    recordEvent(supabase, {
      schoolId,
      actorId: actor.staffId,
      entityType: "guardian",
      entityId: guardian.id,
      action: "guardian.sign_in_given",
      // Ids and facts only: the address never enters the ledger.
      payload: { application_id: app.id, student_id: app.student_id, account, emailed },
    });

  // A parent the school already had, who signs in: the child joined that
  // sign-in. The welcome goes to the address they sign in with, which is not
  // the form's when the office linked them by their mobile alone.
  if (guardian.user_id) {
    const to = (await signInAddress(guardian.user_id)) ?? email;
    const sent = await welcome("existing", to);
    await record("already", sent.ok);
    return { ok: true, kind: "existing", email: to, emailed: sent.ok };
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[parent-sign-in] admin client unavailable:", e);
    return { ok: false, error: words.unavailable };
  }
  const account = await resolveAccount(admin, email);
  if (account.kind === "failed") return { ok: false, error: account.error };

  // Compare-and-set through the office's own session: a sign-in someone gave a
  // moment ago is never overwritten.
  const linked = await supabase
    .from("guardians")
    .update({ user_id: account.userId })
    .eq("id", guardian.id)
    .eq("school_id", schoolId)
    .is("user_id", null)
    .select("id");
  if (linked.error || !linked.data || linked.data.length === 0) {
    if (account.kind === "created") {
      const undone = await admin.auth.admin.deleteUser(account.userId);
      if (undone.error) console.error("[parent-sign-in] could not undo the new sign-in:", undone.error);
    }
    if (!linked.error) return { ok: false, error: words.tryAgain };
    if (linked.error.hint === "parent_is_admin") return { ok: false, error: words.admin };
    if (linked.error.code === "23505") return { ok: false, error: words.otherParent };
    if (linked.error.code === "42501") return { ok: false, error: words.notAllowed };
    console.error("[parent-sign-in] link failed:", linked.error);
    return { ok: false, error: words.couldntSave };
  }

  const sent = await welcome(account.kind === "created" ? "new" : "existing", email);
  await record(account.kind, sent.ok);
  return { ok: true, kind: account.kind, email, emailed: sent.ok };
}

/**
 * The email address a sign-in uses, read with the secret key because only
 * the account service knows it; null when it can't be read, and the form's
 * email is used instead, which is the same address unless the office linked
 * the parent by their mobile.
 */
async function signInAddress(userId: string): Promise<string | null> {
  try {
    const found = await createAdminClient().auth.admin.getUserById(userId);
    if (found.error) throw found.error;
    return found.data.user?.email ?? null;
  } catch (e) {
    console.error("[parent-sign-in] couldn't read the sign-in's address:", e);
    return null;
  }
}
