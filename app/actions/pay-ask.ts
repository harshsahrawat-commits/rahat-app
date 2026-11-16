"use server";

/**
 * "I have not received it", under a month's payslip on My pay (docs/pay.md,
 * "I have not received it"; the owner's decision 4a of 15 November 2026):
 * the person tells whoever looks after salaries that a month's salary has
 * not reached them, and it reaches that person as something to do in
 * Messages, tracked like any other request (docs/communication.md).
 *
 * Two steps, so the person sees the name before anything is sent:
 *   - whomToAskAboutPay names the person pay_contact() gives for the month:
 *     whoever recorded the payslip in force, if they still look after
 *     salaries; else whoever recorded the school's latest save; else anyone
 *     who does. Never the person themselves; nobody when no one on Rahat
 *     looks after salaries.
 *   - sayPayNotReceived asks pay_contact() again and sends to whomever it
 *     names now, through send_request(). A staff id from the screen is never
 *     trusted as the recipient: it only says whom the person saw, and when
 *     that is no longer who looks after salaries, nothing is sent and the
 *     screen shows the new name for Send to go again.
 *
 * Only a month the person has a payslip for, read by their own staff row
 * (lib/pay/reads.ts), never by the database's rule alone, which lets whoever
 * looks after salaries read everyone's. The request's title and first words
 * are Rahat's ("October 2026 salary not received"), with anything the person
 * adds beneath. Its key comes from the screen, so a second press, or a retry
 * after a dropped answer, sends one request (send_request()).
 *
 * The school comes from the address (#34), and the person is re-read from
 * their sign-in (staffForAction, supabase.auth.getUser()).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { dayWords, monthFromSlug, monthWords } from "@/lib/pay/payslip";
import { readMyPayslip } from "@/lib/pay/reads";
import { monthOf } from "@/lib/pay/salaries";
import { PAY_WORDS } from "@/lib/pay/words";
import { checkRequest, refusalFor, sendArgs } from "@/lib/requests/compose";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor, type StaffRefusal } from "@/lib/school/staff-actor";

const words = PAY_WORDS.notReceived;

/** The most a person adds beneath Rahat's words, inside a message's 2,000 characters. */
const NOTE_MOST = 1500;

export type PayContact = { staffId: string; name: string };

export type WhomResult = { ok: true; contact: PayContact | null } | { ok: false; error: string };

export type NotReceivedResult =
  | { ok: true; requestId: string }
  /** `contact`, when whoever looks after salaries changed: the screen shows them, and Send goes again. */
  | { ok: false; error: string; contact?: PayContact };

const gateWords = (refusal: StaffRefusal) => (refusal === "sign_in" ? words.signIn : refusal === "not_staff" ? words.notStaff : words.tryAgain);

/** The month of the address, as its first day, when it has come. */
function monthOfSlug(slug: unknown): string | null {
  const first = typeof slug === "string" ? monthFromSlug(slug) : null;
  return first && first <= monthOf(todayInIndia()) ? first : null;
}

type Checked = { ok: true; actor: StaffActor; month: string; paidOn: string | null } | { ok: false; error: string };

/** The person, and their own payslip in force for the month; or why not. */
async function ownMonth(slug: string, monthSlugWord: unknown): Promise<Checked> {
  const month = monthOfSlug(monthSlugWord);
  if (!month) return { ok: false, error: words.gone };
  const who = await staffForAction(slug);
  if (!who.ok) return { ok: false, error: gateWords(who.refusal) };
  try {
    const slip = await readMyPayslip(who.actor, month);
    if (!slip) return { ok: false, error: words.gone };
    return { ok: true, actor: who.actor, month, paidOn: slip.paid_on };
  } catch (error) {
    console.error("[pay-ask] reading the person's payslip failed:", error);
    return { ok: false, error: words.tryAgain };
  }
}

/** Whom pay_contact() names for the month now: a person, null for nobody, or a failure. */
async function contactFor(actor: StaffActor, month: string): Promise<{ ok: true; contact: PayContact | null } | { ok: false }> {
  const { data, error } = await actor.supabase.rpc("pay_contact", { p_school: actor.schoolId, p_month: month });
  if (error) {
    console.error("[pay-ask] pay_contact failed:", error);
    return { ok: false };
  }
  const row = Array.isArray(data) ? data[0] : null;
  if (!row || !isUuid(row.staff_id)) return { ok: true, contact: null };
  return { ok: true, contact: { staffId: row.staff_id, name: row.full_name?.trim() || words.someone } };
}

/** Whom "I have not received it" would reach for this month, before anything is sent. */
export async function whomToAskAboutPay(slug: string, monthSlugWord: string): Promise<WhomResult> {
  const own = await ownMonth(slug, monthSlugWord);
  if (!own.ok) return own;
  const found = await contactFor(own.actor, own.month);
  if (!found.ok) return { ok: false, error: words.loadFailed };
  return { ok: true, contact: found.contact };
}

/**
 * Sends "I have not received it" for the month to whoever looks after
 * salaries, as something to do, when they are still the person the screen
 * showed (`shownTo`).
 */
export async function sayPayNotReceived(
  slug: string,
  monthSlugWord: string,
  requestKey: string,
  shownTo: string,
  note: string,
): Promise<NotReceivedResult> {
  if (!isUuid(requestKey) || !isUuid(shownTo) || typeof note !== "string") return { ok: false, error: words.tryAgain };
  const added = note.trim();
  if (added.length > NOTE_MOST) return { ok: false, error: words.noteLong(NOTE_MOST) };

  const own = await ownMonth(slug, monthSlugWord);
  if (!own.ok) return own;
  const { actor, month, paidOn } = own;
  const found = await contactFor(actor, month);
  if (!found.ok) return { ok: false, error: words.tryAgain };
  if (!found.contact) return { ok: false, error: words.nobody };
  if (found.contact.staffId !== shownTo) return { ok: false, error: words.changed(found.contact.name), contact: found.contact };

  const label = monthWords(month);
  const opening = paidOn ? words.bodyPaid(label, dayWords(paidOn)) : words.bodyNotPaid(label);
  const checked = checkRequest(
    {
      kind: "task",
      toKind: "staff",
      toStaffId: found.contact.staffId,
      title: words.title(label),
      body: added ? `${opening}\n\n${added}` : opening,
    },
    "staff",
    todayInIndia(),
  );
  if (!checked.ok) return { ok: false, error: words.tryAgain };

  const { data, error } = await actor.supabase.rpc("send_request", {
    ...sendArgs(actor.schoolId, requestKey, "staff", checked.request),
    p_drafted: false,
  });
  if (error) {
    if (error.hint === "request_out_of_reach") return { ok: false, error: words.outOfReach(found.contact.name) };
    if (error.hint === "request_not_staff" || error.code === "42501") return { ok: false, error: words.notStaff };
    const said = refusalFor(error.hint);
    if (said) return { ok: false, error: said.error };
    console.error("[pay-ask] send_request failed:", error);
    return { ok: false, error: words.tryAgain };
  }
  const sent = Array.isArray(data) ? data[0] : null;
  if (!sent?.request_id) return { ok: false, error: words.tryAgain };
  // Both sides' lists and the bell.
  revalidatePath("/[school]", "layout");
  return { ok: true, requestId: sent.request_id };
}
