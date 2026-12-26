/**
 * A child's fees as the parent endpoints hand them on (docs/fees.md, part 6):
 * the contract of GET /api/parent/children/[studentId]/fees, which the
 * family's Fees page reads, and Android and iOS will read too.
 *
 * Sunita sees Kabir's fees month by month and head by head, as on a fee
 * receipt (the owner, 30 November 2026): what is due, what stands paid, what
 * she said she paid that waits for the school to confirm, and what is still
 * owed. Beside them, the school's ways to pay from Rahat (only those switched
 * on, fees_pay_ways()) and what she said she paid, each waiting, confirmed
 * or not received with the school's note.
 *
 * Built field by field from the database's answers, so a function that grows
 * a column never widens what a family is sent. Amounts are added in paise, so
 * ₹0.10 three times is ₹0.30.
 */

import type { TaxRefusal } from "@/lib/fees/tax-certificate";
import type { Database } from "@/lib/supabase/database.types";

type MonthRow = Database["public"]["Functions"]["fee_child_months"]["Returns"][number];
type WaysRow = Database["public"]["Functions"]["fees_pay_ways"]["Returns"][number];

/** A claim as the endpoint reads it: fee_pay_claims with its lines' months. */
export type ClaimRow = {
  id: string;
  way: string;
  reference: string;
  note: string;
  amount: number | string;
  paid_on: string;
  status: string;
  status_note: string | null;
  claimed_at: string;
  fee_pay_claim_lines: { month: string }[] | null;
};

export type FamilyFeeLine = {
  headId: string;
  head: string;
  /** The head's amount before any concession (fee_child_months().amount). */
  charge: number;
  /** What the child's concessions take off it; due is charge less concession. */
  concession: number;
  due: number;
  paid: number;
  waiting: number;
  /** Due less what stands paid and what is waiting, never below nothing. */
  owed: number;
};

export type FamilyFeeMonth = {
  /** The month's first day, YYYY-MM-DD. */
  month: string;
  /** The earliest day a head of the month is due. */
  dueOn: string;
  lines: FamilyFeeLine[];
  due: number;
  paid: number;
  waiting: number;
  owed: number;
  /** owed: something is still owed; waiting: nothing owed, some waits for the school; paid: all paid. */
  state: "owed" | "waiting" | "paid";
};

export type FamilyPayWays = {
  upi: { upiId: string; name: string; merchantCode: string | null } | null;
  bank: { holder: string; account: string; ifsc: string; bankName: string | null } | null;
};

export type FamilyClaim = {
  id: string;
  way: "upi" | "bank_transfer";
  reference: string;
  note: string;
  amount: number;
  paidOn: string;
  status: "waiting" | "confirmed" | "not_received";
  /** The school's note when it did not receive it. */
  statusNote: string | null;
  months: string[];
};

export type ChildFees = {
  sessionName: string;
  months: FamilyFeeMonth[];
  ways: FamilyPayWays;
  claims: FamilyClaim[];
};

const paise = (n: number | string | null | undefined) => Math.round(Number(n ?? 0) * 100);
const rupees = (p: number) => p / 100;

/** The months with anything due, paid or waiting, oldest first, each line in the plan's order. */
export function feeMonths(rows: MonthRow[]): FamilyFeeMonth[] {
  const byMonth = new Map<string, MonthRow[]>();
  for (const row of rows) {
    const list = byMonth.get(row.month) ?? [];
    list.push(row);
    byMonth.set(row.month, list);
  }
  const months: FamilyFeeMonth[] = [];
  for (const [month, list] of [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const lines = list
      .map((r) => {
        const due = paise(r.due);
        const paid = paise(r.paid);
        const waiting = paise(r.waiting);
        return {
          headId: r.head_id,
          head: r.head,
          charge: paise(r.amount),
          concession: paise(r.concession),
          due,
          paid,
          waiting,
          owed: Math.max(0, due - paid - waiting),
        };
      })
      .filter((l) => l.due > 0 || l.paid > 0 || l.waiting > 0);
    if (lines.length === 0) continue;
    const sum = (k: "due" | "paid" | "waiting" | "owed") => lines.reduce((t, l) => t + l[k], 0);
    const owed = sum("owed");
    const waiting = sum("waiting");
    months.push({
      month,
      dueOn: list.map((r) => r.due_on).sort()[0]!,
      lines: lines.map((l) => ({
        ...l,
        charge: rupees(l.charge),
        concession: rupees(l.concession),
        due: rupees(l.due),
        paid: rupees(l.paid),
        waiting: rupees(l.waiting),
        owed: rupees(l.owed),
      })),
      due: rupees(sum("due")),
      paid: rupees(sum("paid")),
      waiting: rupees(waiting),
      owed: rupees(owed),
      state: owed > 0 ? "owed" : waiting > 0 ? "waiting" : "paid",
    });
  }
  return months;
}

/** The school's ways to pay, each only while switched on and complete. */
export function payWays(row: WaysRow | null | undefined): FamilyPayWays {
  const upi =
    row?.upi_on && row.upi_id && row.upi_name
      ? { upiId: row.upi_id, name: row.upi_name, merchantCode: row.upi_merchant_code ?? null }
      : null;
  const bank =
    row?.bank_on && row.bank_holder && row.bank_account && row.bank_ifsc
      ? { holder: row.bank_holder, account: row.bank_account, ifsc: row.bank_ifsc, bankName: row.bank_name ?? null }
      : null;
  return { upi, bank };
}

/** What the family said it paid, the newest first. */
export function familyClaims(rows: ClaimRow[]): FamilyClaim[] {
  return [...rows]
    .sort((a, b) => b.claimed_at.localeCompare(a.claimed_at))
    .map((r) => ({
      id: r.id,
      way: r.way === "bank_transfer" ? "bank_transfer" : "upi",
      reference: r.reference,
      note: r.note,
      amount: rupees(paise(r.amount)),
      paidOn: r.paid_on,
      status: r.status === "confirmed" ? "confirmed" : r.status === "not_received" ? "not_received" : "waiting",
      statusNote: r.status_note,
      months: [...new Set((r.fee_pay_claim_lines ?? []).map((l) => l.month))].sort(),
    }));
}

/**
 * What a family's "I've paid" pays for the months it chose: every head of
 * each month still owed, for what is still owed of it. Months with nothing
 * owed add nothing; null when nothing is owed at all.
 */
export function claimLines(rows: MonthRow[], months: string[]): { head_id: string; month: string; amount: string }[] | null {
  const chosen = new Set(months);
  const lines = rows
    .filter((r) => chosen.has(r.month))
    .map((r) => ({ head_id: r.head_id, month: r.month, owed: paise(r.due) - paise(r.paid) - paise(r.waiting) }))
    .filter((l) => l.owed > 0)
    .map((l) => ({ head_id: l.head_id, month: l.month, amount: (l.owed / 100).toFixed(2) }));
  return lines.length > 0 ? lines : null;
}

/** The most heads-and-months one payment carries, as fees_claim_payment() allows. */
export const MAX_PAY_LINES = 60;

/** How many heads-and-months the chosen months pay: each head still owed. */
export function payLineCount(months: FamilyFeeMonth[], chosen: string[]): number {
  const set = new Set(chosen);
  return months.filter((m) => set.has(m.month)).reduce((t, m) => t + m.lines.filter((l) => l.owed > 0).length, 0);
}

/** What a payment's lines come to, in paise, so two amounts compare exactly. */
export function linesPaise(lines: { amount: string }[]): number {
  return lines.reduce((t, l) => t + paise(l.amount), 0);
}

/** An amount a family sends ("7000.00" or 7000), in paise; null when it isn't one. */
export function amountPaise(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  return /^\d{1,9}(\.\d{1,2})?$/.test(text) ? paise(text) : null;
}

/** The months a family would pay by default: each still owed whose due day has come. */
export function owedByNow(months: FamilyFeeMonth[], today: string): string[] {
  return months.filter((m) => m.state === "owed" && m.dueOn <= today).map((m) => m.month);
}

/** One head of the Pay box's breakdown: the ticked months' charge, concession, what already stands paid or waits, and what this payment pays. */
export type PayBreakdownRow = { headId: string; head: string; charge: number; concession: number; paid: number; toPay: number };

/**
 * What the family is about to pay, head by head, for the months ticked
 * (Harsh, 22 December 2026: a parent sees the breakdown of the charges
 * before paying). Each head still owed in those months: its charge, the
 * concession taken off, what already stands paid or waits for the school,
 * and what this payment pays, which is what I've paid sends for it
 * (claimLines()). The rows' "to pay" adds up to owedFor() exactly.
 */
export function payBreakdown(months: FamilyFeeMonth[], chosen: string[]): PayBreakdownRow[] {
  const set = new Set(chosen);
  const byHead = new Map<string, { headId: string; head: string; charge: number; concession: number; paid: number; toPay: number }>();
  for (const m of months) {
    if (!set.has(m.month)) continue;
    for (const l of m.lines) {
      if (l.owed <= 0) continue;
      const row = byHead.get(l.headId) ?? { headId: l.headId, head: l.head, charge: 0, concession: 0, paid: 0, toPay: 0 };
      row.charge += paise(l.charge);
      row.concession += paise(l.concession);
      row.paid += paise(l.paid) + paise(l.waiting);
      row.toPay += paise(l.owed);
      byHead.set(l.headId, row);
    }
  }
  return [...byHead.values()].map((r) => ({ ...r, charge: rupees(r.charge), concession: rupees(r.concession), paid: rupees(r.paid), toPay: rupees(r.toPay) }));
}

/** What the chosen months come to, in rupees. */
export function owedFor(months: FamilyFeeMonth[], chosen: string[]): number {
  const set = new Set(chosen);
  return rupees(months.filter((m) => set.has(m.month)).reduce((t, m) => t + paise(m.owed), 0));
}

/** What the parent fee endpoints say when they cannot answer. */
export const FEES_ROUTE_WORDS = {
  notYours: "That child isn't on your list.",
  failed: "Couldn't load right now. Try again in a moment.",
  sendFailed: "Couldn't send that. Try again in a moment.",
  months: "Choose a month to pay.",
  tooMany: "That is too many months for one payment. Choose fewer.",
  changed:
    "What these months come to changed while you were paying, so this wasn't sent. Open Fees again; if you already paid, tell the school's office your bank reference.",
} as const;

/** Months as the endpoints take them: first days, YYYY-MM-01, at most 24. */
export function monthsFrom(value: unknown): string[] | null {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : null;
  if (!list || list.length === 0 || list.length > 24) return null;
  const months = list.map((m) => (typeof m === "string" ? m.trim() : ""));
  return months.every((m) => /^\d{4}-(0[1-9]|1[0-2])-01$/.test(m)) ? [...new Set(months)].sort() : null;
}

/** The family's words for each refusal fees_claim_payment() can give. */
export const CLAIM_REFUSALS: Record<string, string> = {
  fees_not_yours: "Your school takes fees at the office.",
  fees_pay_off: "Your school takes fees at the office.",
  fees_pay_way: "Your school doesn't take this way of paying. Choose another.",
  fees_claim_reference: "Type the bank's reference your app shows: 6 to 30 letters and digits.",
  fees_claim_used: "This bank reference was already given for a payment. Check it and try again.",
  fees_pay_day: "The day you paid is today or in the last 30 days.",
  fees_pay_lines: "Choose a month to pay.",
  fees_pay_too_much: "These months are already paid or waiting for the school. Open Fees again to see what is owed.",
};

/** The family's words for each reason no fee certificate for income tax was made (lib/fees/tax-certificate.ts, TaxRefusal). */
export const TAX_REFUSALS: Record<TaxRefusal | "failed" | "not_shown", string> = {
  not_yours: "Your school takes fees at the office.",
  heads: "The school hasn't marked every fee you paid for income tax yet. Ask its office.",
  nothing: "Nothing paid in that year counts for income tax.",
  making: "It is being printed. Open Fees again in two minutes.",
  no_prefix: "The school hasn't finished setting up its documents, so it can't number a certificate yet. Ask its office.",
  try_again: "Couldn't make it just now. Try again in a moment.",
  failed: "Couldn't print it just now. Try again in two minutes.",
  not_shown: "It is made, but couldn't be shown just now. Try again in a moment.",
};

/** The day n days before a YYYY-MM-DD day: the earliest "Paid on" a family may give is 30 days back. */
export function daysBefore(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}
