import { ConfirmDeleteSave } from "@/components/app/ConfirmDeleteSave";
import { SaveForm } from "@/components/app/SaveForm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { formatRupees, monthSlug, monthWords } from "@/lib/pay/payslip";
import {
  feesForPage,
  mayPrintAgain,
  mayShowFamily,
  readChildFees,
  readChildPayments,
  readChildTaxYears,
  readCurrentSession,
  readFeeLeavers,
  readFeePlan,
  readLeaverOwed,
  type FeeIssue,
  type FeePayment,
} from "@/lib/fees/reads";
import { paidBy } from "@/lib/fees/receipt-page";
import { FEES_EARLIER_WORDS as earlierWords, FEES_PAY_WORDS as pay, FEES_TAX_WORDS as tax, FEES_WORDS as words, feesChildError, feesPayError, feesTaxError } from "@/lib/fees/words";
import { taxYearView, taxYearWords } from "@/lib/fees/tax";
import { todayInIndia } from "@/lib/attendance/register";
import { dayInWords } from "@/lib/school/dates";
import { onlyThisPlan } from "@/lib/fees/this-plan";
import { isUuid } from "@/lib/school/sessions";
import { addChildChoice, addChildConcession, removeChildChoice, removeChildConcession } from "@/app/actions/fees-child";
import { cancelFeePayment, printFeeReceiptAgain, recordFeePayment, showFeeIssueToFamily } from "@/app/actions/fees-payment";
import { makeChildTaxCertificate } from "@/app/actions/fees-tax";
import { readSchoolSettings } from "@/lib/settings/read";
import Outcome from "./Outcome";
import RecordPayment from "./RecordPayment";
import LeavingLine from "./LeavingLine";
import { byMonth, owedMonths } from "@/lib/fees/owed";
import { owedOf, pickYear, readChildEarlierYears, type ShownYear } from "@/lib/fees/earlier-years";

// One child's fees (docs/fees.md, parts 2 and 4; the office and Accounts
// plan's B2): what Kabir owes month by month and head by head and what stands
// paid of it, as the database works it out (fee_child_months()), the two
// things Mr Arun sets for him (his choices of heads charged by choice, such
// as transport's Band 2 from April, and his concessions, such as Meera's
// staff-child concession from June), recording a payment with its receipt,
// and the session's payments, each with its receipt and any cancellation.
// Last, the yearly fee certificate for income tax (part 9), for a parent at
// the window or for a child who left longer ago than the school's days for a
// family (90 unless it chose another number, #1187), whose family can no
// longer open it (its line names that number): a row for each year
// something was paid in, whatever the session is now. Each form is a
// SaveForm, which opens the page again as a full page load (#252) with
// ?saved or ?error, a payment's with ?recorded, ?cancelled, ?printed,
// ?shown_now or ?pay_error, a certificate's with ?tax_made or ?tax_error.
//
// A leaving child's page says their last day and what is still owed up to it
// (fee_leavers() and readLeaverOwed(), audit d55), the same sum the child's
// record shows the office; never why the child leaves or who told it.
//
// After the school makes a new year current, an earlier year's unpaid fees
// stay in reach (#1606, docs/fees.md, part 10): this year's page names each
// earlier year Kabir held a place in with fees (fees_child_earlier_sessions())
// under Earlier years, and ?year=<session> opens that year's page, marked with
// its year, to record a payment for its months. Choices and concessions stay
// on this year's page.
//
// For whoever keeps fees and the admin only (feesForPage()); a child of
// another school is not found. The family, the Class teacher and the
// principal read a child's fees elsewhere (parts 6 and 8).
export const metadata: Metadata = { title: `${words.title} — Rahat` };

const BOX =
  "min-h-[44px] rounded-md border border-edge bg-bg px-4 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const BUTTON =
  "inline-flex min-h-[44px] items-center justify-center rounded-md border border-edge bg-bg px-5 py-3 text-[15px] font-medium text-text hover:border-muted";
const LABEL = "text-[15px] font-medium text-text";
const REMOVE = "min-h-[44px] text-[15px] text-muted underline underline-offset-4 hover:text-error";

const day = (iso: string | null) => (iso ? (dayInWords(iso) ?? iso) : "");

/** The year an earlier year's form is for, so the save is for that year and opens it again (#1606). */
function YearField({ year }: { year: ShownYear }) {
  return year.earlier ? <input type="hidden" name="year" value={year.id} /> : null;
}

/** A receipt or cancellation: its number, to download once printed, or not printed yet. */
function Issue({ issue, schoolId }: { issue: FeeIssue | null; schoolId: string }) {
  if (!issue) return null;
  if (!issue.printed) {
    return (
      <span className="text-muted">
        {issue.number} · {pay.notPrinted}
      </span>
    );
  }
  return (
    <a href={`/api/issued/${issue.id}/pdf?school=${schoolId}`} className="text-text underline underline-offset-4">
      {issue.number}
    </a>
  );
}

function Standing({ p, schoolId }: { p: FeePayment; schoolId: string }) {
  if (p.status === "received") return <span className="text-text">{pay.standsWords.received}</span>;
  const said = p.status === "returned" ? pay.returnedOn(day(p.statusOn)) : pay.cancelledOn(day(p.statusOn), p.statusNote);
  return (
    <span className="text-text">
      {said}
      {p.cancellation ? (
        <>
          {" · "}
          <Issue issue={p.cancellation} schoolId={schoolId} />
        </>
      ) : null}
    </span>
  );
}

function Months({ student }: { student: string }) {
  return (
    <>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>{words.from}</span>
        <input type="month" name="from" required min="2000-01" placeholder="2026-04" className={BOX} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={LABEL}>{words.until}</span>
        <input type="month" name="to" min="2000-01" placeholder="2027-03" className={BOX} aria-describedby={`until-hint-${student}`} />
        <span id={`until-hint-${student}`} className="text-[14px] text-muted">
          {words.untilHint}
        </span>
      </label>
    </>
  );
}

export default async function ChildFeesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; studentId: string }>;
  searchParams: Promise<{ year?: string; saved?: string; error?: string; pay_error?: string; recorded?: string; cancelled?: string; printed?: string; shown?: string; shown_now?: string; tax_made?: string; tax_error?: string }>;
}) {
  const { school, studentId } = await params;
  if (!isUuid(studentId)) notFound();
  const actor = await feesForPage(school);
  if (!actor) notFound();
  const current = await readCurrentSession(actor);
  if (!current) notFound();
  const asked = await searchParams;
  const earlier = await readChildEarlierYears(actor, studentId);
  const year = pickYear(current, earlier, asked.year);
  if (!year) notFound();
  const [found, plan] = await Promise.all([readChildFees(actor, year.id, studentId), readFeePlan(actor, year.id)]);
  if (!found) notFound();
  const child = onlyThisPlan(found, plan);
  const [payments, years, settings, leavers] = await Promise.all([
    readChildPayments(actor, year.id, studentId),
    readChildTaxYears(actor, studentId),
    readSchoolSettings(actor.supabase, actor.schoolId),
    readFeeLeavers(actor),
  ]);
  const lastDay = leavers.get(studentId) ?? null;
  const leaverOwed = lastDay ? await readLeaverOwed(actor, studentId, lastDay) : null;
  // On this year's page, what each earlier year still owes (#1606); the database works out each line.
  const earlierOwed = year.earlier
    ? []
    : await Promise.all(earlier.map(async (y) => ({ ...y, owed: owedOf((await readChildFees(actor, y.id, studentId))?.lines ?? []) })));
  const error = feesChildError(asked.error);
  const payError = feesPayError(asked.pay_error) ?? feesTaxError(asked.tax_error);
  const notShown = asked.shown === "no";
  const payDone = asked.recorded
    ? notShown
      ? pay.recordedNotShown(asked.recorded)
      : pay.recorded(asked.recorded)
    : asked.cancelled
      ? notShown
        ? pay.cancelledNotShown(asked.cancelled)
        : pay.cancelled(asked.cancelled)
      : asked.printed
        ? notShown
          ? pay.printedNotShown(asked.printed)
          : pay.printed(asked.printed)
        : asked.shown_now
          ? pay.shownNow(asked.shown_now)
          : asked.tax_made
            ? notShown
              ? tax.madeNotShown(asked.tax_made)
              : tax.made(asked.tax_made)
            : null;
  const today = todayInIndia();
  const now = new Date();
  const owed = owedMonths(child.lines);
  const choiceHeads = (plan?.heads ?? []).filter((h) => h.chargedBy === "choice");
  const headName = new Map((plan?.heads ?? []).map((h) => [h.id, h.name]));
  const concessionName = new Map((plan?.concessions ?? []).map((c) => [c.id, `${c.name} (${c.percent}%)`]));
  const when = (from: string, to: string | null) => words.fromUntil(monthWords(from), to ? monthWords(to) : null);

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/fees`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.backToSection}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.childTitle(child.name)}</h1>
      {child.admissionNo ? <p className="mt-1 text-[16px] text-muted">{words.admissionNo(child.admissionNo)}</p> : null}
      <LeavingLine lastDay={lastDay} owed={leaverOwed} />
      {year.earlier ? (
        <div role="note" className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary bg-surface px-5 py-4">
          <div>
            <p className="text-[18px] font-semibold text-text">{earlierWords.banner(year.name)}</p>
            <p className={`mt-1 text-[14px] text-muted ${PROSE}`}>{earlierWords.bannerHint(year.name)}</p>
          </div>
          <a href={`/${school}/fees/children/${studentId}`} className={BUTTON}>
            {earlierWords.thisYear}
          </a>
        </div>
      ) : earlierOwed.length > 0 ? (
        <section aria-labelledby="earlier-years" className="mt-6 rounded-xl border border-border bg-surface p-5">
          <h2 id="earlier-years" className="text-[22px] font-semibold text-text">
            {earlierWords.title}
          </h2>
          <p className={`mt-1 text-[14px] text-muted ${PROSE}`}>{earlierWords.hint}</p>
          <ul className="mt-3 divide-y divide-border">
            {earlierOwed.map((y) => (
              <li key={y.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="text-[16px] text-text">
                  <span className="font-semibold">{y.name}</span>
                  <span className={y.owed > 0 ? "ml-3 text-text" : "ml-3 text-muted"}>{y.owed > 0 ? earlierWords.owed(formatRupees(y.owed)) : earlierWords.paid}</span>
                </span>
                <a href={`/${school}/fees/children/${studentId}?year=${y.id}`} aria-label={earlierWords.openYear(y.name)} className={BUTTON}>
                  {earlierWords.open}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-[16px] text-error">
          {error}
        </p>
      ) : payError ? (
        <Outcome text={payError} problem />
      ) : payDone ? (
        <Outcome text={payDone} problem={false} />
      ) : asked.saved ? (
        <p role="status" className="mt-4 text-[16px] text-text">
          {words.saved}
        </p>
      ) : null}

      <section id="pay" className="mt-8 rounded-xl border border-border bg-surface p-5">
        <h2 className="text-[22px] font-semibold text-text">{pay.recordTitle}</h2>
        {owed.length === 0 ? (
          <p className="mt-2 text-[16px] text-muted">{pay.nothingOwed}</p>
        ) : (
          <>
            <p className={`mt-1 text-[14px] text-muted ${PROSE}`}>{pay.recordHint}</p>
            {/* Keyed by what is still owed, so after a payment the ticks and amounts start afresh. */}
            <RecordPayment
              key={owed.map((m) => m.lines.map((l) => `${m.month}|${l.headId}|${l.owed}`).join(",")).join(";")}
              action={recordFeePayment.bind(null, school)}
              studentId={studentId}
              months={owed}
              today={today}
              year={year.earlier ? year.id : null}
            />
          </>
        )}
      </section>

      {!year.earlier ? (
      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-5">
          <h2 className="text-[22px] font-semibold text-text">{words.choicesTitle}</h2>
          <p className="mt-1 text-[14px] text-muted">{words.choicesHint}</p>
          {choiceHeads.length === 0 ? (
            <p className="mt-3 text-[16px] text-muted">{words.noChoiceHeads}</p>
          ) : (
            <>
              {child.choices.length === 0 ? (
                <p className="mt-3 text-[16px] text-muted">{words.noChoicesYet}</p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {child.choices.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="text-[16px] text-text">
                        {headName.get(c.headId)}: {c.choice} · <span className="text-muted">{when(c.from, c.to)}</span>
                      </span>
                      <ConfirmDeleteSave
                        label={words.remove}
                        className={REMOVE}
                        what={words.childChoiceWhat(child.name, headName.get(c.headId) ?? "")}
                        note={`${c.choice} · ${when(c.from, c.to)}`}
                        action={removeChildChoice.bind(null, school)}
                        fields={{ student: studentId, row: c.id }}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {choiceHeads.map((h) => {
                const choices = (plan?.rates ?? []).filter((r) => r.headId === h.id && r.choice !== null);
                if (choices.length === 0) return null;
                return (
                  <SaveForm key={h.id} action={addChildChoice.bind(null, school)} className="mt-4 flex flex-wrap items-end gap-3">
                    <input type="hidden" name="student" value={studentId} />
                    <input type="hidden" name="head" value={h.id} />
                    <label className="flex flex-col gap-1">
                      <span className={LABEL}>{h.name}</span>
                      <select name="choice" required className={BOX} defaultValue="">
                        <option value="" disabled>
                          {words.choose}
                        </option>
                        {choices.map((r) => (
                          <option key={r.id} value={r.choice!}>
                            {r.choice} · {formatRupees(r.amount)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Months student={`${studentId}-${h.id}`} />
                    <button type="submit" className={BUTTON}>
                      {words.add}
                    </button>
                  </SaveForm>
                );
              })}
            </>
          )}
        </section>

        <section className="rounded-xl border border-border bg-surface p-5">
          <h2 className="text-[22px] font-semibold text-text">{words.concessionsTitle}</h2>
          {(plan?.concessions ?? []).length === 0 ? (
            <p className="mt-3 text-[16px] text-muted">{words.noConcessionsInPlan}</p>
          ) : (
            <>
              {child.concessions.length === 0 ? (
                <p className="mt-3 text-[16px] text-muted">{words.noConcessionsYet}</p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {child.concessions.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                      <span className="text-[16px] text-text">
                        {concessionName.get(c.concessionId)} · <span className="text-muted">{when(c.from, c.to)}</span>
                      </span>
                      <ConfirmDeleteSave
                        label={words.remove}
                        className={REMOVE}
                        what={words.childConcessionWhat(child.name, concessionName.get(c.concessionId) ?? "")}
                        note={when(c.from, c.to)}
                        action={removeChildConcession.bind(null, school)}
                        fields={{ student: studentId, row: c.id }}
                      />
                    </li>
                  ))}
                </ul>
              )}
              <SaveForm action={addChildConcession.bind(null, school)} className="mt-4 flex flex-wrap items-end gap-3">
                <input type="hidden" name="student" value={studentId} />
                <label className="flex flex-col gap-1">
                  <span className={LABEL}>{words.concessionsTitle}</span>
                  <select name="concession" required className={BOX} defaultValue="">
                    <option value="" disabled>
                      {words.choose}
                    </option>
                    {(plan?.concessions ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.percent}%)
                      </option>
                    ))}
                  </select>
                </label>
                <Months student={`${studentId}-concession`} />
                <button type="submit" className={BUTTON}>
                  {words.add}
                </button>
              </SaveForm>
            </>
          )}
        </section>
      </div>
      ) : null}

      <section className="mt-10">
        <h2 className="font-heading text-[26px] font-semibold text-text">{words.linesTitle}</h2>
        {child.lines.length === 0 ? (
          <p className={`mt-2 text-[16px] text-muted ${PROSE}`}>{words.noLines}</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] border-collapse text-left text-[16px]">
              <thead className="bg-surface text-[15px] text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {words.head}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    {words.amount}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    {words.concessionOff}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    {words.due}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    {words.paid}
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    {words.dueBy}
                  </th>
                </tr>
              </thead>
              {byMonth(child.lines).map((m) => (
                <tbody key={m.month} id={monthSlug(m.month)} className="border-t border-border">
                  <tr className="bg-bg">
                    <th scope="rowgroup" colSpan={3} className="px-4 py-2 text-[17px] font-semibold text-text">
                      {monthWords(m.month)}
                    </th>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums text-text">{formatRupees(m.total)}</td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums text-text">{m.paid > 0 ? formatRupees(m.paid) : ""}</td>
                    <td />
                  </tr>
                  {m.lines.map((l) => (
                    <tr key={`${l.month}-${l.headId}`} className="border-t border-border/60">
                      <th scope="row" className="px-4 py-2 pl-8 font-normal text-text">
                        {l.head}
                        {l.choice ? <span className="text-muted"> · {l.choice}</span> : null}
                      </th>
                      <td className="px-4 py-2 text-right tabular-nums text-text">{formatRupees(l.amount)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted">{l.concession > 0 ? `− ${formatRupees(l.concession)}` : ""}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-text">{formatRupees(l.due)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-text">{l.paid > 0 ? formatRupees(l.paid) : ""}</td>
                      <td className="px-4 py-2 text-muted">{l.dueOn}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </section>

      <section id="payments" className="mt-10">
        <h2 className="font-heading text-[26px] font-semibold text-text">{pay.paymentsTitle}</h2>
        {payments.length === 0 ? (
          <p className={`mt-2 text-[16px] text-muted ${PROSE}`}>{pay.noPayments}</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-4">
            {payments.map((p) => {
              const again = p.status === "received" ? (mayPrintAgain(p.receipt, now) ? p.receipt : null) : mayPrintAgain(p.cancellation, now) ? p.cancellation : null;
              return (
                <li key={p.id} className="rounded-xl border border-border bg-surface p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
                    <p className="text-[20px] font-semibold tabular-nums text-text">{formatRupees(p.amount)}</p>
                    <p className="text-[16px] text-text">
                      {day(p.receivedOn)} · {paidBy(p.way, p.reference)}
                      {p.payer ? <span className="text-muted"> · {p.payer}</span> : null}
                    </p>
                  </div>
                  <dl className="mt-3 grid gap-x-6 gap-y-1 text-[16px] sm:grid-cols-[auto_1fr]">
                    <dt className="text-muted">{pay.receipt}</dt>
                    <dd>
                      <Issue issue={p.receipt} schoolId={actor.schoolId} />
                    </dd>
                    <dt className="text-muted">{pay.standing}</dt>
                    <dd>
                      <Standing p={p} schoolId={actor.schoolId} />
                    </dd>
                  </dl>
                  {again ? (
                    <SaveForm action={printFeeReceiptAgain.bind(null, school)} className="mt-3 flex flex-wrap items-center gap-3">
                      <input type="hidden" name="student" value={studentId} />
                      <input type="hidden" name="payment" value={p.id} />
                      <YearField year={year} />
                      <button type="submit" className={BUTTON}>
                        {pay.printAgain}
                      </button>
                      <span className="text-[14px] text-muted">{pay.printAgainHint}</span>
                    </SaveForm>
                  ) : null}
                  {[p.receipt, p.cancellation].filter(mayShowFamily).map((issue) => (
                    <SaveForm key={issue.id} action={showFeeIssueToFamily.bind(null, school)} className="mt-3 flex flex-wrap items-center gap-3">
                      <input type="hidden" name="student" value={studentId} />
                      <input type="hidden" name="issue" value={issue.id} />
                      <YearField year={year} />
                      <button type="submit" className={BUTTON}>
                        {pay.showFamily}
                      </button>
                      <span className="text-[14px] text-muted">{pay.showFamilyHint(issue.number)}</span>
                    </SaveForm>
                  ))}
                  {p.status === "received" ? (
                    <div className="mt-3 flex flex-wrap gap-6">
                      {p.way !== "cash" ? (
                        <details>
                          <summary className="min-h-[44px] cursor-pointer py-2 text-[15px] text-muted underline underline-offset-4 hover:text-text">
                            {pay.returned}
                          </summary>
                          <SaveForm action={cancelFeePayment.bind(null, school)} className="mt-2 flex flex-wrap items-end gap-3">
                            <input type="hidden" name="student" value={studentId} />
                            <input type="hidden" name="payment" value={p.id} />
                            <input type="hidden" name="status" value="returned" />
                            <YearField year={year} />
                            <p className="w-full text-[14px] text-muted">{pay.returnedHint}</p>
                            <label className="flex flex-col gap-1">
                              <span className={LABEL}>{pay.on}</span>
                              <input type="date" name="on" required min={p.receivedOn} max={today} defaultValue={today} className={BOX} />
                            </label>
                            <button type="submit" className={BUTTON}>
                              {pay.confirm}
                            </button>
                          </SaveForm>
                        </details>
                      ) : null}
                      <details>
                        <summary className="min-h-[44px] cursor-pointer py-2 text-[15px] text-muted underline underline-offset-4 hover:text-text">
                          {pay.cancel}
                        </summary>
                        <SaveForm action={cancelFeePayment.bind(null, school)} className="mt-2 flex flex-wrap items-end gap-3">
                          <input type="hidden" name="student" value={studentId} />
                          <input type="hidden" name="payment" value={p.id} />
                          <input type="hidden" name="status" value="cancelled" />
                          <YearField year={year} />
                          <p className="w-full text-[14px] text-muted">{pay.cancelHint}</p>
                          <label className="flex flex-col gap-1">
                            <span className={LABEL}>{pay.on}</span>
                            <input type="date" name="on" required min={p.receivedOn} max={today} defaultValue={today} className={BOX} />
                          </label>
                          <label className="flex min-w-[280px] flex-col gap-1">
                            <span className={LABEL}>{pay.why}</span>
                            <input name="note" required maxLength={300} className={BOX} />
                          </label>
                          <button type="submit" className={BUTTON}>
                            {pay.confirm}
                          </button>
                        </SaveForm>
                      </details>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="tax" className="mt-10">
        <h2 className="font-heading text-[26px] font-semibold text-text">{tax.title}</h2>
        <p className={`mt-1 text-[16px] text-muted ${PROSE}`}>{tax.intro(settings.familyLeaverAccessDays)}</p>
        {years.length === 0 ? (
          <p className="mt-4 text-[16px] text-text">{tax.nothingPaid}</p>
        ) : (
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border bg-surface">
            {years.map((y) => {
              const view = taxYearView(y, tax, today);
              const name = taxYearWords(y.year);
              return (
                <li key={y.year} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-4">
                  <div className={`min-w-0 flex-1 basis-[24rem] ${PROSE}`}>
                    <p className="text-[18px] font-semibold text-text">{name}</p>
                    {view.lines.map((line) => (
                      <p key={line} className="mt-1 text-[16px] text-muted">
                        {line}
                      </p>
                    ))}
                    {y.state === "heads" ? (
                      <a href={`/${school}/fees/plan#tax`} className="mt-1 inline-flex min-h-[44px] items-center text-[16px] text-text underline underline-offset-4">
                        {tax.plan}
                      </a>
                    ) : null}
                  </div>
                  {view.action === "get" ? (
                    <SaveForm action={makeChildTaxCertificate.bind(null, school)}>
                      <input type="hidden" name="student" value={studentId} />
                      <input type="hidden" name="year" value={y.year} />
                      <button type="submit" aria-label={`${tax.make}, ${name}`} className={BUTTON}>
                        {tax.make}
                      </button>
                    </SaveForm>
                  ) : view.action === "download" && y.certificate ? (
                    <a
                      href={`/api/issued/${y.certificate.id}/pdf?school=${actor.schoolId}`}
                      aria-label={`${tax.download} ${y.certificate.number}`}
                      className="inline-flex min-h-[44px] items-center text-[16px] text-text underline underline-offset-4"
                    >
                      {tax.download}
                    </a>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
