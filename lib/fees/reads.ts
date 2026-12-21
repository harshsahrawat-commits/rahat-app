/**
 * The reads behind the Fee plan page (docs/fees.md, part 2): who may open it,
 * the school's current session, and the plan for it with its heads, amounts
 * and concessions.
 *
 * Every page asks feesForPage() first: the signed-in person's staff row in
 * the school of the address (staffForPage), and the database's own answer
 * that they keep fees there today with the module on (schools_i_keep_fees(),
 * the rule the fee tables' write rules keep), which answers the admin too.
 * Everyone else finds the page not there.
 *
 * Every read is through the person's own client, so the database's read
 * rules hold as well. A failed read throws, through readData(), so the page
 * shows "couldn't load" rather than an empty plan.
 */

import { cache } from "react";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

/** Whether this person keeps fees at this school, as the database answers it. */
export async function keepsFeesAt(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<boolean> {
  const schools = readData(await actor.supabase.rpc("schools_i_keep_fees")) ?? [];
  return schools.includes(actor.schoolId);
}

/** The person and the school, when they keep fees there today; null otherwise, and the page answers not found. */
export const feesForPage = cache(async (slug: string): Promise<StaffActor | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  return (await keepsFeesAt(actor)) ? actor : null;
});

export type CurrentSession = { id: string; name: string };

/** The school's current session, or null while it has none. */
export async function readCurrentSession(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<CurrentSession | null> {
  const school = readData(await actor.supabase.from("schools").select("current_session_id").eq("id", actor.schoolId).maybeSingle());
  const id = school?.current_session_id;
  if (!id) return null;
  const session = readData(await actor.supabase.from("academic_sessions").select("id, name").eq("id", id).eq("school_id", actor.schoolId).maybeSingle());
  return session ? { id: session.id, name: session.name } : null;
}

export type FeeHead = { id: string; name: string; chargedBy: "class" | "choice"; months: number[]; dueDay: number };
export type FeeRate = { id: string; headId: string; classLevelId: string | null; choice: string | null; amount: number };
export type FeeConcession = { id: string; name: string; percent: number; headIds: string[] };
export type ClassLevel = { id: string; name: string };

export type FeePlan = {
  id: string;
  combine: "larger" | "add";
  heads: FeeHead[];
  rates: FeeRate[];
  concessions: FeeConcession[];
};

/** The school's Classes, in their own order, for the amounts by Class. */
export async function readClassLevels(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<ClassLevel[]> {
  const rows =
    readData(await actor.supabase.from("class_levels").select("id, name, sort_order").eq("school_id", actor.schoolId).order("sort_order").order("name")) ?? [];
  return rows.map((r) => ({ id: r.id, name: r.name }));
}

/** The plan for a session with everything that hangs off it; null while the school has none for it. */
export async function readFeePlan(actor: Pick<StaffActor, "supabase" | "schoolId">, sessionId: string): Promise<FeePlan | null> {
  const { supabase, schoolId } = actor;
  const plan = readData(
    await supabase.from("fee_plans").select("id, concessions_combine").eq("school_id", schoolId).eq("session_id", sessionId).maybeSingle(),
  );
  if (!plan) return null;
  const [heads, concessions] = await Promise.all([
    supabase
      .from("fee_heads")
      .select("id, name, charged_by, months, due_day, sort_order, created_at")
      .eq("school_id", schoolId)
      .eq("plan_id", plan.id)
      .order("sort_order")
      .order("created_at"),
    supabase.from("fee_concessions").select("id, name, percent, created_at").eq("school_id", schoolId).eq("plan_id", plan.id).order("created_at"),
  ]);
  const headRows = readData(heads) ?? [];
  const concessionRows = readData(concessions) ?? [];
  const headIds = headRows.map((h) => h.id);
  const concessionIds = concessionRows.map((c) => c.id);
  const [rates, links] = await Promise.all([
    headIds.length
      ? supabase.from("fee_rates").select("id, head_id, class_level_id, choice, amount").eq("school_id", schoolId).in("head_id", headIds).order("choice")
      : Promise.resolve({ data: [], error: null }),
    concessionIds.length
      ? supabase.from("fee_concession_heads").select("concession_id, head_id").eq("school_id", schoolId).in("concession_id", concessionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const rateRows = readData(rates) ?? [];
  const linkRows = readData(links) ?? [];
  return {
    id: plan.id,
    combine: plan.concessions_combine === "add" ? "add" : "larger",
    heads: headRows.map((h) => ({
      id: h.id,
      name: h.name,
      chargedBy: h.charged_by === "choice" ? "choice" : "class",
      months: h.months,
      dueDay: h.due_day,
    })),
    rates: rateRows.map((r) => ({ id: r.id, headId: r.head_id, classLevelId: r.class_level_id, choice: r.choice, amount: Number(r.amount) })),
    concessions: concessionRows.map((c) => ({
      id: c.id,
      name: c.name,
      percent: Number(c.percent),
      headIds: linkRows.filter((l) => l.concession_id === c.id).map((l) => l.head_id),
    })),
  };
}
