/**
 * The page of the yearly fee certificate for income tax (docs/fees.md, part
 * 9): in April Sunita downloads what NextGen received in tuition fees for
 * Kabir from April to March, with each receipt it counted and who paid it, so
 * whichever parent paid can claim it. Rahat's own document, as the fee
 * receipt is (lib/fees/receipt-page.ts), from what
 * fees_tax_certificate_data() returns.
 *
 * It says what was paid, never how much a parent may claim: that depends on
 * their own return. The law it names is the one of its own year
 * (lib/fees/tax.ts).
 *
 * Pure: no Supabase, no React, so a test reads every word.
 */

import { formatRupees } from "@/lib/pay/payslip";
import { amountInWords, BLANK, day, doc, field, heading, para, tableOf, text, type J } from "./receipt-page";
import { countsSoFar, taxSection, taxSpan, taxYearEnd, taxYearName } from "./tax";

/** What fees_tax_certificate_data() returns. */
export type TaxCertificateData = {
  number: string;
  issued_on: string;
  school: string;
  name: string;
  admission_no: string | null;
  class_label: string | null;
  session: string | null;
  tax_year: number;
  paid_to: string;
  total: number | string;
  left_out: string[];
  replaces: string | null;
  receipts: { number: string; received_on: string; payer: string | null; amount: number | string }[];
  heads: { head: string; amount: number | string }[];
};

/** The title it is filed under, as fees_make_tax_certificate() names it. */
export function taxCertificateTitle(d: Pick<TaxCertificateData, "tax_year" | "name">): string {
  return `Fee certificate for income tax ${taxSpan(d.tax_year)} for ${d.name}`;
}

export function taxCertificatePage(d: TaxCertificateData): J {
  const total = formatRupees(Number(d.total));
  const from = day(`${d.tax_year}-04-01`);
  const soFar = countsSoFar(d.tax_year, d.paid_to);
  return doc(
    heading(1, "Fee certificate for income tax"),
    field("Certificate number", d.number),
    field("Date", day(d.issued_on)),
    field("Name", d.name),
    field("Admission number", d.admission_no ?? BLANK),
    field("Class and Section", d.class_label ?? BLANK),
    field("Session", d.session ?? BLANK),
    heading(2, "Tuition fees paid"),
    field(taxYearName(d.tax_year), `${taxSpan(d.tax_year)} (${from} to ${day(taxYearEnd(d.tax_year))})`),
    para(`${d.school} certifies that it received these tuition fees for ${d.name} from ${from} to ${day(d.paid_to)}.`),
    ...(soFar ? [para(`The year was still running when this certificate was made. Payments received after ${day(d.paid_to)} are not in it.`)] : []),
    tableOf(["Fee head", "Amount"], [...d.heads.map((h) => [h.head, formatRupees(Number(h.amount))]), ["Total", total]]),
    para(text("Total: ", true), `${total} (${amountInWords(Number(d.total))})`),
    heading(2, "Receipts counted"),
    tableOf(
      ["Receipt number", "Received on", "Received from", "Amount counted"],
      d.receipts.map((r) => [r.number, day(r.received_on), r.payer ?? BLANK, formatRupees(Number(r.amount))]),
    ),
    ...(d.left_out.length > 0 ? [field("Also paid, but not counted here", d.left_out.join(", "))] : []),
    heading(2, "For the income-tax return"),
    para(
      `Tuition fees paid to a school in India for a child's full-time education may be claimed under ${taxSection(d.tax_year)}. Development fees, donations and payments like them can't. How much a parent may claim depends on their own return.`,
    ),
    ...(d.replaces ? [para(`This certificate replaces ${d.replaces}. Use this one.`)] : []),
    para("Its check code, along the bottom of the page, shows anyone that it is genuine and still stands."),
  );
}
