"use server";

/**
 * "Not received", under a month's payslip on My pay (docs/pay.md,
 * "Not received"; the owner's decision 4a of 15 November 2026):
 * the person tells whoever looks after salaries that a month's salary has
 * not reached them, and it reaches that person as something to do in
 * Messages, tracked like any other request (docs/communication.md).
 *
 * Since D6 (docs/departments.md, "Salary questions go to Finance") it goes to Finance while
 * the school has Finance switched on and someone in it today besides the
 * person looks after salaries (pay_finance_route(), migration
 * 20261122080000): a Finance place can carry no salaries since D5, and a
 * salary question must reach someone who can see payslips (decision 19 of
 * docs/adapting-plan.md). It is sent for Finance's Payslips job, which makes
 * it a salary question: inside Finance only those who look after salaries,
 * and the admin, read it (audit F-129, migration 20261222060000). It goes to
 * whoever holds that job first, when exactly one holder who looks after
 * salaries is at work that day, and otherwise to everyone in Finance who
 * does (send_request()'s p_to_job). Inside Finance, someone who leaves, is
 * away or stops looking after salaries hands it back to the others
 * (requests_upkeep()), so a salary question no
 * longer moves to the admissions office when the one person it went to
 * leaves (#860). Otherwise it goes to one person, as before, only as a
 * guard: the owner wants no school to go live with nobody to handle
 * finance, so onboarding makes sure Finance is on (22 November 2026). That
 * person is whom
 * pay_contact() gives for the month, whoever recorded the payslip in
 * force, if they still look after salaries; else whoever recorded the
 * school's latest save; else anyone who does. Never the person themselves;
 * nobody when no one on Rahat looks after salaries. It goes to that person
 * for the Payslips job too, so it is a salary question there as well
 * (send_request(), migration 20261222220000). It stays theirs only while
 * they look after salaries: once that work is taken away, or they leave,
 * they stop reading it and the clock moves it by this same order, Finance
 * first, else pay_contact()'s kind of person, else the admin
 * (requests_upkeep(), migration 20261225100000; #1561, #860).
 *
 * It is needed by the first school day on or after the day it is sent
 * (salary_question_needed_by(), migration 20261222220000), a day Rahat sets
 * and the person does not choose, so a salary question nobody deals with
 * turns late like any other work: whoever has it is reminded, then the one
 * above them who looks after salaries (else the admin), then the principal,
 * who sees one item, the person's name and its title, and never its words
 * (audit F-034 b, read with F-128 a: it goes to Finance and never to the
 * principal, who only sees it once late). Late work stays open until it is
 * done, so it no longer closes itself after seven quiet days.
 *
 * Two steps, so the person sees where it goes before anything is sent:
 *   - whomToAskAboutPay names Finance, or that person, and the day.
 *   - sayPayNotReceived works it out again and sends there, through
 *     send_request(). What the screen showed is never trusted as the
 *     recipient: it only says where the person saw it would go, and when
 *     that has changed, nothing is sent and the screen shows the new one for
 *     Send to go again.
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
import { PAYSLIPS_JOB_KEY } from "@/lib/school/departments";
import { staffForAction, type StaffActor, type StaffRefusal } from "@/lib/school/staff-actor";

const words = PAY_WORDS.notReceived;

/** The most a person adds beneath Rahat's words, inside a message's 2,000 characters. */
const NOTE_MOST = 1500;

/**
 * Where "Not received" goes: Finance, by the school's name for it
 * (D6), or one person who looks after salaries while Finance is off.
 */
export type PayContact = { kind: "department" | "staff"; id: string; name: string };

/** `neededBy`: the day it is needed by, for the screen to say, whenever there is somewhere for it to go. */
export type WhomResult = { ok: true; contact: PayContact | null; neededBy: string | null } | { ok: false; error: string };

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

/**
 * Where it goes now: Finance while it is on and someone in it today besides
 * the person looks after salaries (pay_finance_route()); otherwise whom
 * pay_contact() names for the month; null for nobody, or a failure.
 */
async function contactFor(
  actor: StaffActor,
  month: string,
): Promise<{ ok: true; contact: PayContact | null } | { ok: false }> {
  const finance = await actor.supabase.rpc("pay_finance_route", { p_school: actor.schoolId });
  if (finance.error) {
    console.error("[pay-ask] pay_finance_route failed:", finance.error);
    return { ok: false };
  }
  const route = Array.isArray(finance.data) ? finance.data[0] : null;
  if (route && isUuid(route.department_id)) {
    return {
      ok: true,
      contact: { kind: "department", id: route.department_id, name: route.name?.trim() || words.finance },
    };
  }

  const { data, error } = await actor.supabase.rpc("pay_contact", { p_school: actor.schoolId, p_month: month });
  if (error) {
    console.error("[pay-ask] pay_contact failed:", error);
    return { ok: false };
  }
  const row = Array.isArray(data) ? data[0] : null;
  if (!row || !isUuid(row.staff_id)) return { ok: true, contact: null };
  return { ok: true, contact: { kind: "staff", id: row.staff_id, name: row.full_name?.trim() || words.someone } };
}

/**
 * The day "Not received" is needed by: the first school day on or after today
 * (salary_question_needed_by()); null on a failure, or for someone who may
 * not send a request at the school (send_request()'s own staff check).
 */
async function neededByFor(actor: StaffActor): Promise<string | null> {
  const { data, error } = await actor.supabase.rpc("salary_question_needed_by", { s: actor.schoolId });
  if (error) {
    console.error("[pay-ask] salary_question_needed_by failed:", error);
    return null;
  }
  return typeof data === "string" && data ? data : null;
}

/** Whom "Not received" would reach for this month, and by when, before anything is sent. */
export async function whomToAskAboutPay(slug: string, monthSlugWord: string): Promise<WhomResult> {
  const own = await ownMonth(slug, monthSlugWord);
  if (!own.ok) return own;
  const found = await contactFor(own.actor, own.month);
  if (!found.ok) return { ok: false, error: words.loadFailed };
  if (!found.contact) return { ok: true, contact: null, neededBy: null };
  const neededBy = await neededByFor(own.actor);
  if (!neededBy) return { ok: false, error: words.loadFailed };
  return { ok: true, contact: found.contact, neededBy };
}

/**
 * Where the screen said it would go, as "department:<id>" or "staff:<id>";
 * a bare id is a person, as a page opened before D6 sends it.
 */
function shownRoute(shownTo: string): { kind: PayContact["kind"]; id: string } | null {
  const parts = shownTo.split(":");
  if (parts.length === 1) return isUuid(parts[0]) ? { kind: "staff", id: parts[0] } : null;
  const [kind, id] = parts;
  if (parts.length !== 2 || (kind !== "department" && kind !== "staff") || !isUuid(id)) return null;
  return { kind, id };
}

/**
 * Sends "Not received" for the month to Finance or to whoever
 * looks after salaries, as something to do, when that is still where the
 * screen showed it would go (`shownTo`, "department:<id>" or "staff:<id>").
 */
export async function sayPayNotReceived(
  slug: string,
  monthSlugWord: string,
  requestKey: string,
  shownTo: string,
  note: string,
): Promise<NotReceivedResult> {
  const shown = typeof shownTo === "string" ? shownRoute(shownTo) : null;
  if (!isUuid(requestKey) || !shown || typeof note !== "string") return { ok: false, error: words.tryAgain };
  const added = note.trim();
  if (added.length > NOTE_MOST) return { ok: false, error: words.noteLong(NOTE_MOST) };

  const own = await ownMonth(slug, monthSlugWord);
  if (!own.ok) return own;
  const { actor, month, paidOn } = own;
  const found = await contactFor(actor, month);
  if (!found.ok) return { ok: false, error: words.tryAgain };
  if (!found.contact) return { ok: false, error: words.nobody };
  const to = found.contact;
  if (to.kind !== shown.kind || to.id !== shown.id) return { ok: false, error: words.changed(to.name), contact: to };
  // Rahat's day, worked out again here: the screen's is only shown.
  const neededBy = await neededByFor(actor);
  if (!neededBy) return { ok: false, error: words.tryAgain };

  const label = monthWords(month);
  const opening = paidOn ? words.bodyPaid(label, dayWords(paidOn)) : words.bodyNotPaid(label);
  const checked = checkRequest(
    {
      kind: "task",
      // To Finance for its Payslips job, which makes it a salary question only those who look after salaries
      // read there (audit F-129); the database gives it to that job's holder first when they do. Else to the one
      // person, for the same job, so it is a salary question there too and climbs only to those who may see it.
      ...(to.kind === "department"
        ? { toKind: "department", toStaffId: null, toDepartmentId: to.id, toJob: PAYSLIPS_JOB_KEY }
        : { toKind: "staff", toStaffId: to.id, toJob: PAYSLIPS_JOB_KEY }),
      title: words.title(label),
      body: added ? `${opening}\n\n${added}` : opening,
      // Needed by a day, so it turns late and climbs, as far as the principal, when nobody deals with it (F-034 b).
      neededBy,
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
    if (error.hint === "request_out_of_reach") return { ok: false, error: words.outOfReach(to.name) };
    // Finance's last other member left between the screen and Send: it goes elsewhere now, so show where.
    if (error.hint === "request_nobody" && to.kind === "department") {
      const now = await contactFor(actor, month);
      if (now.ok && now.contact && (now.contact.kind !== to.kind || now.contact.id !== to.id)) {
        return { ok: false, error: words.changed(now.contact.name), contact: now.contact };
      }
      return { ok: false, error: now.ok && !now.contact ? words.nobody : words.tryAgain };
    }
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
