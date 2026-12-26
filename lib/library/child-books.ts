/**
 * The library books one child has now (docs/library.md, parts 9 and 10): for the
 * family's Library page and its lines in "For your information"
 * (lib/waiting/library-items.ts), and the child's own page under Students.
 * Who may read them, the day each is due, how late it is and what that comes
 * to are the database's (library_child_books(), 20261227210000; library_child_late_fees(), 20261227150000), never worked
 * out here.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { LateFee } from "@/lib/library/late-fee";
import type { ChargeKind } from "@/lib/library/words";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";

/** `number` is null while the copy has none; `lateFee` is the one the book was given on, null for none. */
export type ChildBook = {
  id: string;
  title: string;
  author: string | null;
  number: string | null;
  given: string;
  /** The day the loan was typed into Rahat, the first day the family can be told of it. */
  typed: string;
  due: string;
  /** The day the return date was last set: when it was typed, renewed or changed by hand. */
  dueSet: string;
  daysLate: number;
  lateFee: LateFee | null;
  feeSoFar: number;
};

/** The child's books, the first due first; null when the person may not see them or the school's library is off. A failed read throws. */
export async function readChildBooks(db: SupabaseClient<Database>, schoolId: string, studentId: string): Promise<ChildBook[] | null> {
  const read = await db.rpc("library_child_books", { p_school: schoolId, p_student: studentId });
  if (read.error?.hint === "library_not_yours") return null;
  return (readData(read) ?? []).map((b) => ({
    id: b.loan_id,
    title: b.title,
    author: b.author,
    number: b.accession_no,
    given: b.issued_on,
    typed: b.typed_on,
    due: b.due_on,
    dueSet: b.due_set_on,
    daysLate: b.days_late,
    lateFee:
      b.late_fee_charged === null || b.late_fee_amount === null
        ? null
        : { charged: b.late_fee_charged === "book" ? "book" : "day", amount: Number(b.late_fee_amount), most: b.late_fee_most === null ? null : Number(b.late_fee_most) },
    feeSoFar: Number(b.late_fee_so_far),
  }));
}

/** The books each of a family's children has now, by child: asked only of the schools whose library is on. A failed read throws. */
export async function readFamilyBooks(db: SupabaseClient<Database>, children: readonly { id: string; schoolId: string }[]): Promise<Map<string, ChildBook[]>> {
  const schools = [...new Set(children.map((c) => c.schoolId))];
  const on = await Promise.all(schools.map(async (s) => readData(await db.rpc("library_on", { s })) === true));
  const theirs = children.filter((c) => on[schools.indexOf(c.schoolId)]);
  return new Map(await Promise.all(theirs.map(async (c) => [c.id, (await readChildBooks(db, c.schoolId, c.id)) ?? []] as const)));
}

/** What a child still owes the library: a late fee, or the MRP of a book they lost. */
export type OwedFee = {
  id: string;
  kind: ChargeKind;
  title: string;
  /** The days counted; null for a lost book's MRP. */
  days: number | null;
  /** The day the book came back or was marked lost. */
  until: string;
  amount: number;
  /** What is left of the amount: a payment in Fees may have paid a part. */
  owed: number;
  /** The family says it has paid, and Accounts has not confirmed it. */
  waiting: boolean;
  /** Paid with the school fees, not at the library. */
  inFees: boolean;
};

/** A child's late fees and lost books still to be paid, the newest first; for the people who may see the child's books. A failed read throws. */
export async function readLateFeesOwed(db: SupabaseClient<Database>, schoolId: string, studentId: string): Promise<OwedFee[]> {
  return (readData(await db.rpc("library_child_late_fees", { p_school: schoolId, p_student: studentId })) ?? [])
    .filter((f) => f.standing === "owed" || f.standing === "waiting")
    .map((f) => ({
      id: f.fee_id,
      kind: f.kind === "lost" ? ("lost" as const) : ("late" as const),
      title: f.title,
      days: f.days,
      until: f.ended_on,
      amount: Number(f.amount),
      owed: Number(f.owed),
      waiting: f.standing === "waiting",
      inFees: f.in_fees,
    }));
}
