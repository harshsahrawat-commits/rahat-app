"use server";

/**
 * The Library page's saves (docs/library.md, part 2): a book given to a child
 * or a member of staff, renewed, taken back, marked lost, and found again;
 * and a late fee, or the MRP of a book a child lost (part 7), waived with its
 * reason or taken by the library (part 3).
 *
 * Each answers the address of Library, on the same person, with what happened
 * (?done= and the loan, copy or late fee it happened to) or ?error=<word>
 * (lib/library/words.ts), which the page's SaveForm opens as a full page load
 * (#252). The database holds every rule; the school comes from the address
 * (#34), and the person is re-read from their sign-in (staffForAction).
 *
 * The functions act on a copy or a loan of any library the person keeps, so
 * each save first reads the record in the school of the address: someone who
 * keeps two schools' libraries never changes one from the other's page.
 */

import { revalidatePath } from "next/cache";
import { amountFrom, saveMark } from "@/lib/fees/plan-form";
import { MRP_MOST } from "@/lib/library/books-words";
import { copiesToGive, sameTitleAsked, whoOf } from "@/lib/library/reads";
import { libraryWords } from "@/lib/library/words-kept";
import { libraryErrorOf, type LibraryDone, type LibraryError } from "@/lib/library/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

type Outcome = { ok: true; done: LibraryDone; at: Record<string, string> } | { ok: false; error: LibraryError; back?: Record<string, string> };
type Refused = Extract<Outcome, { ok: false }>;

const text = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
};
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

function refused(error: { code?: string; hint?: string | null }, what: string): Refused {
  const word = libraryErrorOf(error);
  if (word === "try_again") console.error(`[library] ${what} failed:`, error.code, error.hint ?? error);
  return { ok: false, error: word };
}

/** Runs one save as the signed-in person and answers the page to open next. */
async function saved(slug: string, form: FormData, run: (actor: StaffActor) => Promise<Outcome>): Promise<string> {
  const page = `/${slug}/library`;
  const me = await staffForAction(slug);
  const outcome: Outcome = me.ok ? await run(me.actor) : { ok: false, error: me.refusal === "not_staff" ? "not_yours" : me.refusal };
  revalidatePath(page);
  // The person and the list that were open stay open; `n` is new on every save, so the page always loads afresh.
  const open: Record<string, string> = {
    ...(whoOf(text(form, "person")) ? { person: text(form, "person") } : {}),
    ...(text(form, "list") === "all" ? { list: "all" } : {}),
  };
  const said: Record<string, string> = outcome.ok ? { done: outcome.done, ...outcome.at } : { ...outcome.back, error: outcome.error };
  return `${page}?${new URLSearchParams({ ...open, ...said })}&n=${saveMark()}`;
}

/** The copy, only if it is this school's. */
async function copyHere(actor: StaffActor, id: string): Promise<{ ok: true; id: string } | Refused> {
  if (!isUuid(id)) return { ok: false, error: "try_again" };
  const { data, error } = await actor.supabase.from("library_copies").select("id").eq("id", id.toLowerCase()).eq("school_id", actor.schoolId).maybeSingle();
  if (error) return refused(error, "reading a copy");
  return data ? { ok: true, id: data.id } : { ok: false, error: "not_yours" };
}

/** The loan, only if it is this school's. */
async function loanHere(actor: StaffActor, id: string): Promise<{ ok: true; id: string } | Refused> {
  if (!isUuid(id)) return { ok: false, error: "try_again" };
  const { data, error } = await actor.supabase.from("library_loans").select("id").eq("id", id.toLowerCase()).eq("school_id", actor.schoolId).maybeSingle();
  if (error) return refused(error, "reading a loan");
  return data ? { ok: true, id: data.id } : { ok: false, error: "not_yours" };
}

/** The copy that has exactly this accession number, in capitals or not. */
async function copyNumbered(actor: StaffActor, number: string): Promise<{ ok: true; id: string | null } | Refused> {
  // PostgREST reads a star in ilike as "any letters" and cannot escape it, so a number holding one is matched exactly.
  const base = actor.supabase.from("library_copies").select("id").eq("school_id", actor.schoolId);
  const { data, error } = await (number.includes("*") ? base.eq("accession_no", number) : base.ilike("accession_no", number.replace(/[\\%_]/g, (c) => `\\${c}`))).maybeSingle();
  return error ? refused(error, "reading a copy") : { ok: true, id: data?.id ?? null };
}

/**
 * Gives a book to the person whose page is open. The book is named by the copy
 * picked, by its number, or by its title: a title the library has on its shelf
 * is asked about once (which copy is it?), and any other title is added to the
 * library as it is given. A child with a book out and a late fee to pay is
 * refused; Allow, a button of its own on the page that opens, sends the same
 * book again with `allow`, and the loan keeps who allowed it.
 */
export async function giveBook(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const number = libraryWords(text(form, "number"));
    const title = libraryWords(text(form, "title"));
    const author = libraryWords(text(form, "author"));
    const [due, on] = [text(form, "due"), text(form, "on")];
    // A refusal goes back with everything typed, to put right and press again.
    const back = Object.fromEntries(Object.entries({ number, title, author, due, on }).filter(([, v]) => v !== "")) as Record<string, string>;
    const no = (error: LibraryError): Refused => ({ ok: false, error, back });
    const person = whoOf(text(form, "person"));
    if (!person) return no("try_again");
    if (on && !isDay(on)) return no("day");
    if (!isDay(due)) return no("due");
    const to = {
      p_student: person.kind === "child" ? person.id : null,
      p_staff: person.kind === "staff" ? person.id : null,
      p_due: due,
      ...(on ? { p_on: on } : {}),
      ...(text(form, "allow") === "1" ? { p_allow: true } : {}),
    };

    const fresh = !number && text(form, "fresh") === "1";
    let copy: string | null = null;
    if (text(form, "copy")) {
      const picked = await copyHere(actor, text(form, "copy"));
      if (!picked.ok) return { ...picked, back };
      copy = picked.id;
    } else if (number && !title) {
      const numbered = await copyNumbered(actor, number);
      if (!numbered.ok) return { ...numbered, back };
      if (!numbered.id) return no("number_unknown");
      copy = numbered.id;
    } else if (!title) {
      return no("nothing_typed");
    } else if (!number && !fresh && sameTitleAsked((await copiesToGive(actor, title)).copies, author).length > 0) {
      return no("which");
    }

    const { data, error } = copy
      ? await actor.supabase.rpc("library_issue", { p_copy: copy, ...to })
      : fresh
        ? await actor.supabase.rpc("library_give_new_copy", { p_school: actor.schoolId, p_title: title, p_author: author || null, ...to })
        : await actor.supabase.rpc("library_give_by_title", { p_school: actor.schoolId, p_title: title, p_author: author || null, p_accession_no: number || null, ...to });
    if (error) {
      const no = refused(error, "giving a book");
      // Allow gives the very copy that was picked, so the question which one it is is not asked again.
      const picked: Record<string, string> = no.error !== "late_fee" ? {} : text(form, "copy") && copy ? { copy } : fresh ? { fresh: "1" } : {};
      return { ...no, back: { ...back, ...picked } };
    }
    const loan = data?.[0]?.loan_id;
    return loan ? { ok: true, done: "given", at: { loan } } : no("try_again");
  });
}

/** Renews a loan until the day typed. */
export async function renewBook(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const loan = await loanHere(actor, text(form, "loan"));
    if (!loan.ok) return loan;
    const due = text(form, "due");
    if (!isDay(due)) return { ok: false, error: "due" };
    const { error } = await actor.supabase.rpc("library_renew", { p_loan: loan.id, p_due: due });
    return error ? refused(error, "renewing a book") : { ok: true, done: "renewed", at: { loan: loan.id } };
  });
}

/** Takes a book back today, or on the earlier day typed. */
export async function returnBook(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const loan = await loanHere(actor, text(form, "loan"));
    if (!loan.ok) return loan;
    const on = text(form, "on");
    if (on && !isDay(on)) return { ok: false, error: "returned_day" };
    const { error } = await actor.supabase.rpc("library_return", { p_loan: loan.id, ...(on ? { p_on: on } : {}) });
    if (error) return error.hint === "library_day" ? { ok: false, error: "returned_day" } : refused(error, "taking a book back");
    return { ok: true, done: "returned", at: { loan: loan.id } };
  });
}

/**
 * Marks a copy lost, which ends the loan it is on, or found, back on the shelf.
 * Lost names the loan it was pressed for: a page left open while the copy came
 * back and went to someone else would otherwise end that person's loan. A child's
 * family pays the MRP typed with it, 0 for nothing (the owner, 26 December
 * 2026); staff pay none, so none is asked of them.
 */
async function standing(slug: string, form: FormData, to: "lost" | "shelf"): Promise<string> {
  return saved(slug, form, async (actor) => {
    const copy = await copyHere(actor, text(form, "copy"));
    if (!copy.ok) return copy;
    let mrp: number | null | undefined;
    if (to === "lost") {
      const loan = text(form, "loan").toLowerCase();
      if (!isUuid(loan)) return { ok: false, error: "try_again" };
      const { data, error } = await actor.supabase
        .from("library_loans")
        .select("id, student_id")
        .eq("id", loan)
        .eq("copy_id", copy.id)
        .eq("school_id", actor.schoolId)
        .is("ended_on", null)
        .maybeSingle();
      if (error) return refused(error, "reading a copy's loan");
      if (!data) return { ok: false, error: "ended" };
      if (data.student_id) {
        mrp = amountFrom(text(form, "mrp"));
        if (mrp === undefined || mrp === null || mrp > MRP_MOST) return { ok: false, error: "mrp" };
      }
    }
    const { error } = await actor.supabase.rpc("library_mark_copy", { p_copy: copy.id, p_standing: to, ...(typeof mrp === "number" ? { p_mrp: mrp } : {}) });
    return error ? refused(error, "marking a copy") : { ok: true, done: to === "lost" ? "lost" : "found", at: { copy: copy.id } };
  });
}

export async function markBookLost(slug: string, form: FormData): Promise<string> {
  return standing(slug, form, "lost");
}

export async function markBookFound(slug: string, form: FormData): Promise<string> {
  return standing(slug, form, "shelf");
}

/** The late fee, or the charge for a lost book, only if it is this school's. */
async function feeHere(actor: StaffActor, id: string): Promise<{ ok: true; id: string } | Refused> {
  if (!isUuid(id)) return { ok: false, error: "try_again" };
  const [late, lost] = await Promise.all([
    actor.supabase.from("library_late_fees").select("id").eq("id", id.toLowerCase()).eq("school_id", actor.schoolId).maybeSingle(),
    actor.supabase.from("library_lost_charges").select("id").eq("id", id.toLowerCase()).eq("school_id", actor.schoolId).maybeSingle(),
  ]);
  const error = late.error ?? lost.error;
  if (error) return refused(error, "reading a late fee");
  const fee = late.data ?? lost.data;
  return fee ? { ok: true, id: fee.id } : { ok: false, error: "not_yours" };
}

/** Waives a child's late fee or lost book, with the reason typed. */
export async function waiveLateFee(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const fee = await feeHere(actor, text(form, "fee"));
    if (!fee.ok) return fee;
    const { error } = await actor.supabase.rpc("library_waive_late_fee", { p_fee: fee.id, p_reason: text(form, "reason") });
    return error ? refused(error, "waiving a late fee") : { ok: true, done: "waived", at: { fee: fee.id } };
  });
}

/** Marks a child's late fee or lost book paid to the library: at a school whose fees are not in Rahat, or for one left from a past session or a session with no fee plan. */
export async function payLateFee(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const fee = await feeHere(actor, text(form, "fee"));
    if (!fee.ok) return fee;
    const { error } = await actor.supabase.rpc("library_late_fee_paid", { p_fee: fee.id });
    return error ? refused(error, "marking a late fee paid") : { ok: true, done: "paid", at: { fee: fee.id } };
  });
}
