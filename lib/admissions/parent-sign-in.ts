/**
 * The parent's sign-in (docs/admissions.md, steps 9 and 9a).
 *
 * Step 9: once an application is accepted, the parent the family chose on the
 * form ("for_sign_in") gets a Rahat sign-in for the email they gave, ready to
 * use, and a plain welcome email with no link (#3). It runs right after
 * accepting, and again from the application's page when it failed ("Give the
 * sign-in"). The person became a guardian when the application was accepted
 * (admission_application_people.guardian_id, migration 20261005240000):
 *  - a guardian who already signs in (a brother's or sister's parent the
 *    office linked) keeps that sign-in; the child has joined it, and the
 *    welcome goes to the address that sign-in uses;
 *  - otherwise the email's sign-in is found or made (lib/auth/resolve-account.ts,
 *    the same as for staff) and put on the guardian. A parent with a child at
 *    another Rahat school, or who works at one, keeps the sign-in they have.
 *
 * Step 9a, from the child's record (the owner, 6 October 2026): the office
 * corrects the email a parent signs in with, or gives the sign-in to the
 * child's other parent at the family's request, or takes it away. One parent
 * signs in for a child, so giving it to one takes it from the other; a
 * parent's sign-in covers all their children at the school, and the page says
 * so before anything changes.
 *
 * Every link starts unconfirmed, and a yes or no counts only for the sign-in
 * that gave it: the parent sees nothing of the child until they say the child
 * is theirs, which is what protects a family whose email was mistyped. When a
 * record's sign-in changes, the answers the old one gave are cleared (the
 * correction half of a wrong link, which the database leaves to whoever admits
 * children), so a parent a stranger refused shows on the child's record again.
 *
 * The sign-in is put on the guardian through the office's own session, so the
 * table rules and the triggers decide (only whoever admits children, and never
 * a school admin's sign-in); only finding, making or reading the account uses
 * the secret key. A sign-in made here and then not linked is removed again, as
 * for staff. The ledger gets ids, never an email.
 *
 * Server-only on purpose, not a server action: it takes an actor the caller
 * has already checked holds "admit children".
 */

import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { resolveAccount } from "@/lib/auth/resolve-account";
import { EMAIL_REGEX } from "@/lib/contact";
import { sendParentWelcome } from "@/lib/email/parent-welcome";
import { recordEvent } from "@/lib/events";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TERMS } from "@/lib/terms";
import { childName } from "./applications";
import { signInAddress } from "./parent-sign-in-state";

const words = applicationCopy(DEFAULT_TERMS).parentSignIn.errors;

export type SignInOutcome = { ok: true; kind: "created" | "existing"; email: string; emailed: boolean } | { ok: false; error: string };

type Supabase = StaffActor["supabase"];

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

  const [childRow, classRow, sessionRow] = await Promise.all([
    // The name the office recorded on accepting, which may correct the form's.
    supabase.from("students").select("full_name").eq("id", app.student_id).eq("school_id", schoolId).maybeSingle(),
    supabase.from("class_levels").select("name").eq("id", app.class_level_id).maybeSingle(),
    supabase.from("academic_sessions").select("name").eq("id", app.session_id).maybeSingle(),
  ]);
  return giveSignInOnAdmission(actor, {
    guardianId: person.guardian_id,
    email: person.email,
    parentName: person.full_name,
    childName: childRow.data?.full_name ?? childName(app),
    school: schoolRow.data?.name ?? "",
    className: classRow.data?.name ?? "",
    sessionName: sessionRow.data?.name ?? "",
    payload: { application_id: app.id, student_id: app.student_id },
  });
}

/**
 * The sign-in for a parent of a child just admitted, from an application
 * (step 9) or by "Admit a child" (step 9b). A record that already signs in
 * keeps its sign-in, and the child joins it: the welcome goes to the address
 * that sign-in uses, which is not the email given when the office linked the
 * parent by their mobile alone. Otherwise the email's sign-in is found or
 * made, and put on the record with that email. Then the welcome email, "has
 * admitted … to …".
 */
export async function giveSignInOnAdmission(
  actor: StaffActor,
  input: {
    guardianId: string;
    email: string;
    parentName: string;
    childName: string;
    school: string;
    className: string;
    sessionName: string;
    /** What the ledger line says the sign-in was for: ids only. */
    payload: Record<string, string>;
  },
): Promise<SignInOutcome> {
  const { supabase, schoolId } = actor;
  const guardianRow = await supabase.from("guardians").select("id, user_id").eq("id", input.guardianId).eq("school_id", schoolId).maybeSingle();
  if (guardianRow.error || !guardianRow.data) return { ok: false, error: words.tryAgain };
  const guardian = guardianRow.data;
  const email = input.email.trim().toLowerCase();
  const welcome = (kind: "new" | "existing", to: string) =>
    sendParentWelcome({
      kind,
      to,
      parentName: input.parentName,
      childName: input.childName,
      school: input.school,
      className: input.className,
      sessionName: input.sessionName,
    });
  const record = (account: "created" | "existing" | "already", emailed: boolean) =>
    recordEvent(supabase, {
      schoolId,
      actorId: actor.staffId,
      entityType: "guardian",
      entityId: guardian.id,
      action: "guardian.sign_in_given",
      // Ids and facts only: the address never enters the ledger.
      payload: { ...input.payload, account, emailed },
    });

  // A parent the school already had, who signs in: the child joined that sign-in.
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
  // moment ago is never overwritten. The record's email becomes the one the
  // sign-in is for.
  const linked = await supabase
    .from("guardians")
    .update({ user_id: account.userId, email })
    .eq("id", guardian.id)
    .eq("school_id", schoolId)
    .is("user_id", null)
    .select("id");
  if (linked.error || !linked.data || linked.data.length === 0) {
    if (account.kind === "created") await removeUnusedSignIn(admin, account.userId);
    return { ok: false, error: linked.error ? refusal(linked.error) : words.tryAgain };
  }
  await clearOldAnswers(supabase, schoolId, guardian.id, account.userId);

  const sent = await welcome(account.kind === "created" ? "new" : "existing", email);
  await record(account.kind, sent.ok);
  return { ok: true, kind: account.kind, email, emailed: sent.ok };
}

export type SetSignInOutcome =
  | { ok: true; kind: "created" | "existing"; email: string; emailed: boolean; movedFrom: string[] }
  | { ok: false; error: string };

/**
 * From the child's record (step 9a): give this parent of the child the sign-in
 * for this email, correcting the email if they already sign in with another,
 * and take it from the child's other parents. The record's email becomes this
 * one. Each write is a compare-and-set against what was read just before it.
 */
export async function setParentSignIn(
  actor: StaffActor,
  input: { studentId: string; guardianId: string; email: string },
): Promise<SetSignInOutcome> {
  const { supabase, schoolId } = actor;
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) return { ok: false, error: words.invalidEmail };

  const [linksRow, childRow, schoolRow] = await Promise.all([
    supabase.from("student_guardians").select("guardian_id").eq("school_id", schoolId).eq("student_id", input.studentId),
    supabase.from("students").select("full_name, archived_at").eq("id", input.studentId).eq("school_id", schoolId).maybeSingle(),
    supabase.from("schools").select("name").eq("id", schoolId).maybeSingle(),
  ]);
  if (linksRow.error || childRow.error || schoolRow.error) return { ok: false, error: words.tryAgain };
  const parentIds = [...new Set((linksRow.data ?? []).map((l) => l.guardian_id))];
  if (!childRow.data || !parentIds.includes(input.guardianId)) return { ok: false, error: words.notOnRecord };
  // A hidden record (an admission taken back as entered in error) names a child who never joined (#894).
  if (childRow.data.archived_at) return { ok: false, error: words.hiddenRecord };
  const parentsRow = await supabase.from("guardians").select("id, full_name, email, user_id").eq("school_id", schoolId).in("id", parentIds);
  if (parentsRow.error || !parentsRow.data) return { ok: false, error: words.tryAgain };
  const target = parentsRow.data.find((g) => g.id === input.guardianId);
  if (!target) return { ok: false, error: words.notOnRecord };
  const others = parentsRow.data.filter((g): g is typeof g & { user_id: string } => g.id !== target.id && Boolean(g.user_id));

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[parent-sign-in] admin client unavailable:", e);
    return { ok: false, error: words.unavailable };
  }
  const account = await resolveAccount(admin, email);
  if (account.kind === "failed") return { ok: false, error: account.error };
  // The same sign-in, written another way: there is nothing to move.
  if (account.userId === target.user_id) return { ok: false, error: words.unchanged };

  // The child's other parent signs in with this very email: they let go of it
  // first, since a sign-in is one parent's at a school.
  const sameSignIn = others.find((g) => g.user_id === account.userId);
  if (sameSignIn && !(await letGo(actor, sameSignIn.id, sameSignIn.user_id, input.studentId))) {
    return { ok: false, error: words.couldntSave };
  }

  // The sign-in onto this parent, with the email it is for.
  const put = supabase.from("guardians").update({ user_id: account.userId, email }).eq("id", target.id).eq("school_id", schoolId);
  const linked = await (target.user_id ? put.eq("user_id", target.user_id) : put.is("user_id", null)).select("id");
  if (linked.error || !linked.data || linked.data.length === 0) {
    if (account.kind === "created") await removeUnusedSignIn(admin, account.userId);
    return { ok: false, error: linked.error ? refusal(linked.error) : words.tryAgain };
  }
  await clearOldAnswers(supabase, schoolId, target.id, account.userId);

  const sent = await sendParentWelcome({
    kind: account.kind === "created" ? "new" : "existing",
    reason: "given",
    to: email,
    parentName: target.full_name,
    childName: childRow.data.full_name,
    school: schoolRow.data?.name ?? "",
    className: "",
    sessionName: "",
  });

  // One parent signs in for a child: the others let go.
  const movedFrom: string[] = sameSignIn ? [sameSignIn.full_name] : [];
  const stillSignIn: string[] = [];
  for (const g of others) {
    if (g.id === sameSignIn?.id) continue;
    ((await letGo(actor, g.id, g.user_id, input.studentId)) ? movedFrom : stillSignIn).push(g.full_name);
  }

  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "guardian",
    entityId: target.id,
    action: "guardian.sign_in_given",
    // Ids and facts only: no address, no account.
    payload: {
      student_id: input.studentId,
      account: account.kind,
      emailed: sent.ok,
      corrected: Boolean(target.user_id),
      moved_from: others.filter((g) => movedFrom.includes(g.full_name)).map((g) => g.id),
    },
  });
  if (stillSignIn.length > 0) return { ok: false, error: words.stillSignsIn(stillSignIn.join(" and ")) };
  return { ok: true, kind: account.kind, email, emailed: sent.ok, movedFrom };
}

export type ResendOutcome = { ok: true; email: string; emailed: boolean } | { ok: false; error: string };

/**
 * The welcome email again, to the address a parent of the child signs in with
 * (requests, R9: the office's "Send it again?" when a family says the sign-in
 * never arrived). Nothing about the sign-in changes; the email says the
 * school has given them a Rahat sign-in for the child and how to sign in. The
 * ledger gets ids and whether it went, never the address.
 */
export async function resendParentWelcome(actor: StaffActor, input: { studentId: string; guardianId: string }): Promise<ResendOutcome> {
  const { supabase, schoolId } = actor;
  const [linkRow, childRow, schoolRow, parentRow] = await Promise.all([
    supabase
      .from("student_guardians")
      .select("guardian_id")
      .eq("school_id", schoolId)
      .eq("student_id", input.studentId)
      .eq("guardian_id", input.guardianId)
      .maybeSingle(),
    supabase.from("students").select("full_name, archived_at").eq("id", input.studentId).eq("school_id", schoolId).maybeSingle(),
    supabase.from("schools").select("name").eq("id", schoolId).maybeSingle(),
    supabase.from("guardians").select("full_name, user_id").eq("id", input.guardianId).eq("school_id", schoolId).maybeSingle(),
  ]);
  if (linkRow.error || childRow.error || schoolRow.error || parentRow.error) return { ok: false, error: words.tryAgain };
  if (!linkRow.data || !childRow.data || !parentRow.data) return { ok: false, error: words.notOnRecord };
  // No welcome names a child whose admission was taken back (#894).
  if (childRow.data.archived_at) return { ok: false, error: words.hiddenRecord };
  if (!parentRow.data.user_id) return { ok: false, error: words.noSignIn };
  const to = await signInAddress(parentRow.data.user_id);
  if (!to) return { ok: false, error: words.unavailable };

  const sent = await sendParentWelcome({
    kind: "new",
    reason: "given",
    to,
    parentName: parentRow.data.full_name,
    childName: childRow.data.full_name,
    school: schoolRow.data?.name ?? "",
    className: "",
    sessionName: "",
  });
  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "guardian",
    entityId: input.guardianId,
    action: "guardian.welcome_sent_again",
    // Ids and facts only: the address never enters the ledger.
    payload: { student_id: input.studentId, emailed: sent.ok },
  });
  return { ok: true, email: to, emailed: sent.ok };
}

/**
 * Take a parent's sign-in off their record (step 9a, "Take the sign-in away";
 * app/actions/guardians.ts). The record and the family stay, and the sign-in
 * itself is not deleted: it may be a parent's at another Rahat school.
 */
export async function takeParentSignInAway(
  actor: StaffActor,
  guardianId: string,
): Promise<{ ok: true } | { ok: false; reason: "gone" | "none" | "unreachable" | "failed" }> {
  const { supabase, schoolId } = actor;
  const row = await supabase.from("guardians").select("id, user_id").eq("id", guardianId).eq("school_id", schoolId).maybeSingle();
  if (row.error) return { ok: false, reason: "unreachable" };
  if (!row.data) return { ok: false, reason: "gone" };
  if (!row.data.user_id) return { ok: false, reason: "none" };
  const cleared = await supabase
    .from("guardians")
    .update({ user_id: null })
    .eq("id", guardianId)
    .eq("school_id", schoolId)
    .eq("user_id", row.data.user_id)
    .select("id");
  if (cleared.error) {
    console.error("[parent-sign-in] sign-in removal failed:", cleared.error);
    return { ok: false, reason: "failed" };
  }
  // Zero rows: someone changed it a moment ago. Never report a removal that did not happen.
  if (!cleared.data || cleared.data.length === 0) return { ok: false, reason: "none" };
  await clearOldAnswers(supabase, schoolId, guardianId, null);
  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "guardian",
    entityId: guardianId,
    action: "guardian.account_unlinked",
    payload: { guardian_id: guardianId, unlinked_count: cleared.data.length },
  });
  return { ok: true };
}

/** One of the child's other parents lets go of their sign-in, as part of giving it to another. */
async function letGo(actor: StaffActor, guardianId: string, userId: string, studentId: string): Promise<boolean> {
  const { supabase, schoolId } = actor;
  const cleared = await supabase
    .from("guardians")
    .update({ user_id: null })
    .eq("id", guardianId)
    .eq("school_id", schoolId)
    .eq("user_id", userId)
    .select("id");
  if (cleared.error || !cleared.data || cleared.data.length === 0) {
    if (cleared.error) console.error("[parent-sign-in] the other parent's sign-in couldn't be taken away:", cleared.error);
    return false;
  }
  await clearOldAnswers(supabase, schoolId, guardianId, null);
  await recordEvent(supabase, {
    schoolId,
    actorId: actor.staffId,
    entityType: "guardian",
    entityId: guardianId,
    action: "guardian.account_unlinked",
    payload: { guardian_id: guardianId, unlinked_count: 1, student_id: studentId, moved: true },
  });
  return true;
}

/**
 * The yeses and noes on a record's links given by a sign-in it no longer
 * carries, cleared (keeping only `keep`'s own): a no hides the parent from
 * the child's record whoever said it (child_family_contacts), and the new
 * person is asked again anyway. The ledger keeps what was answered. Best
 * effort: what a parent may see never depends on it, since an answer counts
 * only for the sign-in that gave it.
 */
async function clearOldAnswers(supabase: Supabase, schoolId: string, guardianId: string, keep: string | null) {
  const confirmed = supabase
    .from("student_guardians")
    .update({ confirmed_at: null, confirmed_by: null })
    .eq("school_id", schoolId)
    .eq("guardian_id", guardianId)
    .not("confirmed_by", "is", null);
  const denied = supabase
    .from("student_guardians")
    .update({ denied_at: null, denied_by: null })
    .eq("school_id", schoolId)
    .eq("guardian_id", guardianId)
    .not("denied_by", "is", null);
  const [c, d] = await Promise.all([keep ? confirmed.neq("confirmed_by", keep) : confirmed, keep ? denied.neq("denied_by", keep) : denied]);
  if (c.error || d.error) console.error("[parent-sign-in] couldn't clear the old answers:", c.error ?? d.error);
}

/** The words for a link the database refused, by the reason it gave. */
function refusal(error: { code?: string; hint?: string | null }): string {
  if (error.hint === "parent_is_admin") return words.admin;
  if (error.hint === "rahat_team_account") return words.notForFamilies;
  if (error.code === "23505") return words.otherParent;
  if (error.code === "42501") return words.notAllowed;
  console.error("[parent-sign-in] link failed:", error);
  return words.couldntSave;
}

/** A sign-in made a moment ago that could not be put on the record goes again, as for staff. */
async function removeUnusedSignIn(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const undone = await admin.auth.admin.deleteUser(userId);
  if (undone.error) console.error("[parent-sign-in] could not undo the new sign-in:", undone.error);
}
