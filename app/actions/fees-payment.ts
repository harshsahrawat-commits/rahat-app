"use server";

/**
 * Recording a fee payment, cancelling one, and printing a receipt again
 * (docs/fees.md, part 4), from a child's fees page. Mr Arun records Sunita
 * Mehta's ₹21,000 cheque for Kabir's October to December: the database
 * numbers its receipt (fees_record_payment()), and Rahat's server prints it,
 * files it in Kabir's documents and shows it to the family
 * (lib/fees/receipts.ts). When the bank returns the cheque, he marks it
 * returned: the database numbers a cancellation that replaces the receipt
 * (fees_cancel_payment()), and those months are owed again.
 *
 * Each answers the address of the child's page with what
 * happened, which the page's SaveForm opens as a full page load (#252) (?recorded=<number>, ?cancelled=<number> or ?printed=<number>, with &shown=no when the family could not be shown it, or ?shown_now=<number> after Show family) or ?pay_error=<word>
 * (lib/fees/words.ts, FEES_PAY_ERRORS). The database holds every rule
 * (migration 20261222100000): who may record (schools_i_keep_fees()), a line
 * the child owes, never more than is still owed, one payment for a child at
 * a time. The checks here come first only so a mistake arrives in plain
 * words.
 *
 * The school comes from the address (#34), and the person is re-read from
 * their sign-in (staffForAction, supabase.auth.getUser()).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { saveMark } from "@/lib/fees/plan-form";
import { hashCheckCode, makeCheckCode } from "@/lib/documents/issue-print";
import { fileServerPdf, printIssue } from "@/lib/documents/issuing";
import { readDocumentLook } from "@/lib/documents/look-read";
import { cancelFrom, paymentFrom } from "@/lib/fees/payment-form";
import { keepsFeesAt, readCurrentSession } from "@/lib/fees/reads";
import { printFeeIssue, type FeePrintDeps, type FeePrintOutcome } from "@/lib/fees/receipts";
import type { FeesPayError } from "@/lib/fees/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";

type Outcome = { ok: true; number: string; print: FeePrintOutcome } | { ok: false; error: FeesPayError };

/** The database's refusals, as the page's words. */
function refused(error: { code?: string; hint?: string | null }, what: string): { ok: false; error: FeesPayError } {
  const byHint: Record<string, FeesPayError> = {
    fees_not_yours: "not_yours",
    fees_pay_lines: "lines",
    fees_pay_too_much: "too_much",
    fees_pay_way: "way",
    fees_pay_day: "day",
    fees_pay_standing: "standing",
    fees_print_not_due: "not_due",
    documents_no_prefix: "no_prefix",
  };
  const known = error.hint ? byHint[error.hint] : undefined;
  if (known) return { ok: false, error: known };
  if (error.code === "42501") return { ok: false, error: "not_yours" };
  console.error(`[fees] ${what} failed:`, error.code, error.hint ?? error);
  return { ok: false, error: "try_again" };
}

async function who(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: FeesPayError }> {
  const got = await staffForAction(slug);
  if (got.ok) return got;
  return { ok: false, error: got.refusal === "sign_in" ? "sign_in" : got.refusal === "try_again" ? "try_again" : "not_yours" };
}

/** Rahat's server's own steps: reading what prints, filing and showing it. */
function printDeps(): FeePrintDeps {
  const admin = createAdminClient();
  return { admin, look: (schoolId) => readDocumentLook(admin, schoolId), print: printIssue, file: fileServerPdf };
}

function idFrom(form: FormData, name: string): string | null {
  const id = form.get(name);
  return typeof id === "string" && isUuid(id) ? id.toLowerCase() : null;
}

/**
 * The child's page to open next, where the outcome is said at the top; the
 * SaveForm that sent the save opens it as a full page load (#252). `n` is new
 * on every save, so the page opens again even when nothing else changed.
 */
function answer(slug: string, student: string | null, outcome: Outcome, done: "recorded" | "cancelled" | "printed" | "shown_now"): string {
  const page = student ? `/${slug}/fees/children/${student}` : `/${slug}/fees`;
  revalidatePath(page);
  const mark = { n: saveMark() };
  if (!outcome.ok) return `${page}?${new URLSearchParams({ pay_error: outcome.error, ...mark })}`;
  if (outcome.print === "failed") {
    const error = done === "recorded" ? "not_printed" : done === "cancelled" ? "cancel_not_printed" : "print_failed";
    return `${page}?${new URLSearchParams({ pay_error: error, ...mark })}`;
  }
  return `${page}?${new URLSearchParams({ [done]: outcome.number, ...(outcome.print === "not_shown" ? { shown: "no" } : {}), ...mark })}`;
}

export async function recordFeePayment(slug: string, form: FormData): Promise<string> {
  const student = idFrom(form, "student");
  return answer(slug, student, await record(slug, student, form), "recorded");
}

async function record(slug: string, student: string | null, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  if (!student) return { ok: false, error: "try_again" };
  const typed = paymentFrom(form, todayInIndia());
  if (!typed.ok) return typed;
  const session = await readCurrentSession(me.actor);
  if (!session) return { ok: false, error: "no_plan" };
  const p = typed.payment;
  const code = makeCheckCode();
  const { data, error } = await me.actor.supabase.rpc("fees_record_payment", {
    p_school: me.actor.schoolId,
    p_student: student,
    p_session: session.id,
    p_received_on: p.receivedOn,
    p_way: p.way,
    p_reference: p.reference ?? "",
    p_payer: p.payer ?? "",
    p_lines: p.lines,
    p_code_hash: hashCheckCode(code),
  });
  if (error) return refused(error, "recording a payment");
  const made = data?.[0];
  if (!made) return { ok: false, error: "try_again" };
  const print = await printFeeIssue(
    printDeps(),
    { schoolId: me.actor.schoolId, userId: me.actor.userId, studentId: student },
    { id: made.receipt_id, number: made.number, issued_on: made.issued_on, code },
  );
  return { ok: true, number: made.number, print };
}

/** Marks a payment returned by the bank, or cancelled with the reason, and prints the cancellation. */
export async function cancelFeePayment(slug: string, form: FormData): Promise<string> {
  const student = idFrom(form, "student");
  return answer(slug, student, await cancel(slug, student, form), "cancelled");
}

async function cancel(slug: string, student: string | null, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const payment = idFrom(form, "payment");
  if (!student || !payment) return { ok: false, error: "try_again" };
  const typed = cancelFrom(form, todayInIndia());
  if (!typed.ok) return { ok: false, error: typed.error === "day" ? "cancel_day" : typed.error === "standing" ? "standing" : "note" };
  const code = makeCheckCode();
  const { data, error } = await me.actor.supabase.rpc("fees_cancel_payment", {
    p_payment: payment,
    p_status: typed.status,
    p_on: typed.on,
    p_note: typed.note ?? "",
    p_code_hash: hashCheckCode(code),
  });
  if (error) {
    // The database says "way" for cash marked returned, and "day" for a day before it was received.
    const said = refused(error, "cancelling a payment");
    if (said.error === "way") return { ok: false, error: typed.status === "returned" ? "cash" : "note" };
    if (said.error === "day") return { ok: false, error: "cancel_day" };
    return said;
  }
  const made = data?.[0];
  if (!made) return { ok: false, error: "try_again" };
  const print = await printFeeIssue(
    printDeps(),
    { schoolId: me.actor.schoolId, userId: me.actor.userId, studentId: student },
    { id: made.id, number: made.number, issued_on: made.issued_on, code },
  );
  return { ok: true, number: made.number, print };
}

/** Prints a receipt or cancellation again, under a new number, ten minutes after its printing failed. */
export async function printFeeReceiptAgain(slug: string, form: FormData): Promise<string> {
  const student = idFrom(form, "student");
  return answer(slug, student, await again(slug, student, form), "printed");
}

async function again(slug: string, student: string | null, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const payment = idFrom(form, "payment");
  if (!student || !payment) return { ok: false, error: "try_again" };
  const code = makeCheckCode();
  const { data, error } = await me.actor.supabase.rpc("fees_print_again", { p_payment: payment, p_code_hash: hashCheckCode(code) });
  if (error) return refused(error, "printing a receipt again");
  const made = data?.[0];
  if (!made) return { ok: false, error: "try_again" };
  const print = await printFeeIssue(
    printDeps(),
    { schoolId: me.actor.schoolId, userId: me.actor.userId, studentId: student },
    { id: made.id, number: made.number, issued_on: made.issued_on, code },
  );
  return { ok: true, number: made.number, print };
}

/**
 * Show family: shows a printed receipt or cancellation to the family when
 * showing it failed after it was printed (the page said so and offers the
 * button beside it under Payments). Without this the receipt would stay
 * hidden from the family for good: Print again refuses a printed receipt,
 * and the documents' own Show family takes no fee kinds.
 */
export async function showFeeIssueToFamily(slug: string, form: FormData): Promise<string> {
  const student = idFrom(form, "student");
  return answer(slug, student, await show(slug, student, form), "shown_now");
}

async function show(slug: string, student: string | null, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const issue = idFrom(form, "issue");
  if (!student || !issue) return { ok: false, error: "try_again" };
  // fees_issue_shown() is Rahat's server's alone and asks nothing of who
  // pressed it, so the person and the issue are checked here first: whoever
  // keeps fees at this school, and a printed receipt or cancellation of this
  // child at this school, read as the person (who may read it, fee_child_readable()).
  if (!(await keepsFeesAt(me.actor))) return { ok: false, error: "not_yours" };
  const { data, error } = await me.actor.supabase
    .from("issued_documents")
    .select("id, number, kind, student_id, pdf_file_id")
    .eq("id", issue)
    .eq("school_id", me.actor.schoolId)
    .maybeSingle();
  if (error) return refused(error, "reading a receipt to show");
  const isFee = data?.kind === "fee_receipt" || data?.kind === "fee_cancellation";
  if (!data || !isFee || data.student_id !== student || !data.pdf_file_id) return { ok: false, error: "try_again" };
  const shown = await createAdminClient().rpc("fees_issue_shown", { p_issue: issue });
  if (shown.error) {
    console.error("[fees] showing a receipt to the family failed:", shown.error.code, shown.error.message);
    return { ok: false, error: "not_shown" };
  }
  return { ok: true, number: data.number, print: "printed" };
}
