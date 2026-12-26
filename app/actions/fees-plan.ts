"use server";

/**
 * The Fee plan page's saves (docs/fees.md, part 2): whoever keeps fees, and
 * the admin, start the session's plan, add and remove fee heads, set each
 * head's amounts, and add and remove concessions. Each runs from a SaveForm
 * (components/app/SaveForm.tsx) and answers with the page's address, with
 * ?saved or ?error=<word> (lib/fees/words.ts, FEE_PLAN_ERRORS), which the
 * form opens.
 *
 * The database holds every rule (migration 20261222010000): who may write
 * (the fee tables' write rules, schools_i_keep_fees()), names, months, due
 * days, amounts and percentages, an amount that fits its head, a choice
 * children are on that can't be renamed or removed. The checks here come
 * first only so a mistake arrives in plain words.
 *
 * The school comes from the address (#34), and the person is re-read from
 * their sign-in (staffForAction, supabase.auth.getUser()). A read that fails
 * answers "try again", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { saveMark } from "@/lib/fees/plan-form";
import { amountFrom, dueDayFrom, monthsFrom, nameFrom, percentFrom } from "@/lib/fees/plan-form";
import { keepsFeesAt, readCurrentSession } from "@/lib/fees/reads";
import type { FeePlanError } from "@/lib/fees/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

type Refused = { ok: false; error: FeePlanError };
type Outcome = { ok: true } | Refused;

/** The database's refusals, as the page's words. */
function refused(error: { code?: string; hint?: string | null }, what: string): Refused {
  if (error.hint === "fees_choice_in_use") return { ok: false, error: "choice_in_use" };
  if (error.hint === "fees_head_paid") return { ok: false, error: "head_paid" };
  if (error.hint === "fees_head_kind" || error.hint === "fees_rate_kind") return { ok: false, error: "head_kind" };
  if (error.code === "23505") return { ok: false, error: "name_taken" };
  if (error.code === "42501") return { ok: false, error: "not_yours" };
  console.error(`[fees] ${what} failed:`, error);
  return { ok: false, error: "try_again" };
}

/** The person and the school, or why not. */
async function who(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: FeePlanError }> {
  const got = await staffForAction(slug);
  if (got.ok) return got;
  return { ok: false, error: got.refusal === "sign_in" ? "sign_in" : got.refusal === "try_again" ? "try_again" : "not_yours" };
}

/**
 * The page's address with the outcome, for the form to open (components/app/SaveForm.tsx):
 * a full page load, because Next.js 15.5 can leave a long page unredrawn
 * after a save (#252, #1505's browser walk). The address carries a value new
 * on every save (n), so the load is never only a jump to the #part.
 */
function answer(slug: string, outcome: Outcome, at?: string): string {
  revalidatePath(`/${slug}/fees/plan`);
  const query = `${outcome.ok ? "saved=1" : `error=${outcome.error}`}&n=${saveMark()}`;
  return `/${slug}/fees/plan?${query}${at ? `#${at}` : ""}`;
}

function combineFrom(raw: unknown): "larger" | "add" | null {
  return raw === "larger" || raw === "add" ? raw : null;
}

/** Starts the current session's plan, with how two concessions for one child count. */
export async function startFeePlan(slug: string, form: FormData): Promise<string> {
  return answer(slug, await startPlan(slug, form));
}

async function startPlan(slug: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const combine = combineFrom(form.get("combine"));
  if (!combine) return { ok: false, error: "try_again" };
  let session;
  try {
    session = await readCurrentSession(me.actor);
  } catch {
    return { ok: false, error: "try_again" };
  }
  if (!session) return { ok: false, error: "try_again" };
  const { error } = await me.actor.supabase
    .from("fee_plans")
    .insert({ school_id: me.actor.schoolId, session_id: session.id, concessions_combine: combine });
  // A second press of Start finds the plan already there: nothing to do.
  if (error && error.code !== "23505") return refused(error, "starting the plan");
  return { ok: true };
}

/** Changes how two concessions for one child count. */
export async function setFeeCombine(slug: string, form: FormData): Promise<string> {
  return answer(slug, await setCombine(slug, form));
}

async function setCombine(slug: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const plan = form.get("plan");
  const combine = combineFrom(form.get("combine"));
  if (typeof plan !== "string" || !isUuid(plan) || !combine) return { ok: false, error: "try_again" };
  const { data, error } = await me.actor.supabase
    .from("fee_plans")
    .update({ concessions_combine: combine })
    .eq("id", plan)
    .eq("school_id", me.actor.schoolId)
    .select("id");
  if (error) return refused(error, "changing how concessions count");
  // No row changed: the plan is not this person's to change (the write rule hid it).
  return data && data.length > 0 ? { ok: true } : { ok: false, error: "not_yours" };
}

/** Adds a fee head to the plan. */
export async function addFeeHead(slug: string, form: FormData): Promise<string> {
  return answer(slug, await addHead(slug, form), "heads");
}

async function addHead(slug: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const plan = form.get("plan");
  if (typeof plan !== "string" || !isUuid(plan)) return { ok: false, error: "try_again" };
  const name = nameFrom(form.get("name"));
  if (!name) return { ok: false, error: "name" };
  const chargedBy = form.get("charged_by");
  if (chargedBy !== "class" && chargedBy !== "choice") return { ok: false, error: "try_again" };
  const months = monthsFrom(form.getAll("months"));
  if (!months) return { ok: false, error: "months" };
  const dueDay = dueDayFrom(form.get("due_day"));
  if (!dueDay) return { ok: false, error: "due_day" };
  const { supabase, schoolId } = me.actor;
  const last = await supabase.from("fee_heads").select("sort_order").eq("plan_id", plan).eq("school_id", schoolId).order("sort_order", { ascending: false }).limit(1);
  if (last.error) return refused(last.error, "reading the heads");
  const { error } = await supabase.from("fee_heads").insert({
    school_id: schoolId,
    plan_id: plan,
    name,
    charged_by: chargedBy,
    months,
    due_day: dueDay,
    sort_order: (last.data?.[0]?.sort_order ?? 0) + 1,
  });
  return error ? refused(error, "adding a head") : { ok: true };
}

/** Removes a fee head, with its amounts and every child's choice of it. */
export async function removeFeeHead(slug: string, form: FormData): Promise<string> {
  return answer(slug, await removeRow(slug, form, "head", "fee_heads"), "heads");
}

/** Removes a concession, and with it every child's holding of it. */
export async function removeFeeConcession(slug: string, form: FormData): Promise<string> {
  return answer(slug, await removeRow(slug, form, "concession", "fee_concessions"), "concessions");
}

/** Removes one choice of a head charged by choice. */
export async function removeFeeChoice(slug: string, form: FormData): Promise<string> {
  return answer(slug, await removeRow(slug, form, "rate", "fee_rates"), "heads");
}

async function removeRow(slug: string, form: FormData, field: string, table: "fee_heads" | "fee_concessions" | "fee_rates"): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const id = form.get(field);
  if (typeof id !== "string" || !isUuid(id)) return { ok: false, error: "try_again" };
  const { data, error } = await me.actor.supabase.from(table).delete().eq("id", id).eq("school_id", me.actor.schoolId).select("id");
  if (error) return refused(error, `removing from ${table}`);
  return data && data.length > 0 ? { ok: true } : { ok: false, error: "not_yours" };
}

/**
 * Saves a head charged by Class: one amount for each Class, an empty box
 * taking that Class's amount away. Each box is named amount.<Class id>.
 */
export async function saveClassAmounts(slug: string, form: FormData): Promise<string> {
  return answer(slug, await saveClasses(slug, form), "heads");
}

async function saveClasses(slug: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const head = form.get("head");
  if (typeof head !== "string" || !isUuid(head)) return { ok: false, error: "try_again" };
  const wanted = new Map<string, number | undefined>();
  for (const [key, value] of form.entries()) {
    if (!key.startsWith("amount.")) continue;
    const classId = key.slice("amount.".length);
    if (!isUuid(classId)) return { ok: false, error: "try_again" };
    const amount = amountFrom(value);
    if (amount === null) return { ok: false, error: "amount" };
    wanted.set(classId, amount);
  }
  const { supabase, schoolId } = me.actor;
  const held = await supabase.from("fee_rates").select("id, class_level_id, amount").eq("head_id", head).eq("school_id", schoolId);
  if (held.error) return refused(held.error, "reading the amounts");
  const byClass = new Map((held.data ?? []).map((r) => [r.class_level_id, r]));
  for (const [classId, amount] of wanted) {
    const row = byClass.get(classId);
    if (amount === undefined) {
      if (!row) continue;
      const { error } = await supabase.from("fee_rates").delete().eq("id", row.id).eq("school_id", schoolId);
      if (error) return refused(error, "taking an amount away");
    } else if (row) {
      if (Number(row.amount) === amount) continue;
      const { error } = await supabase.from("fee_rates").update({ amount }).eq("id", row.id).eq("school_id", schoolId);
      if (error) return refused(error, "changing an amount");
    } else {
      const { error } = await supabase.from("fee_rates").insert({ school_id: schoolId, head_id: head, class_level_id: classId, amount });
      if (error) return refused(error, "adding an amount");
    }
  }
  return { ok: true };
}

/** Adds a choice, such as Band 2, with its amount, to a head charged by choice. */
export async function addFeeChoice(slug: string, form: FormData): Promise<string> {
  return answer(slug, await addChoice(slug, form), "heads");
}

async function addChoice(slug: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const head = form.get("head");
  if (typeof head !== "string" || !isUuid(head)) return { ok: false, error: "try_again" };
  const choice = nameFrom(form.get("choice"));
  const amount = amountFrom(form.get("amount"));
  if (!choice || amount === undefined) return { ok: false, error: "choice" };
  if (amount === null) return { ok: false, error: "amount" };
  const { error } = await me.actor.supabase.from("fee_rates").insert({ school_id: me.actor.schoolId, head_id: head, choice, amount });
  return error ? refused(error, "adding a choice") : { ok: true };
}

/** Adds a concession with the heads it reduces. */
export async function addFeeConcession(slug: string, form: FormData): Promise<string> {
  return answer(slug, await addConcession(slug, form), "concessions");
}

async function addConcession(slug: string, form: FormData): Promise<Outcome> {
  const me = await who(slug);
  if (!me.ok) return me;
  const plan = form.get("plan");
  if (typeof plan !== "string" || !isUuid(plan)) return { ok: false, error: "try_again" };
  const name = nameFrom(form.get("name"));
  if (!name) return { ok: false, error: "name" };
  const percent = percentFrom(form.get("percent"));
  if (percent === null) return { ok: false, error: "percent" };
  const heads = [...new Set(form.getAll("heads"))];
  if (heads.length === 0) return { ok: false, error: "heads" };
  if (!heads.every((h): h is string => typeof h === "string" && isUuid(h))) return { ok: false, error: "try_again" };
  const { supabase, schoolId } = me.actor;
  const made = await supabase.from("fee_concessions").insert({ school_id: schoolId, plan_id: plan, name, percent }).select("id").single();
  if (made.error) return refused(made.error, "adding a concession");
  const { error } = await supabase
    .from("fee_concession_heads")
    .insert(heads.map((head_id) => ({ concession_id: made.data.id, head_id, school_id: schoolId })));
  if (error) {
    // A concession that reduces nothing would mislead: take it away again.
    await supabase.from("fee_concessions").delete().eq("id", made.data.id).eq("school_id", schoolId);
    return refused(error, "linking a concession's heads");
  }
  return { ok: true };
}

/**
 * Marks which of one session's heads count on the yearly fee certificate for
 * income tax (docs/fees.md, part 9): tuition does; a development fee, a
 * donation or the bus doesn't. A head left unmarked stays as it was, and so
 * does one whose answer the person didn't change: was-<head> says what the
 * page showed, so Save on a page opened earlier never undoes a colleague's
 * answer (#1653). When such an answer is not what the plan holds any more, by
 * a colleague or by a save of their own that got no reply, the page says so
 * (?tax_saved=moved, or ?tax_moved=1 beside a refusal, #1662). What happened
 * shows under "Income tax" itself (?tax_saved or ?tax_error), far below the
 * top of the page.
 */
export async function markFeesForTax(slug: string, form: FormData): Promise<string> {
  const outcome = await markForTax(slug, form);
  revalidatePath(`/${slug}/fees/plan`);
  const said = outcome.ok ? `tax_saved=${outcome.moved ? "moved" : "1"}` : `tax_error=${outcome.error}${outcome.moved ? "&tax_moved=1" : ""}`;
  return `/${slug}/fees/plan?${said}&n=${saveMark()}#tax`;
}

/** An answer as the page's form says it; "" is a head not marked yet. */
const TAX_ANSWERS: Record<string, boolean | null | undefined> = { yes: true, no: false, "": null };

async function markForTax(slug: string, form: FormData): Promise<{ ok: true; moved: boolean } | (Refused & { moved?: boolean })> {
  const me = await who(slug);
  if (!me.ok) return me;
  const { supabase, schoolId } = me.actor;
  const said: Record<"yes" | "no", string[]> = { yes: [], no: [] };
  // What the page showed for each head the person left alone, an unmarked one included.
  const left = new Map<string, boolean | null>();
  for (const [name, value] of form.entries()) {
    const [, field, head] = /^(head|was)-(.+)$/.exec(name) ?? [];
    if (!head || !isUuid(head) || typeof value !== "string") continue;
    const other = form.get(field === "head" ? `was-${head}` : `head-${head}`);
    if (field === "head" && (value === "yes" || value === "no") && other !== value) said[value].push(head.toLowerCase());
    const shown = TAX_ANSWERS[value];
    if (field === "was" && (other === null || other === value) && shown !== undefined) left.set(head.toLowerCase(), shown);
  }
  let moved = false;
  if (left.size > 0) {
    const now = await supabase.from("fee_heads").select("id, counts_for_tax").eq("school_id", schoolId).in("id", [...left.keys()]);
    if (now.error) return refused(now.error, "reading which fees count for income tax");
    moved = (now.data ?? []).some((h) => h.counts_for_tax !== left.get(h.id));
  }
  const answered = said.yes.length + said.no.length > 0 || [...left.values()].some((shown) => shown !== null);
  if (!answered && !moved) return { ok: false, error: "tax_none" };
  for (const counts of ["yes", "no"] as const) {
    const heads = said[counts];
    if (heads.length === 0) continue;
    const { data, error } = await supabase
      .from("fee_heads")
      .update({ counts_for_tax: counts === "yes" })
      .eq("school_id", schoolId)
      .in("id", heads)
      .select("id");
    if (error) return { ...refused(error, "marking which fees count for income tax"), moved };
    // The write rule changes no row for someone who keeps no fees here, with no error; and a head taken off the plan meanwhile is gone.
    if ((data ?? []).length === 0 && !(await keepsFees(me.actor))) return { ok: false, error: "not_yours" };
    if ((data ?? []).length < heads.length) return { ok: false, error: "try_again", moved };
  }
  return { ok: true, moved };
}

/** Whether they keep fees here; when that can't be read, they are told to try again, not that they don't. */
async function keepsFees(actor: StaffActor): Promise<boolean> {
  try {
    return await keepsFeesAt(actor);
  } catch (error) {
    console.error("[fees] reading who keeps fees failed:", error);
    return true;
  }
}
