"use server";

/**
 * School set-up: the school's staff and their designations (docs/staff-kinds.md;
 * docs/school-architecture.md, parts 7, 10 and 13, step 4a). The admin adds a
 * member of staff with a kind of account, and Rahat creates their sign-in
 * ready to use (a six-digit code, never a link) and emails them a plain
 * welcome; edits a person's kind, designation and dates; removes a person;
 * and can sign a person out of every device.
 *
 * Every action re-checks who is asking (gateAdmin) and writes through the
 * admin's own Supabase session, so row-level security and the migration's
 * triggers (20260929120000) still decide. The sign-in itself needs the admin
 * client: public.auth_account_id and public.auth_end_sessions are service
 * role only, and creating an auth user is an admin API call. They are reached
 * only after the gate, and only for a person of the admin's own school.
 *
 * NOT ONE TRANSACTION. Creating the sign-in and inserting the staff row are
 * two steps. If the row is refused after Rahat created the account, the
 * account is deleted again; an account that already existed is never touched.
 * Removing a person is two steps too: the row goes first, then their sessions
 * end, so a removal the database refuses signs nobody out (#900).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { staffCopy } from "@/app/[school]/admin/staff/copy";
import { readGivenBack } from "@/app/[school]/admin/staff/[staffId]/leaving-read";
import { readResponsibilityKinds } from "@/app/[school]/admin/staff/read";
import { resolveAccount } from "@/lib/auth/resolve-account";
import { EMAIL_REGEX } from "@/lib/contact";
import { sendStaffWelcome } from "@/lib/email/staff-welcome";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { dayInWords } from "@/lib/school/dates";
import { OFFICE_KEY } from "@/lib/school/departments";
import { cameBackWords } from "@/lib/school/leaving-stands";
import { isUuid } from "@/lib/school/sessions";
import { emptyDepartmentOf, setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupField, SetupResult, SetupResultWithNote } from "@/lib/school/setup-result";
import { cleanName } from "@/lib/school/validate";
import { createAdminClient } from "@/lib/supabase/admin";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

const copy = staffCopy(DEFAULT_TERMS);

type Refusal = { ok: false; error: string; field?: SetupField };

export type StaffInput = {
  name: string;
  email: string;
  kindId: string;
  designationId: string | null;
  joinedOn: string | null;
};

export type StaffEdit = {
  name: string;
  kindId: string;
  designationId: string | null;
  joinedOn: string | null;
  leftOn: string | null;
};

export type AddStaffResult =
  | { ok: true; id: string; signIn: "created" | "existing" | "none"; emailed: boolean }
  | Refusal;

export type SignOutResult = { ok: true; sessions: number } | Refusal;

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-staff] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function cleanDate(value: string | null | undefined): { ok: true; date: string | null } | { ok: false } {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return { ok: true, date: null };
  if (!DATE.test(trimmed) || Number.isNaN(Date.parse(trimmed))) return { ok: false };
  return { ok: true, date: trimmed };
}

/** The refusal a staff write's error means, in words. */
function staffRefusal(
  error: { code?: string; message?: string; hint?: string; details?: string },
  where: string,
  emptiedBy?: "joinedOn" | "leftOn" | "kind",
): Refusal {
  switch (setupErrorKind(error)) {
    case "department_would_be_empty": {
      // A last day, a joining day moved later, or removing the person, would
      // leave a switched-on department with nobody (20261120220000); so would
      // a kind of account with no sign-in, since only someone who can sign in
      // keeps a department staffed (#901, 20261121180000). Its code is 23514
      // too, so it is read before "invalid" turns it into a date the wrong
      // way round. `emptiedBy` is the field the words sit under.
      const { department, key, from } = emptyDepartmentOf(error);
      const day = from ? dayInWords(from) : null;
      const words =
        emptiedBy === "kind"
          ? copy.errors.kindWouldEmptyDepartment(department, day, key === OFFICE_KEY)
          : copy.errors.departmentWouldBeEmpty(department, day, key === OFFICE_KEY);
      return emptiedBy ? { ok: false, error: words, field: emptiedBy } : { ok: false, error: words };
    }
    case "staff_in_operations_department": {
      // A teacher is in none of the Office, Finance, HR and IT, and the admin in the Office alone (Harsh, 26
      // December 2026, 20261226140000): their place there ends before they move to such a kind.
      const { department, key, from } = emptyDepartmentOf(error);
      return { ok: false, error: copy.errors.kindNotInDepartment(department, key === OFFICE_KEY, from ? dayInWords(from) : null), field: "kind" };
    }
    case "kind_required":
      return { ok: false, error: copy.errors.kindRequired, field: "kind" };
    case "kind_retired":
      return { ok: false, error: copy.errors.kindRetired, field: "kind" };
    case "kind_no_sign_in":
      return { ok: false, error: copy.errors.kindNoSignIn, field: "kind" };
    case "kind_moves_school":
      return { ok: false, error: copy.errors.kindRequired, field: "kind" };
    case "designation_moves_school":
      return { ok: false, error: copy.errors.gone, field: "designation" };
    case "designation_kind_mismatch":
      // The screen checks the title first (titleRefusal); this is the
      // database saying the same when the kind changed underneath.
      return { ok: false, error: copy.errors.titleOfAnotherKind(""), field: "designation" };
    case "staff_left_before_joined":
    case "invalid":
      return { ok: false, error: copy.errors.leftBeforeJoined, field: "leftOn" };
    case "duplicate":
      return { ok: false, error: copy.errors.alreadyStaff, field: "email" };
    case "rahat_team_account":
      // The address signs in an account that belongs to no school, and the
      // database keeps it that way (rahat_team_account_guard()).
      return { ok: false, error: copy.errors.emailNotForSchools, field: "email" };
    case "in_use":
      // A teaching assignment or a responsibility still points at the person
      // (step 4b): those records stay, so the person cannot simply vanish.
      return { ok: false, error: copy.errors.holdsAssignments };
    case "not_admin":
      return /last admin/i.test(error.message ?? "")
        ? { ok: false, error: copy.errors.lastAdmin }
        : { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

async function kindOf(actor: AdminActor, kindId: string) {
  const res = await actor.supabase
    .from("staff_kinds")
    .select("id, name, status, no_sign_in")
    .eq("id", kindId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  return res;
}

/**
 * A post title tied to a kind is given only to people on that kind (#225): a
 * PGT is a teacher. A title the school tied to no kind goes with any kind.
 * Null when the title fits; otherwise the refusal.
 */
async function titleRefusal(actor: AdminActor, designationId: string | null, kindId: string): Promise<Refusal | null> {
  if (!designationId) return null;
  const title = await actor.supabase
    .from("staff_designations")
    .select("kind_id")
    .eq("id", designationId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (title.error) return { ok: false, error: COULDNT_REACH };
  if (!title.data) return { ok: false, error: copy.errors.gone, field: "designation" };
  if (!title.data.kind_id || title.data.kind_id === kindId) return null;
  const owner = await actor.supabase.from("staff_kinds").select("name").eq("id", title.data.kind_id).maybeSingle();
  return { ok: false, error: copy.errors.titleOfAnotherKind(owner.data?.name ?? ""), field: "designation" };
}

// ─── staff ───────────────────────────────────────────────────────────────────

export async function addStaffMember(slug: string, input: StaffInput): Promise<AddStaffResult> {
  const name = cleanName(input?.name);
  if (!name) return { ok: false, error: copy.errors.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.fullName)) return { ok: false, error: copy.errors.nameTooLong, field: "name" };
  if (!isUuid(input?.kindId ?? "")) return { ok: false, error: copy.errors.kindRequired, field: "kind" };
  const designationId = input?.designationId ? input.designationId : null;
  if (designationId && !isUuid(designationId)) return { ok: false, error: copy.errors.gone, field: "designation" };
  const joined = cleanDate(input?.joinedOn);
  if (!joined.ok) return { ok: false, error: copy.errors.badDate, field: "joinedOn" };
  const email = (input?.email ?? "").trim().toLowerCase();

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const kind = await kindOf(actor, input.kindId);
  if (kind.error) return failed("kind read", kind.error);
  if (!kind.data) return { ok: false, error: copy.errors.kindRequired, field: "kind" };
  if (kind.data.status === "retired") return { ok: false, error: copy.errors.kindRetired, field: "kind" };
  const wrongTitle = await titleRefusal(actor, designationId, kind.data.id);
  if (wrongTitle) return wrongTitle;

  let userId: string | null = null;
  let signIn: "created" | "existing" | "none" = "none";
  if (kind.data.no_sign_in) {
    if (email) return { ok: false, error: copy.errors.emailNotNeeded, field: "email" };
  } else {
    if (!email) return { ok: false, error: copy.errors.emailRequired, field: "email" };
    if (!EMAIL_REGEX.test(email)) return { ok: false, error: copy.errors.emailInvalid, field: "email" };
    let admin: ReturnType<typeof createAdminClient>;
    try {
      admin = createAdminClient();
    } catch (e) {
      console.error("[setup-staff] admin client unavailable:", e);
      return { ok: false, error: copy.errors.signInsUnavailable };
    }
    const account = await resolveAccount(admin, email);
    if (account.kind === "failed") return { ok: false, error: account.error, field: "email" };
    userId = account.userId;
    signIn = account.kind;

    const inserted = await actor.supabase
      .from("staff")
      .insert({
        school_id: actor.schoolId,
        user_id: userId,
        // Derived from the kind by the database; a value is required by the column.
        role: "custom",
        kind_id: kind.data.id,
        designation_id: designationId,
        joined_on: joined.date,
        full_name: name,
        email,
      })
      .select("id")
      .single();
    if (inserted.error) {
      if (account.kind === "created") {
        const undone = await admin.auth.admin.deleteUser(userId);
        if (undone.error) console.error("[setup-staff] could not undo the new sign-in:", undone.error);
      }
      return staffRefusal(inserted.error, "staff insert");
    }
    const school = await actor.supabase.from("schools").select("name").eq("id", actor.schoolId).maybeSingle();
    const sent = await sendStaffWelcome({
      to: email,
      name,
      school: school.data?.name ?? "Your school",
      existingAccount: account.kind === "existing",
    });
    await recordEvent(actor.supabase, {
      schoolId: actor.schoolId,
      actorId: actor.staffId,
      entityType: "staff",
      entityId: inserted.data.id,
      action: "staff.created",
      payload: { kind_id: kind.data.id, sign_in: signIn, emailed: sent.ok },
    });
    revalidatePath("/[school]", "layout");
    return { ok: true, id: inserted.data.id, signIn, emailed: sent.ok };
  }

  const inserted = await actor.supabase
    .from("staff")
    .insert({
      school_id: actor.schoolId,
      user_id: null,
      role: "custom",
      kind_id: kind.data.id,
      designation_id: designationId,
      joined_on: joined.date,
      full_name: name,
      email: null,
    })
    .select("id")
    .single();
  if (inserted.error) return staffRefusal(inserted.error, "staff insert");
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff",
    entityId: inserted.data.id,
    action: "staff.created",
    payload: { kind_id: kind.data.id, sign_in: "none" },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: inserted.data.id, signIn: "none", emailed: false };
}

/**
 * Whether saving `kindId` moves the person to a kind of account with no
 * sign-in from another kind: what a department's never-empty rule then asks
 * (#901). Read after the database refused, so the row still holds the old
 * kind; a failed read answers no, and the words fall back to the day fields.
 */
async function kindStopsSignIn(actor: AdminActor, staffId: string, kindId: string): Promise<boolean> {
  const [personRes, kindRes] = await Promise.all([
    actor.supabase.from("staff").select("kind_id").eq("id", staffId).eq("school_id", actor.schoolId).maybeSingle(),
    actor.supabase.from("staff_kinds").select("no_sign_in").eq("id", kindId).eq("school_id", actor.schoolId).maybeSingle(),
  ]);
  if (personRes.error || kindRes.error || !personRes.data || !kindRes.data) return false;
  return kindRes.data.no_sign_in && personRes.data.kind_id !== kindId;
}

/**
 * A saved edit, with what it gave back when it moved the person's last day
 * later or cleared it (cameBackWords(), lib/school/leaving-stands.ts; #921),
 * or null when it gave back nothing.
 */
export type StaffEditResult = { ok: true; id: string; backWords: string | null } | Refusal;

/**
 * What the save at `at` gave back, or left ended, of what the person's last
 * day had ended, in words. The save has happened by then, so a failed read
 * only loses the sentence: it is logged and answers null.
 */
async function givenBack(actor: AdminActor, staffId: string, at: string): Promise<string | null> {
  try {
    const labels = new Map((await readResponsibilityKinds(actor.supabase, actor.schoolId)).map((k) => [k.code, k.label] as const));
    return cameBackWords(await readGivenBack(actor.supabase, actor.schoolId, staffId, at, labels));
  } catch (e) {
    console.error("[setup-staff] what came back could not be read:", e);
    return null;
  }
}

export async function updateStaffMember(slug: string, staffId: string, input: StaffEdit): Promise<StaffEditResult> {
  const name = cleanName(input?.name);
  if (!name) return { ok: false, error: copy.errors.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.fullName)) return { ok: false, error: copy.errors.nameTooLong, field: "name" };
  if (!isUuid(staffId)) return { ok: false, error: copy.errors.gone };
  if (!isUuid(input?.kindId ?? "")) return { ok: false, error: copy.errors.kindRequired, field: "kind" };
  const designationId = input?.designationId ? input.designationId : null;
  if (designationId && !isUuid(designationId)) return { ok: false, error: copy.errors.gone, field: "designation" };
  const joined = cleanDate(input?.joinedOn);
  if (!joined.ok) return { ok: false, error: copy.errors.badDate, field: "joinedOn" };
  const left = cleanDate(input?.leftOn);
  if (!left.ok) return { ok: false, error: copy.errors.badDate, field: "leftOn" };
  if (joined.date && left.date && left.date < joined.date) {
    return { ok: false, error: copy.errors.leftBeforeJoined, field: "leftOn" };
  }

  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const wrongTitle = await titleRefusal(actor, designationId, input.kindId);
  if (wrongTitle) return wrongTitle;

  const { data, error } = await actor.supabase
    .from("staff")
    .update({
      full_name: name,
      kind_id: input.kindId,
      designation_id: designationId,
      joined_on: joined.date,
      left_on: left.date,
    })
    .eq("id", staffId)
    .eq("school_id", actor.schoolId)
    .select("id, updated_at");
  if (error) {
    // A department left with nobody: by the kind, when it is changed to one
    // with no sign-in (#901); otherwise by the last day, or, with no last day
    // to save, by the joining day.
    const byKind = setupErrorKind(error) === "department_would_be_empty" && (await kindStopsSignIn(actor, staffId, input.kindId));
    return staffRefusal(error, "staff update", byKind ? "kind" : left.date ? "leftOn" : "joinedOn");
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff",
    entityId: staffId,
    action: "staff.updated",
    payload: { kind_id: input.kindId, designation_id: designationId, joined_on: joined.date, left_on: left.date },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: staffId, backWords: await givenBack(actor, staffId, data[0].updated_at) };
}

/** The sign-in of a person of the admin's school, and the admin client that can end its sessions (none for a person with no sign-in). */
async function signInOf(
  actor: AdminActor,
  staffId: string,
): Promise<{ ok: true; userId: string; admin: ReturnType<typeof createAdminClient> } | { ok: true; userId: null } | Refusal> {
  const person = await actor.supabase
    .from("staff")
    .select("id, user_id")
    .eq("id", staffId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (person.error) return failed("staff read", person.error);
  if (!person.data) return { ok: false, error: copy.errors.gone };
  if (!person.data.user_id) return { ok: true, userId: null };
  try {
    return { ok: true, userId: person.data.user_id, admin: createAdminClient() };
  } catch (e) {
    console.error("[setup-staff] admin client unavailable:", e);
    return { ok: false, error: copy.errors.signInsUnavailable };
  }
}

/** Ends every session of one sign-in. Returns how many ended. */
async function endSessionsOf(admin: ReturnType<typeof createAdminClient>, userId: string): Promise<{ ok: true; sessions: number } | Refusal> {
  const ended = await admin.rpc("auth_end_sessions", { target: userId });
  if (ended.error) return failed("auth_end_sessions", ended.error);
  return { ok: true, sessions: typeof ended.data === "number" ? ended.data : 0 };
}

/** Ends every session of a person of the admin's school. Returns how many ended. */
async function endSessions(actor: AdminActor, staffId: string): Promise<{ ok: true; sessions: number; userId: string | null } | Refusal> {
  const signIn = await signInOf(actor, staffId);
  if (!signIn.ok) return signIn;
  if (signIn.userId === null) return { ok: true, sessions: 0, userId: null };
  const ended = await endSessionsOf(signIn.admin, signIn.userId);
  if (!ended.ok) return ended;
  return { ok: true, sessions: ended.sessions, userId: signIn.userId };
}

export async function signOutEverywhere(slug: string, staffId: string): Promise<SignOutResult> {
  if (!isUuid(staffId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const ended = await endSessions(actor, staffId);
  if (!ended.ok) return ended;
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff",
    entityId: staffId,
    action: "staff.signed_out_everywhere",
    payload: { sessions: ended.sessions },
  });
  return { ok: true, sessions: ended.sessions };
}

export async function removeStaffMember(slug: string, staffId: string): Promise<SetupResultWithNote> {
  if (!isUuid(staffId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // Who they sign in as is read before the row goes, and a copy of Rahat
  // that can't end sessions removes nobody who can sign in.
  const signIn = await signInOf(actor, staffId);
  if (!signIn.ok) return signIn;

  // The removal first, so one the database refuses (they still teach, the
  // last of a department, the last admin) signs nobody out (#900).
  const { data, error } = await actor.supabase
    .from("staff")
    .delete()
    .eq("id", staffId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) return staffRefusal(error, "staff delete");
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  // Then every session ends, so a removed person is not left signed in. The
  // school's pages already refuse them, since the database reads the staff
  // row on every request. If the sign-out fails, the removal still stands
  // (a Rahat bar card counts it as done) and the admin reads a note saying so.
  const ended = signIn.userId === null ? ({ ok: true, sessions: 0 } as const) : await endSessionsOf(signIn.admin, signIn.userId);

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff",
    entityId: staffId,
    action: "staff.removed",
    payload: { sessions_ended: ended.ok ? ended.sessions : null },
  });
  revalidatePath("/[school]", "layout");
  return ended.ok ? { ok: true, id: staffId } : { ok: true, id: staffId, note: copy.errors.notSignedOut };
}

// ─── designations ────────────────────────────────────────────────────────────

function checkDesignation(input: string): { ok: true; name: string } | Refusal {
  const name = cleanName(input);
  if (!name) return { ok: false, error: copy.errors.designationRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.designationName)) return { ok: false, error: copy.errors.designationTooLong, field: "name" };
  return { ok: true, name };
}

function designationRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "duplicate":
      return { ok: false, error: copy.errors.designationDuplicate, field: "name" };
    case "in_use":
      return { ok: false, error: copy.errors.designationInUse };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

export async function addDesignation(slug: string, input: string): Promise<SetupResult> {
  const checked = checkDesignation(input);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const count = await actor.supabase
    .from("staff_designations")
    .select("id", { count: "exact", head: true })
    .eq("school_id", actor.schoolId);
  const { data, error } = await actor.supabase
    .from("staff_designations")
    .insert({ school_id: actor.schoolId, name: checked.name, sort_order: (count.count ?? 0) + 1 })
    .select("id")
    .single();
  if (error) return designationRefusal(error, "designation insert");
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_designation",
    entityId: data.id,
    action: "staff_designation.created",
    payload: { name: checked.name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data.id };
}

export async function renameDesignation(slug: string, designationId: string, input: string): Promise<SetupResult> {
  const checked = checkDesignation(input);
  if (!checked.ok) return checked;
  if (!isUuid(designationId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const { data, error } = await actor.supabase
    .from("staff_designations")
    .update({ name: checked.name })
    .eq("id", designationId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) return designationRefusal(error, "designation rename");
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_designation",
    entityId: designationId,
    action: "staff_designation.renamed",
    payload: { name: checked.name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: designationId };
}

async function setDesignationArchived(slug: string, designationId: string, archived: boolean): Promise<SetupResult> {
  if (!isUuid(designationId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const { data, error } = await actor.supabase
    .from("staff_designations")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", designationId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) return designationRefusal(error, archived ? "designation archive" : "designation restore");
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_designation",
    entityId: designationId,
    action: archived ? "staff_designation.archived" : "staff_designation.restored",
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: designationId };
}

export async function archiveDesignation(slug: string, designationId: string): Promise<SetupResult> {
  return setDesignationArchived(slug, designationId, true);
}

export async function restoreDesignation(slug: string, designationId: string): Promise<SetupResult> {
  return setDesignationArchived(slug, designationId, false);
}

export async function removeDesignation(slug: string, designationId: string): Promise<SetupResult> {
  if (!isUuid(designationId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const { data, error } = await actor.supabase
    .from("staff_designations")
    .delete()
    .eq("id", designationId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) return designationRefusal(error, "designation delete");
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "staff_designation",
    entityId: designationId,
    action: "staff_designation.removed",
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: designationId };
}
