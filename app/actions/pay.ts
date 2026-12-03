"use server";

/**
 * Tick paid on Salaries (docs/pay.md; group 2's salary flow, pull request 3;
 * the owner's 2a of 15 November 2026): whoever looks after salaries ticks
 * people paid on a day for a month, or back to not paid yet. Rahat records
 * only that the accounts office says so; it works out no pay and sends no
 * money.
 *
 * The database holds every rule (mark_pay(), migration
 * 20261115220000_salaries.sql): who may record, a month up to this one,
 * someone on the staff that month, a pay day not after today and near the
 * month, each change the person's next version with the amounts of the one
 * in force, and the screen's key, so a second press of the same Save saves
 * nothing again. The checks here come first only so a refusal arrives in
 * plain words.
 *
 * The school comes from the address (#34), and the person is re-read from
 * their sign-in (staffForAction, supabase.auth.getUser()). A read that fails
 * while checking answers "try again", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { emailPayslipsNote, payKeyUsed } from "@/lib/leaving/after-days";
import { monthFromSlug } from "@/lib/pay/payslip";
import { SALARIES_WORDS as words } from "@/lib/pay/salaries-words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

/** At most this many people in one tick, as mark_pay() takes. */
const MOST = 2000;

export type TickResult =
  | {
      ok: true;
      changed: number;
      already: number;
      /** Who the payslip was emailed to, or could not be, among those who no longer sign in to Rahat (L13). */
      emailNote?: string;
    }
  | { ok: false; error: string };

export type TickInput = {
  /** The month's address word, "2026-10". */
  month: string;
  /** The screen's own key for this save, so a repeated press saves once. */
  key: string;
  staffIds: string[];
  /** The day they were paid, "2026-11-01", or null for back to not paid yet. */
  paidOn: string | null;
};

/** The database's refusals, in words. */
function refusal(error: { code?: string; hint?: string | null; message?: string }): { ok: false; error: string } {
  switch (error.hint) {
    case "pay_not_yours":
      return { ok: false, error: words.notYours };
    case "pay_month":
      return { ok: false, error: words.month };
    case "pay_paid_later":
      return { ok: false, error: words.paidLater };
    case "pay_paid_on":
      return { ok: false, error: words.paidFar };
    case "pay_staff_unknown":
      return { ok: false, error: words.staffUnknown };
    case "pay_rows":
      return { ok: false, error: words.tooMany };
  }
  if (error.code === "42501") return { ok: false, error: words.notYours };
  console.error("[pay] mark_pay failed:", error);
  return { ok: false, error: words.couldntSave };
}

/** Ticks the chosen people paid on a day for a month, or back to not paid yet. */
export async function tickPay(slug: string, input: TickInput): Promise<TickResult> {
  const who = await staffForAction(slug);
  if (!who.ok) return { ok: false, error: who.refusal === "sign_in" ? words.signIn : who.refusal === "try_again" ? words.couldntSave : words.notYours };
  const { supabase, schoolId } = who.actor;

  const month = monthFromSlug(input.month);
  if (!month) return { ok: false, error: words.month };
  if (!isUuid(input.key)) return { ok: false, error: words.couldntSave };
  const people = [...new Set(input.staffIds)];
  if (people.length === 0) return { ok: false, error: words.chooseFirst };
  if (people.length > MOST) return { ok: false, error: words.tooMany };
  if (!people.every(isUuid)) return { ok: false, error: words.staffUnknown };
  if (input.paidOn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn)) return { ok: false, error: words.paidFar };

  // Asked before the save: a second press of the same tick must not email again (L13).
  const keyUsed = input.paidOn !== null ? await payKeyUsed(supabase, { schoolId, key: input.key }) : true;
  const { data, error } = await supabase.rpc("mark_pay", {
    p_school: schoolId,
    p_month: month,
    p_key: input.key,
    p_items: people.map((staff_id) => ({ staff_id, paid_on: input.paidOn })),
  });
  if (error) return refusal(error);
  const row = Array.isArray(data) ? data[0] : null;
  // Every page of the school reads pay: My pay, Salaries, and the counts.
  revalidatePath("/[school]", "layout");
  // Someone whose days in Rahat after their last day are over gets the payslip ticked paid by email (L13);
  // one ticked back to not paid yet, a mistake put right, sends nothing.
  const emailNote =
    row?.batch_id && (row.saved ?? 0) > 0 && input.paidOn !== null
      ? await emailPayslipsNote(supabase, { schoolId, batchId: row.batch_id, today: todayInIndia(), onlyPaid: true, keyUsed })
      : null;
  return { ok: true, changed: row?.saved ?? 0, already: row?.unchanged ?? 0, ...(emailNote ? { emailNote } : {}) };
}
