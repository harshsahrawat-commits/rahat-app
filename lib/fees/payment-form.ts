/**
 * Reading the Record payment and Cancel payment forms on a child's fees page
 * (docs/fees.md, part 4): what Mr Arun ticks and types when Sunita Mehta
 * hands over a cheque for Kabir's October to December, checked here only so
 * a mistake comes back in plain words before the database refuses it. The
 * database holds every rule itself (fees_record_payment(),
 * fees_cancel_payment(), migration 20261222100000): a line the child owes,
 * never more than is still owed, a reference for all but cash and card, a
 * day of payment today or up to a year before.
 *
 * Pure, so it is tested without a database.
 */

import { amountFrom } from "./plan-form";
import { PAYMENT_WAYS, wayNeedsReference, type PaymentWay } from "./receipt-page";

/** One line the form pays, as fees_record_payment() takes it; the amount stays the digits typed. */
export type PayLine = { head_id: string; month: string; amount: string };

export type PaymentFormError = "lines" | "amount" | "way" | "reference" | "day" | "payer";

export type PaymentForm = {
  receivedOn: string;
  way: PaymentWay;
  reference: string | null;
  payer: string | null;
  lines: PayLine[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])-01$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The value a line's tick box carries: its month and head, "2026-10-01|<head>". */
export function lineKey(month: string, headId: string): string {
  return `${month}|${headId}`;
}

/** The name of the box holding a ticked line's amount. */
export function amountBox(month: string, headId: string): string {
  return `amount:${lineKey(month, headId)}`;
}

/** Typed words, trimmed and with runs of spaces made one; null when empty. */
function words(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim().replace(/\s+/g, " ");
  return t === "" ? null : t;
}

/** "1500.50" for 1500.5: the digits fees_record_payment() reads, paise kept. */
function digits(amount: number): string {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

/** A day typed as YYYY-MM-DD that is a real calendar day; null otherwise. */
export function dayFrom(raw: unknown): string | null {
  if (typeof raw !== "string" || !DAY.test(raw.trim())) return null;
  const day = raw.trim();
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day ? day : null;
}

/**
 * The payment as typed: the lines ticked, each with its amount; the day, the
 * way, its reference and who paid. today is India's date: a payment is never
 * dated after it.
 */
export function paymentFrom(form: FormData, today: string): { ok: true; payment: PaymentForm } | { ok: false; error: PaymentFormError } {
  const lines: PayLine[] = [];
  const seen = new Set<string>();
  for (const value of form.getAll("line")) {
    if (typeof value !== "string") return { ok: false, error: "lines" };
    const [month, headId, extra] = value.split("|");
    if (extra !== undefined || !MONTH.test(month ?? "") || !UUID.test(headId ?? "")) return { ok: false, error: "lines" };
    const key = lineKey(month, headId.toLowerCase());
    if (seen.has(key)) continue;
    seen.add(key);
    const amount = amountFrom(form.get(amountBox(month, headId)));
    if (amount === null || amount === undefined || amount <= 0) return { ok: false, error: "amount" };
    lines.push({ head_id: headId.toLowerCase(), month, amount: digits(amount) });
  }
  if (lines.length === 0 || lines.length > 60) return { ok: false, error: "lines" };

  const way = form.get("way");
  if (typeof way !== "string" || !(PAYMENT_WAYS as readonly string[]).includes(way)) return { ok: false, error: "way" };
  const reference = words(form.get("reference"));
  if (reference !== null && reference.length > 100) return { ok: false, error: "reference" };
  if (reference === null && wayNeedsReference(way as PaymentWay)) return { ok: false, error: "reference" };

  const receivedOn = dayFrom(form.get("received_on"));
  if (!receivedOn || receivedOn > today) return { ok: false, error: "day" };

  const payer = words(form.get("payer"));
  if (payer !== null && payer.length > 100) return { ok: false, error: "payer" };

  return { ok: true, payment: { receivedOn, way: way as PaymentWay, reference, payer, lines } };
}

export type CancelFormError = "standing" | "day" | "note";

/**
 * A payment marked returned by the bank or cancelled: which, on what day
 * (not after today, not before it was received; the database checks the
 * second) and, for a cancellation, why (up to 300 letters).
 */
export function cancelFrom(
  form: FormData,
  today: string,
): { ok: true; status: "returned" | "cancelled"; on: string; note: string | null } | { ok: false; error: CancelFormError } {
  const status = form.get("status");
  if (status !== "returned" && status !== "cancelled") return { ok: false, error: "standing" };
  const on = dayFrom(form.get("on"));
  if (!on || on > today) return { ok: false, error: "day" };
  const note = words(form.get("note"));
  if (note !== null && note.length > 300) return { ok: false, error: "note" };
  if (status === "cancelled" && note === null) return { ok: false, error: "note" };
  return { ok: true, status, on, note };
}

/** The total of the lines a form pays, added up in paise, so ₹0.10 three times is ₹0.30. */
export function linesTotal(lines: readonly { amount: string | number }[]): number {
  return lines.reduce((sum, l) => sum + Math.round(Number(l.amount) * 100), 0) / 100;
}
