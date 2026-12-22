/**
 * The two pages a fee payment prints (docs/fees.md, parts 3 and 4): the fee
 * receipt, head by head and month by month, and the cancellation that
 * replaces it when the bank returns the payment or it was recorded in error.
 * Both are Rahat's own documents, as the transfer package's are, in Rahat's
 * document JSON for printIssue(), from what fees_receipt_data() returns.
 *
 * Pure: no Supabase, no React, so a test reads every word.
 */

import { dayInWords } from "@/lib/school/dates";
import { formatRupees, monthWords } from "@/lib/pay/payslip";

export type J = Record<string, unknown>;
export const text = (t: string, bold = false): J => (bold ? { type: "text", text: t, marks: [{ type: "bold" }] } : { type: "text", text: t });
export const para = (...parts: (string | J)[]): J => ({ type: "paragraph", content: parts.filter((x) => x !== "").map((x) => (typeof x === "string" ? text(x) : x)) });
export const heading = (level: 1 | 2, t: string): J => ({ type: "heading", attrs: { level }, content: [text(t)] });
const cell = (t: string, header = false): J => ({ type: header ? "tableHeader" : "tableCell", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [para(t)] });
export const tableOf = (head: string[], rows: string[][]): J => ({
  type: "table",
  content: [{ type: "tableRow", content: head.map((h) => cell(h, true)) }, ...rows.map((r) => ({ type: "tableRow", content: r.map((c) => cell(c)) }))],
});
export const doc = (...content: J[]): J => ({ type: "doc", content });
export const day = (iso: string | null) => (iso ? (dayInWords(iso) ?? iso) : "");
export const field = (label: string, value: string) => para(text(`${label}: `, true), value);
export const BLANK = "____________";

/** The ways a payment is made, as the database keeps them (fee_payments.way). */
export const PAYMENT_WAYS = ["cash", "cheque", "demand_draft", "upi", "bank_transfer", "card"] as const;
export type PaymentWay = (typeof PAYMENT_WAYS)[number];

/** Each way in words, as the receipt and the Record payment form read it. */
export const WAY_WORDS: Record<PaymentWay, string> = {
  cash: "Cash",
  cheque: "Cheque",
  demand_draft: "Demand draft",
  upi: "UPI",
  bank_transfer: "Bank transfer",
  card: "Card",
};

/** Whether a way needs its reference, as the database asks (all but cash and card). */
export function wayNeedsReference(way: PaymentWay): boolean {
  return way !== "cash" && way !== "card";
}

/** "Cheque no. 004512", "UPI, reference 4325 1234 9876", or "Cash". */
export function paidBy(way: string, reference: string | null): string {
  const words = WAY_WORDS[way as PaymentWay] ?? way;
  if (!reference) return words;
  if (way === "cheque" || way === "demand_draft") return `${words} no. ${reference}`;
  return `${words}, reference ${reference}`;
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  const t = TENS[Math.floor(n / 10)];
  return n % 10 ? `${t}-${ONES[n % 10]}` : t;
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
}

/** A whole number of rupees in words, the Indian way (lakh, crore), up to 99 crore. */
function rupeesInWords(n: number): string {
  if (n === 0) return "Zero";
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  return [
    crore ? `${belowHundred(crore)} Crore` : "",
    lakh ? `${belowHundred(lakh)} Lakh` : "",
    thousand ? `${belowHundred(thousand)} Thousand` : "",
    rest ? belowThousand(rest) : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** "Rupees Twenty-One Thousand Only", "Rupees Five Hundred and Fifty Paise Only", as Indian receipts write an amount. */
export function amountInWords(amount: number): string {
  const paise = Math.round(amount * 100);
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  return p ? `Rupees ${rupeesInWords(rupees)} and ${belowHundred(p)} Paise Only` : `Rupees ${rupeesInWords(rupees)} Only`;
}

/** What fees_receipt_data() returns for a receipt or its cancellation. */
export type ReceiptData = {
  kind: "fee_receipt" | "fee_cancellation";
  number: string;
  issued_on: string;
  school: string;
  name: string;
  admission_no: string | null;
  class_label: string | null;
  session: string;
  received_on: string;
  way: string;
  reference: string | null;
  payer: string | null;
  amount: number | string;
  recorded_by: string | null;
  lines: { month: string; head: string; amount: number | string }[];
  status: "received" | "returned" | "cancelled";
  status_on: string | null;
  status_note: string | null;
  receipt_number: string;
  receipt_issued_on: string;
};

/** The lines as the receipt's table: month, head and amount, then the total. */
function linesTable(d: ReceiptData): J {
  const rows = d.lines.map((l) => [monthWords(l.month), l.head, formatRupees(Number(l.amount))]);
  return tableOf(["Month", "Fee head", "Amount"], [...rows, ["Total", "", formatRupees(Number(d.amount))]]);
}

function whoFor(d: ReceiptData): J[] {
  return [
    field("Name", d.name),
    field("Admission number", d.admission_no ?? BLANK),
    field("Class and Section", d.class_label ?? BLANK),
    field("Session", d.session),
  ];
}

/** The fee receipt: who paid what for which months, by which way, and the total in figures and words. */
export function receiptPage(d: ReceiptData): J {
  return doc(
    heading(1, "Fee receipt"),
    field("Receipt number", d.number),
    field("Date", day(d.issued_on)),
    ...whoFor(d),
    heading(2, "Payment"),
    field("Received on", day(d.received_on)),
    field("Received from", d.payer ?? BLANK),
    field("Paid by", paidBy(d.way, d.reference)),
    linesTable(d),
    para(text("Amount received: ", true), `${formatRupees(Number(d.amount))} (${amountInWords(Number(d.amount))})`),
    field("Received by", d.recorded_by ?? BLANK),
    d.way === "cheque" || d.way === "demand_draft"
      ? para("This receipt stands once the bank clears the payment. If it is returned, the school cancels this receipt and these months are owed again.")
      : para("Keep this receipt. Its check code, along the bottom of the page, shows anyone that it is genuine."),
  );
}

/** The cancellation: which receipt it replaces, why, and that those months are owed again. */
export function cancellationPage(d: ReceiptData): J {
  const why =
    d.status === "returned"
      ? `The bank returned this payment on ${day(d.status_on)}.`
      : `The payment was cancelled on ${day(d.status_on)}${d.status_note ? `: ${d.status_note}` : "."}`;
  return doc(
    heading(1, "Fee receipt cancelled"),
    field("Cancellation number", d.number),
    field("Date", day(d.issued_on)),
    field("Receipt cancelled", `${d.receipt_number} of ${day(d.receipt_issued_on)}`),
    ...whoFor(d),
    heading(2, "Why"),
    para(why.endsWith(".") ? why : `${why}.`),
    heading(2, "The payment"),
    field("Received on", day(d.received_on)),
    field("Received from", d.payer ?? BLANK),
    field("Paid by", paidBy(d.way, d.reference)),
    linesTable(d),
    para("Receipt " + d.receipt_number + " no longer stands, and the months above are owed again."),
  );
}

/** The page for whichever kind the data is. */
export function feeIssuePage(d: ReceiptData): J {
  return d.kind === "fee_cancellation" ? cancellationPage(d) : receiptPage(d);
}

/** The title an issue is filed under, as fees_record_payment() and fees_cancel_payment() name it. */
export function feeIssueTitle(d: Pick<ReceiptData, "kind" | "name" | "receipt_number">): string {
  return d.kind === "fee_cancellation" ? `Cancelled: fee receipt ${d.receipt_number}` : `Fee receipt for ${d.name}`;
}
