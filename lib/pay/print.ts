/**
 * The printable A4 payslip that GET /api/pay/<id>/pdf prints with headless
 * Chromium (lib/documents/print/pdf.ts; docs/pay.md, group 2's salary flow,
 * pull request 2): the school's name, the person and the month, the
 * earnings and the deductions with their totals, the net pay, and the day
 * Rahat recorded it. Not on the school's letterhead: that is for later, if
 * the owner wants it (salary build order, "What this does not build").
 *
 * Every word on it comes from the database (a name, a sheet's label), so all
 * of it is escaped. The font is Arimo, Rahat's cut of an Arial look, inside
 * the page as data addresses with Devanagari beside it for a Hindi name, so
 * the printer asks nothing of the network.
 */

import { printStack } from "@/lib/documents/fonts";
import { printFontFaces } from "@/lib/documents/print/print-fonts";
import { dayWords, formatRupees, indianDay, monthWords, type PayLine, type PayslipView } from "./payslip";
import { PAY_WORDS as words } from "./words";

const FONT = "arimo" as const;

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/**
 * What the PDF prints. replacedOn is the day (in India, YYYY-MM-DD) a later
 * correction replaced this version, or null while it is the one in force.
 */
export type PrintedPayslip = { school: string; person: string; view: PayslipView; replacedOn: string | null };

/** The payslip's title, also its file's name: "Payslip, October 2026, Asha Verma". */
export function payslipTitle(d: Pick<PrintedPayslip, "person" | "view">): string {
  return [`Payslip, ${monthWords(d.view.month)}`, d.person.trim()].filter(Boolean).join(", ");
}

function table(heading: string, lines: PayLine[], totalLabel: string, total: number | null): string {
  if (lines.length === 0 && total === null) return "";
  const rows = lines.map((l) => `<tr><td>${escape(l.label)}</td><td class="amount">${escape(formatRupees(l.amount))}</td></tr>`).join("");
  const foot = total === null ? "" : `<tr class="total"><td>${escape(totalLabel)}</td><td class="amount">${escape(formatRupees(total))}</td></tr>`;
  return `<table><thead><tr><th colspan="2">${escape(heading)}</th></tr></thead><tbody>${rows}${foot}</tbody></table>`;
}

/** The whole page, given the @font-face rules it carries. */
export function payslipHtml(d: PrintedPayslip, faces: string): string {
  const v = d.view;
  const details = [
    [d.person ? "Employee" : null, d.person],
    [v.code ? words.employeeCode : null, v.code ?? ""],
    ["Month", monthWords(v.month)],
    ["Paid on", v.paidOn ? dayWords(v.paidOn) : words.notPaid],
  ]
    .filter(([label]) => label)
    .map(([label, value]) => `<tr><th>${escape(label!)}</th><td>${escape(value!)}</td></tr>`)
    .join("");
  const hasLines = v.earnings.length + v.deductions.length > 0;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(payslipTitle(d))}</title>
<style>
${faces}
@page { size: A4; margin: 20mm; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: ${printStack(FONT)}; font-size: 11pt; line-height: 1.4; color: #000; }
.school { font-size: 14pt; font-weight: 700; margin: 0; }
h1 { font-size: 20pt; font-weight: 700; margin: 4pt 0 14pt; }
table { border-collapse: collapse; width: 100%; margin: 0 0 12pt; }
th, td { border: 0.75pt solid #000; padding: 4pt 6pt; text-align: left; vertical-align: top; }
.details th { width: 32%; font-weight: 700; background: #F2F2F2; }
thead th { font-weight: 700; background: #F2F2F2; }
.amount { text-align: right; white-space: nowrap; width: 30%; }
.total td { font-weight: 700; }
tr { break-inside: avoid; }
.net { border: 1.5pt solid #000; padding: 8pt 10pt; margin: 4pt 0 12pt; font-size: 14pt; font-weight: 700; display: flex; justify-content: space-between; }
.note { margin: 0 0 10pt; }
.replaced { border: 1.5pt solid #000; padding: 6pt 8pt; margin: 0 0 12pt; font-weight: 700; }
.foot { margin-top: 18pt; font-size: 9pt; color: #444; }
</style>
</head>
<body>
<p class="school">${escape(d.school)}</p>
<h1>${escape(`Payslip for ${monthWords(v.month)}`)}</h1>
${d.replacedOn ? `<p class="replaced">${escape(words.replaced(dayWords(d.replacedOn)))}</p>` : ""}
<table class="details"><tbody>${details}</tbody></table>
${table(words.earnings, v.earnings, words.gross, v.gross)}
${table(words.deductions, v.deductions, words.totalDeductions, v.totalDeductions)}
${v.net === null ? "" : `<div class="net"><span>${escape(words.net)}</span><span>${escape(formatRupees(v.net))}</span></div>`}
${hasLines ? "" : `<p class="note">${escape(words.noLines)}</p>`}
${v.addsUp ? "" : `<p class="note"><strong>${escape(words.doesNotAddUpShort)}.</strong> ${escape(words.doesNotAddUp)}</p>`}
<p class="foot">${escape(words.recordedOn(dayWords(indianDay(v.createdAt))))}</p>
</body>
</html>`;
}

/** The page ready for printPdf(), with its fonts inside it. */
export async function printablePayslip(d: PrintedPayslip): Promise<string> {
  return payslipHtml(d, await printFontFaces(FONT));
}
