"use server";

/**
 * A person's own details (#225; the owner, 3 October 2026): their name and
 * phone change at once; their sign-in email changes only after they type a
 * code sent to the NEW address, and then the old address gets a plain notice
 * and the school's admins are told.
 *
 * Every action re-fetches the signed-in person (getUser) and writes through
 * their own session. The database decides what they may change on their own
 * staff row (policy staff_update_self and staff_role_write_guard, migration
 * 20261003120000): their name and phone, and their email only to the address
 * they sign in with, never their kind, title, dates or sign-in. A parent's
 * name and phone are changed on their child's page, under Details, and the
 * email a parent signs in with is the school office's to change, on the
 * child's record (audit F-011; the families plan, P4): a person with no staff
 * row is not sent a code here. A parent keeps a contact email of their own
 * on the child's page instead.
 *
 * A driver or a marshal is a member of staff too and changes their own, but
 * their row holds its sign-in apart (staff.bus_user_id, docs/transport.md,
 * "Driver and Marshal") and the school's own pages are closed to them. So one
 * who is also a parent does it on the parent side's My details.
 */

import { revalidatePath } from "next/cache";
import { MY_DETAILS_COPY as COPY } from "@/components/app/my-details-copy";
import { EMAIL_REGEX, canonicalizePhone, toE164India } from "@/lib/contact";
import { sendEmail } from "@/lib/email/resend";
import { dayInWords } from "@/lib/school/dates";
import type { SetupResult } from "@/lib/school/setup-result";
import { cleanName } from "@/lib/school/validate";
import { createClient } from "@/lib/supabase/server";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";
import { todayInIndia } from "@/lib/attendance/register";

type Result = { ok: true; told?: boolean } | { ok: false; error: string; field?: "name" | "phone" | "email" | "code" };

/**
 * For the parent side's My details, which reads nothing itself: the address the
 * signed-in person signs in with (null for a phone sign-in or nobody), and
 * whether they change it there, as only a driver or a marshal does. When that
 * can't be read, `error` says so: the office must not be named for an address
 * that may be theirs to change.
 */
export async function parentSideSignIn(): Promise<{ email: string | null; mayChange: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { email: null, mayChange: false };
  const email = user.email ?? null;
  const onABus = await worksOnABus(supabase);
  return onABus === null ? { email, mayChange: false, error: COULDNT_REACH } : { email, mayChange: onABus };
}

/** Whether the signed-in account is a driver's or a marshal's who still works at a school; null when that can't be read. */
async function worksOnABus(supabase: Awaited<ReturnType<typeof createClient>>): Promise<boolean | null> {
  const { data, error } = await supabase.rpc("my_bus_schools");
  if (error) {
    console.error("[my-details] reading the driver's or marshal's schools failed:", error);
    return null;
  }
  return (data ?? []).some((s) => !s.has_left);
}

/** Name and phone, on every staff row the person has. */
export async function updateMyDetails(input: { name: string; phone: string }): Promise<SetupResult> {
  const name = cleanName(input?.name);
  if (!name) return { ok: false, error: COPY.you.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.fullName)) return { ok: false, error: COPY.you.nameTooLong(FIELD_LIMITS.fullName), field: "name" };
  const typed = (input?.phone ?? "").trim();
  let phone: string | null = null;
  if (typed) {
    const e164 = toE164India(typed);
    if (!e164) return { ok: false, error: COPY.you.phoneInvalid, field: "value" };
    phone = `91${canonicalizePhone(e164)}`;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: COULDNT_REACH };

  const { data, error } = await supabase.from("staff").update({ full_name: name, phone }).eq("user_id", user.id).select("id");
  if (error) {
    console.error("[my-details] update failed:", error);
    return { ok: false, error: COULDNT_REACH };
  }
  if (!data || data.length === 0) return { ok: false, error: COPY.you.parentNote };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Sends a six-digit code to the new address. Nothing changes until it is typed. */
export async function requestEmailChange(newEmail: string): Promise<Result> {
  const email = String(newEmail ?? "").trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) return { ok: false, error: COPY.email.invalid, field: "email" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: COULDNT_REACH };
  if ((user.email ?? "").toLowerCase() === email) return { ok: false, error: COPY.email.same, field: "email" };

  // Only a member of staff changes their own sign-in email here; a parent's is the office's (audit F-011).
  const mine = await supabase.from("staff").select("id").eq("user_id", user.id).limit(1);
  if (mine.error) {
    console.error("[my-details] reading the staff rows failed:", mine.error);
    return { ok: false, error: COULDNT_REACH };
  }
  if (!mine.data || mine.data.length === 0) {
    const onABus = await worksOnABus(supabase);
    if (onABus === null) return { ok: false, error: COULDNT_REACH };
    if (!onABus) return { ok: false, error: COPY.email.officeKeeps };
  }

  const { error } = await supabase.auth.updateUser({ email });
  if (error) return emailRefusal(error);
  return { ok: true };
}

/**
 * Checks the code sent to the new address; then the person's staff rows take
 * the new address, the old one is told, and the admins of each school they
 * work at are told.
 */
export async function confirmEmailChange(newEmail: string, code: string): Promise<Result> {
  const email = String(newEmail ?? "").trim().toLowerCase();
  const token = String(code ?? "").replace(/\D/g, "");
  if (!EMAIL_REGEX.test(email)) return { ok: false, error: COPY.email.invalid, field: "email" };
  if (token.length !== 6) return { ok: false, error: COPY.email.badCode, field: "code" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: COULDNT_REACH };
  const oldEmail = user.email ?? "";

  const verified = await supabase.auth.verifyOtp({ email, token, type: "email_change" });
  if (verified.error) return { ok: false, error: COPY.email.badCode, field: "code" };

  // The staff rows follow the sign-in address (the database allows exactly this).
  const rows = await supabase.from("staff").update({ email }).eq("user_id", user.id).select("id, school_id, full_name");
  if (rows.error) console.error("[my-details] staff email update failed:", rows.error);
  // A driver's or a marshal's row holds its sign-in apart (staff.bus_user_id)
  // and is closed to them: the database moves its address and names the admins.
  const busRows = await supabase.rpc("bus_sign_in_address_moved");
  if (busRows.error) console.error("[my-details] driver's or marshal's email update failed:", busRows.error);

  const day = dayInWords(todayInIndia()) ?? todayInIndia();
  // Whether the old address was told, so the page claims only what happened.
  let told = false;
  if (oldEmail) {
    const sent = await sendEmail({ to: oldEmail, subject: COPY.notice.oldSubject, text: COPY.notice.oldText(email, day) });
    told = sent.ok;
  }
  // The admins of each school the person works at, other than themselves.
  const mine = rows.data ?? [];
  const name = mine[0]?.full_name ?? email;
  const schools = [...new Set(mine.map((r) => r.school_id))];
  if (schools.length > 0) {
    const admins = await supabase
      .from("staff")
      .select("email, user_id")
      .in("school_id", schools)
      .eq("role", "admin")
      .not("email", "is", null);
    for (const admin of admins.data ?? []) {
      if (!admin.email || admin.user_id === user.id) continue;
      await sendEmail({ to: admin.email, subject: COPY.notice.adminSubject(name), text: COPY.notice.adminText(name, oldEmail, email, day) });
    }
  }
  for (const row of busRows.data ?? []) {
    if (row.admin_email === email || row.admin_email === oldEmail) continue; // themselves, an admin elsewhere
    await sendEmail({ to: row.admin_email, subject: COPY.notice.adminSubject(row.full_name), text: COPY.notice.adminText(row.full_name, oldEmail, email, day) });
  }
  revalidatePath("/", "layout");
  return { ok: true, told };
}

function emailRefusal(error: { status?: number; code?: string; message?: string }): Result {
  const message = (error.message ?? "").toLowerCase();
  if (error.status === 429 || /rate|seconds/.test(message)) return { ok: false, error: COPY.email.wait };
  if (/already|registered|exists/.test(message) || error.code === "email_exists") {
    return { ok: false, error: COPY.email.taken, field: "email" };
  }
  console.error("[my-details] email change refused:", error);
  return { ok: false, error: COPY.email.failed };
}
