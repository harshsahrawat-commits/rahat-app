/**
 * A payslip as the screens show it (docs/pay.md; group 2's salary flow): paid
 * on (or not yet), the employee code when the sheet gave one, the net pay,
 * "Does not add up" where the database found the lines and the net
 * disagree, the earnings and the deductions as the accounts office's sheet
 * gave them with their totals, Download as PDF, and the day Rahat recorded
 * it. The employee's own month (app/[school]/pay/[month]/page.tsx) and the
 * accounts office's view of anyone's (app/[school]/salaries/[month]/[staffId])
 * draw the same one; each page reads the payslip its own way and says whose
 * it is above it.
 */

import { PROSE } from "@/lib/page-frame";
import { dayWords, formatRupees, indianDay, paidWords, type PayLine, type PayslipView } from "@/lib/pay/payslip";
import { PAY_WORDS as words } from "@/lib/pay/words";
import DownloadPayslip from "./[month]/DownloadPayslip";

const H2 = "text-[22px] font-semibold leading-[1.25] text-text";

function Lines({ heading, lines, totalLabel, total }: { heading: string; lines: PayLine[]; totalLabel: string; total: number | null }) {
  if (lines.length === 0 && total === null) return null;
  return (
    <section aria-label={heading} className="min-w-0 rounded-xl border border-border bg-surface p-5">
      <h2 className={H2}>{heading}</h2>
      <table className="mt-3 w-full border-collapse text-[18px] leading-[1.45]">
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} className="border-t border-border">
              <td className="py-2 pr-4 text-text">{l.label}</td>
              <td className="py-2 text-right text-text tabular-nums whitespace-nowrap">{formatRupees(l.amount)}</td>
            </tr>
          ))}
          {total !== null ? (
            <tr className="border-t-2 border-edge">
              <td className="py-2 pr-4 font-semibold text-text">{totalLabel}</td>
              <td className="py-2 text-right font-semibold text-text tabular-nums whitespace-nowrap">{formatRupees(total)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </section>
  );
}

export default function PayslipBody({ view: v }: { view: PayslipView }) {
  const hasLines = v.earnings.length + v.deductions.length > 0;
  return (
    <>
      <p className={`mt-2 text-[18px] leading-[1.5] ${v.paidOn ? "text-text" : "text-muted"}`}>{paidWords(v.paidOn, words.notPaid)}</p>
      {v.code ? (
        <p className="mt-1 text-[15px] leading-[1.5] text-muted">
          {words.employeeCode}: {v.code}
        </p>
      ) : null}
      {v.net !== null ? (
        <p className="mt-5">
          <span className="block text-[15px] font-medium leading-[1.5] text-muted">{words.net}</span>
          <span className="block font-heading text-[36px] font-semibold leading-tight text-text tabular-nums">{formatRupees(v.net)}</span>
        </p>
      ) : null}
      {!v.addsUp ? (
        <p className={`mt-5 rounded-xl border-2 border-error bg-sheet p-4 text-[16px] leading-[1.5] text-text ${PROSE}`}>
          <strong className="font-semibold text-error">{words.doesNotAddUpShort}.</strong> {words.doesNotAddUp}
        </p>
      ) : null}
      {hasLines || v.gross !== null || v.totalDeductions !== null ? (
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <Lines heading={words.earnings} lines={v.earnings} totalLabel={words.gross} total={v.gross} />
          <Lines heading={words.deductions} lines={v.deductions} totalLabel={words.totalDeductions} total={v.totalDeductions} />
        </div>
      ) : null}
      {!hasLines ? <p className={`mt-6 text-[16px] leading-[1.5] text-muted ${PROSE}`}>{words.noLines}</p> : null}
      <div className="mt-8">
        <DownloadPayslip payslipId={v.id} />
      </div>
      <p className="mt-4 text-[15px] leading-[1.5] text-muted">{words.recordedOn(dayWords(indianDay(v.createdAt)))}</p>
    </>
  );
}
