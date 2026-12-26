/**
 * The reads behind "Fees not paid" and the principal's fees tile (docs/fees.md,
 * part 8): every child's months (fee_school_months()), which children are one
 * family (fee_family_links()), and, for the page, each late child's name and
 * Section. The sorting and adding up is lib/fees/not-paid.ts.
 *
 * Both database functions answer only whoever keeps fees and the principal
 * (with the fees module on); every read goes through the person's own
 * client, and a failed read throws (readData()). The page also asks who is
 * leaving and their last day (fee_leavers(), whoever keeps fees only; audit d55).
 */

import type { StaffActor } from "@/lib/school/staff-actor";
import { isAdminRole } from "@/lib/roles";
import { readData } from "@/lib/supabase/read-guard";
import { sectionLabel } from "@/lib/school/labels";
import { everyRow, keepsFeesAt, readCurrentSession, readFeeLeavers, schoolMonths } from "./reads";
import { notPaid, paidOfDue, type FamilyLink, type LateFamily } from "./not-paid";
import { readEarlierYears } from "./earlier-years";

type Actor = Pick<StaffActor, "supabase" | "schoolId">;

/** Which child shares a guardian with which (fee_family_links()), page by page. */
async function familyLinks(actor: Actor): Promise<FamilyLink[]> {
  return everyRow((from, to) =>
    actor.supabase
      .rpc("fee_family_links", { s: actor.schoolId })
      .order("student_id", { ascending: true })
      .order("guardian_id", { ascending: true })
      .range(from, to),
  );
}

/** A late child; `lastDay` only for a child who is leaving, the day the office recorded or the family told. */
export type LateChild = { id: string; name: string; admissionNo: string | null; section: string | null; lastDay?: string };
export type NotPaidFamily = LateFamily & { names: LateChild[] };

/**
 * Each child of the session by id: their name, admission number, and the Section they were last in this session
 * by today. A move recorded ahead (7-A to 7-B from 1 January) counts from its first day, as on the Fees pages by
 * Class and Section (lib/fees/reads.ts).
 */
async function childrenOf(actor: Actor, sessionId: string, today: string): Promise<Map<string, LateChild>> {
  const rows = await everyRow((from, to) =>
    actor.supabase
      .from("enrollments")
      .select("student_id, valid_from, students!inner(full_name, admission_no), sections(name, class_levels(name, short_name))")
      .eq("school_id", actor.schoolId)
      .eq("session_id", sessionId)
      .neq("status", "entered_in_error")
      .lte("valid_from", today)
      .order("valid_from", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  const byId = new Map<string, LateChild>();
  // The latest place wins, so a child who moved Section shows where they are now, and a leaver where they were last.
  for (const r of rows) {
    const s = r.sections;
    byId.set(r.student_id, {
      id: r.student_id,
      name: r.students.full_name,
      admissionNo: r.students.admission_no,
      section: s?.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : null,
    });
  }
  return byId;
}

/** The families late today and those waiting for the school to confirm, each with its children's names. */
export async function readNotPaid(actor: Actor, sessionId: string, today: string): Promise<{ late: NotPaidFamily[]; waiting: NotPaidFamily[] }> {
  const [months, links, children, leavers] = await Promise.all([
    schoolMonths(actor, sessionId),
    familyLinks(actor),
    childrenOf(actor, sessionId, today),
    readFeeLeavers(actor),
  ]);
  const { late, waiting } = notPaid(months, links, today);
  const named = (f: LateFamily): NotPaidFamily => ({
    ...f,
    names: f.children
      .map((id) => {
        const child = children.get(id) ?? { id, name: "", admissionNo: null, section: null };
        const lastDay = leavers.get(id);
        return lastDay ? { ...child, lastDay } : child;
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
  return { late: late.map(named), waiting: waiting.map(named) };
}

/** An earlier year with fees still owed (#1606): how much, and by how many families. */
export type EarlierYearOwed = { id: string; name: string; owed: number; families: number };

/**
 * What is still owed from each earlier year, oldest first, for the line on
 * Mr Arun's Fees page: last year's late families, worked out as this year's
 * are (notPaid()), and kept apart from this year's figures. A year with
 * nothing late is left out.
 */
export async function readEarlierYearsOwed(actor: Actor, today: string): Promise<EarlierYearOwed[]> {
  const years = await readEarlierYears(actor);
  if (years.length === 0) return [];
  const links = await familyLinks(actor);
  const owed = await Promise.all(
    years.map(async (y) => {
      const { late } = notPaid(await schoolMonths(actor, y.id), links, today);
      const paise = late.reduce((sum, f) => sum + Math.round(f.owed * 100), 0);
      return { id: y.id, name: y.name, owed: paise / 100, families: late.length };
    }),
  );
  return owed.filter((y) => y.families > 0);
}

/** The principal's fees tile: what stands paid of what has fallen due, and how many families are late. */
export type FeesTile = { paid: number; due: number; late: number } | { failed: true };

/**
 * The tile for the principal and the admin, or null for anyone else, and
 * while the school has no fees module, no current session or nothing
 * charged yet. The principal sees only these numbers, never a family or a
 * child (the owner's rule: principals see the whole school as tiles).
 */
export async function readFeesTile(actor: Actor & Pick<StaffActor, "role">, today: string): Promise<FeesTile | null> {
  if (!isAdminRole(actor.role) && actor.role !== "principal") return null;
  try {
    // The admin keeps fees (schools_i_keep_fees(), which answers only with the module on); the principal is
    // asked whether the module is on and whether they are the principal as the database knows them.
    if (isAdminRole(actor.role)) {
      if (!(await keepsFeesAt(actor))) return null;
    } else {
      const [on, leads] = await Promise.all([
        actor.supabase.rpc("fees_on", { s: actor.schoolId }),
        actor.supabase.rpc("schools_i_principal"),
      ]);
      if (readData(on) !== true || !(readData(leads) ?? []).includes(actor.schoolId)) return null;
    }
    const session = await readCurrentSession(actor);
    if (!session) return null;
    const [months, links] = await Promise.all([schoolMonths(actor, session.id), familyLinks(actor)]);
    if (months.length === 0) return null;
    const { paid, due } = paidOfDue(months, today);
    return { paid, due, late: notPaid(months, links, today).late.length };
  } catch (error) {
    // Said on the tile, never shown as a number or left out (the home page still opens).
    console.error("[fees tile] couldn't add up the fees:", error);
    return { failed: true };
  }
}
