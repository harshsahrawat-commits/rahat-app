/**
 * Reading a child's fees for the parent endpoints (docs/fees.md, part 6):
 * GET /api/parent/children/[studentId]/fees, its note and its "I've paid".
 *
 * The child must be the caller's own: one parent_children_display() names,
 * as every per-child parent endpoint checks (#202, gap 5), because the
 * students table and fee_child_readable() also let in Accounts, the
 * principal and the child's Class teacher. A child not on the list and a
 * made-up id are the same "not yours". The school's current session comes
 * from fees_child_session(), which refuses with fees_not_yours when the
 * school has fees switched off: then the family has no fees to see, and the
 * page says the school keeps fees at the office. Everything else is the
 * database's: fee_child_months(), fees_pay_ways() and the family's claims,
 * which fee_child_readable() lets them read.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { taxYears, type TaxYear } from "@/lib/fees/tax";
import { familyClaims, feeMonths, payWays, type ChildFees, type ClaimRow } from "./fees";

type Db = SupabaseClient<Database>;
type MonthRow = Database["public"]["Functions"]["fee_child_months"]["Returns"][number];

export type ChildFeesRead =
  | { kind: "not_yours" }
  | { kind: "off" }
  | { kind: "failed"; error: unknown }
  | { kind: "ok"; schoolId: string; sessionId: string; sessionName: string; rows: MonthRow[] };

/**
 * The caller's own child and their school, or "not yours": a member of staff
 * who reads the child through the students table is not their family.
 */
export async function readOwnChild(db: Db, studentId: string): Promise<{ kind: "ok"; schoolId: string } | { kind: "not_yours" } | { kind: "failed"; error: unknown }> {
  const [own, child] = await Promise.all([
    db.rpc("parent_children_display"),
    db.from("students").select("id, school_id").eq("id", studentId).is("archived_at", null).maybeSingle(),
  ]);
  if (own.error) return { kind: "failed", error: own.error };
  if (child.error) return { kind: "failed", error: child.error };
  if (!(own.data ?? []).some((row) => row.student_id === studentId) || !child.data) return { kind: "not_yours" };
  return { kind: "ok", schoolId: child.data.school_id };
}

/** The child, their school and session, and their month-by-month lines. */
export async function readChildMonths(db: Db, studentId: string): Promise<ChildFeesRead> {
  const child = await readOwnChild(db, studentId);
  if (child.kind !== "ok") return child;
  const schoolId = child.schoolId;
  const session = await db.rpc("fees_child_session", { s: schoolId, stu: studentId });
  if (session.error) return session.error.hint === "fees_not_yours" ? { kind: "off" } : { kind: "failed", error: session.error };
  const current = (session.data ?? [])[0];
  if (!current) return { kind: "off" };
  const rows = await db.rpc("fee_child_months", { s: schoolId, stu: studentId, p_session: current.session_id });
  if (rows.error) return rows.error.hint === "fees_not_yours" ? { kind: "off" } : { kind: "failed", error: rows.error };
  return { kind: "ok", schoolId, sessionId: current.session_id, sessionName: current.name, rows: rows.data ?? [] };
}

/** The whole of a child's fees for the family: months, ways to pay, and what they said they paid. */
export async function readChildFees(db: Db, studentId: string): Promise<{ kind: "ok"; fees: ChildFees } | Exclude<ChildFeesRead, { kind: "ok" }>> {
  const read = await readChildMonths(db, studentId);
  if (read.kind !== "ok") return read;
  const [ways, claims] = await Promise.all([
    db.rpc("fees_pay_ways", { s: read.schoolId, p_student: studentId }),
    db
      .from("fee_pay_claims")
      .select("id, way, reference, note, amount, paid_on, status, status_note, claimed_at, fee_pay_claim_lines(month)")
      .eq("school_id", read.schoolId)
      .eq("student_id", studentId)
      .eq("session_id", read.sessionId)
      .order("claimed_at", { ascending: false })
      .limit(50),
  ]);
  if (ways.error) return ways.error.hint === "fees_not_yours" ? { kind: "off" } : { kind: "failed", error: ways.error };
  if (claims.error) return { kind: "failed", error: claims.error };
  return {
    kind: "ok",
    fees: {
      sessionName: read.sessionName,
      months: feeMonths(read.rows),
      ways: payWays((ways.data ?? [])[0]),
      claims: familyClaims((claims.data ?? []) as unknown as ClaimRow[]),
    },
  };
}

/** The child's years for the fee certificate for income tax (docs/fees.md, part 9), whatever session the school is in now. */
export async function readTaxYears(
  db: Db,
  studentId: string,
): Promise<{ kind: "ok"; years: TaxYear[] } | { kind: "not_yours" } | { kind: "off" } | { kind: "failed"; error: unknown }> {
  const child = await readOwnChild(db, studentId);
  if (child.kind !== "ok") return child;
  const { data, error } = await db.rpc("fees_tax_years", { s: child.schoolId, stu: studentId });
  if (error) return error.hint === "fees_not_yours" ? { kind: "off" } : { kind: "failed", error };
  return { kind: "ok", years: taxYears(data ?? []) };
}
