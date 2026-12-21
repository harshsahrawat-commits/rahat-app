"use server";

/**
 * A child's fee choices and concessions (docs/fees.md, part 2): whoever keeps
 * fees, and the admin, put Kabir on transport's Band 2 from a month, give
 * Meera the staff-child concession from a month, or take either away. Each
 * runs from a SaveForm (components/app/SaveForm.tsx) and answers with the
 * child's page address, with ?saved or ?error=<word> (lib/fees/words.ts,
 * FEES_CHILD_ERRORS), which the form opens.
 *
 * The database holds every rule (migration 20261222010000): who may write
 * (schools_i_keep_fees()), a choice the head has, one choice of a head and
 * one holding of a concession a month, months on the first of the month.
 * The checks here come first only so a mistake arrives in plain words.
 *
 * The school comes from the address (#34), and the person is re-read from
 * their sign-in (staffForAction, supabase.auth.getUser()).
 */

import { revalidatePath } from "next/cache";
import { monthBox } from "@/lib/fees/totals";
import { nameFrom, saveMark } from "@/lib/fees/plan-form";
import type { FeesChildError } from "@/lib/fees/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

type Outcome = { ok: true } | { ok: false; error: FeesChildError };

function refused(error: { code?: string; hint?: string | null }, what: string): Outcome {
  if (error.hint === "fees_months") return { ok: false, error: "overlap" };
  if (error.hint === "fees_choice_unknown") return { ok: false, error: "choice" };
  if (error.code === "23514") return { ok: false, error: "months" };
  if (error.code === "42501") return { ok: false, error: "not_yours" };
  console.error(`[fees] ${what} failed:`, error);
  return { ok: false, error: "try_again" };
}

async function who(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: FeesChildError }> {
  const got = await staffForAction(slug);
  if (got.ok) return got;
  return { ok: false, error: got.refusal === "sign_in" ? "sign_in" : got.refusal === "try_again" ? "try_again" : "not_yours" };
}

/** The child, from the form; null when it is not an id. */
function childOf(form: FormData): string | null {
  const id = form.get("student");
  return typeof id === "string" && isUuid(id) ? id : null;
}

/**
 * The child's page address with the outcome, for the form to open as a full
 * page load (components/app/SaveForm.tsx; #252). A value new on every save (n)
 * keeps each load a fresh address.
 */
function answer(slug: string, student: string | null, outcome: Outcome): string {
  const page = student ? `/${slug}/fees/children/${student}` : `/${slug}/fees`;
  revalidatePath(page);
  return `${page}?${outcome.ok ? "saved=1" : `error=${outcome.error}`}&n=${saveMark()}`;
}

/** The months typed: from, and until or open; null when until comes before from. */
function monthsOf(form: FormData): { from: string; to: string | null } | null {
  const from = monthBox(form.get("from"));
  if (!from) return null;
  const rawTo = form.get("to");
  if (typeof rawTo !== "string" || rawTo.trim() === "") return { from, to: null };
  const to = monthBox(rawTo);
  return to && to >= from ? { from, to } : null;
}

/** Puts a child on a choice of a head, such as transport's Band 2, from a month. */
export async function addChildChoice(slug: string, form: FormData): Promise<string> {
  const student = childOf(form);
  return answer(slug, student, await addChoice(slug, student, form));
}

async function addChoice(slug: string, student: string | null, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const head = form.get("head");
  if (!student || typeof head !== "string" || !isUuid(head)) return { ok: false, error: "try_again" };
  const choice = nameFrom(form.get("choice"));
  if (!choice) return { ok: false, error: "choice" };
  const months = monthsOf(form);
  if (!months) return { ok: false, error: "months" };
  const { error } = await me.actor.supabase
    .from("fee_child_choices")
    .insert({ school_id: me.actor.schoolId, student_id: student, head_id: head, choice, from_month: months.from, to_month: months.to });
  return error ? refused(error, "putting a child on a choice") : { ok: true };
}

/** Gives a child a concession from a month. */
export async function addChildConcession(slug: string, form: FormData): Promise<string> {
  const student = childOf(form);
  return answer(slug, student, await addConcession(slug, student, form));
}

async function addConcession(slug: string, student: string | null, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const concession = form.get("concession");
  if (!student || typeof concession !== "string" || !isUuid(concession)) return { ok: false, error: "try_again" };
  const months = monthsOf(form);
  if (!months) return { ok: false, error: "months" };
  const { error } = await me.actor.supabase
    .from("fee_child_concessions")
    .insert({ school_id: me.actor.schoolId, student_id: student, concession_id: concession, from_month: months.from, to_month: months.to });
  return error ? refused(error, "giving a concession") : { ok: true };
}

/** Takes a child's choice away. */
export async function removeChildChoice(slug: string, form: FormData): Promise<string> {
  const student = childOf(form);
  return answer(slug, student, await removeRow(slug, student, form, "fee_child_choices"));
}

/** Takes a child's concession away. */
export async function removeChildConcession(slug: string, form: FormData): Promise<string> {
  const student = childOf(form);
  return answer(slug, student, await removeRow(slug, student, form, "fee_child_concessions"));
}

async function removeRow(slug: string, student: string | null, form: FormData, table: "fee_child_choices" | "fee_child_concessions"): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const id = form.get("row");
  if (!student || typeof id !== "string" || !isUuid(id)) return { ok: false, error: "try_again" };
  const { data, error } = await me.actor.supabase.from(table).delete().eq("id", id).eq("school_id", me.actor.schoolId).eq("student_id", student).select("id");
  if (error) return refused(error, `removing from ${table}`);
  return data && data.length > 0 ? { ok: true } : { ok: false, error: "not_yours" };
}
