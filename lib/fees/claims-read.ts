/**
 * The families' "I've paid" still waiting for Accounts (docs/fees.md,
 * part 7), oldest first, so Mr Arun works through them in the order they
 * came: each with the child, who paid, what, how, the bank's reference and
 * the note a bank statement shows. Through the person's own client, so
 * fee_pay_claims' rule decides who reads them (whoever keeps fees, and the
 * admin); a failed read throws, through readData().
 */

import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";

export type WaitingClaim = {
  id: string;
  studentId: string;
  child: string;
  admissionNo: string | null;
  way: string;
  reference: string;
  note: string;
  amount: number;
  paidOn: string;
  payer: string;
  claimedAt: string;
  months: string[];
};

type Row = {
  id: string;
  student_id: string;
  way: string;
  reference: string;
  note: string;
  amount: number | string;
  paid_on: string;
  payer: string;
  claimed_at: string;
  students: { full_name: string; admission_no: string | null } | null;
  fee_pay_claim_lines: { month: string }[] | null;
};

/** Shapes the rows: each claim's months once each, in order, and its amount as a number. */
export function waitingClaims(rows: Row[]): WaitingClaim[] {
  return [...rows]
    .sort((a, b) => a.claimed_at.localeCompare(b.claimed_at))
    .map((r) => ({
      id: r.id,
      studentId: r.student_id,
      child: r.students?.full_name ?? "",
      admissionNo: r.students?.admission_no ?? null,
      way: r.way,
      reference: r.reference,
      note: r.note,
      amount: Math.round(Number(r.amount) * 100) / 100,
      paidOn: r.paid_on,
      payer: r.payer,
      claimedAt: r.claimed_at,
      months: [...new Set((r.fee_pay_claim_lines ?? []).map((l) => l.month))].sort(),
    }));
}

/** Every claim of this school still waiting, at most 500, oldest first. */
export async function readWaitingClaims(actor: Pick<StaffActor, "supabase" | "schoolId">): Promise<WaitingClaim[]> {
  const rows = readData(
    await actor.supabase
      .from("fee_pay_claims")
      .select("id, student_id, way, reference, note, amount, paid_on, payer, claimed_at, students(full_name, admission_no), fee_pay_claim_lines(month)")
      .eq("school_id", actor.schoolId)
      .eq("status", "waiting")
      .order("claimed_at", { ascending: true })
      .limit(500),
  );
  return waitingClaims((rows ?? []) as Row[]);
}
