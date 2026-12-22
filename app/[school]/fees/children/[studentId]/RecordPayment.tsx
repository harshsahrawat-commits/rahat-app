"use client";

/**
 * The Record payment form on a child's fees page (docs/fees.md, part 4):
 * every head and month still owed, grouped by month, each with a tick and an
 * amount that starts at what is still owed; ticking a month ticks its heads.
 * The total of what is ticked shows as Mr Arun ticks, so he can match it to
 * Sunita's ₹21,000 cheque before he presses Record. Then the day, the way,
 * its reference and who paid.
 *
 * The form sends to recordFeePayment() (app/actions/fees-payment.ts), which
 * reads it again (lib/fees/payment-form.ts) and leaves every rule to the
 * database, through a SaveForm, which ignores a second press while the save
 * runs, so one cheque is never recorded twice, and then opens the page as a
 * full page load (#252). On an earlier year's page (#1606) it carries that
 * year, so the payment is for that year's months.
 */

import { useMemo, useState } from "react";
import { SaveForm } from "@/components/app/SaveForm";
import Button from "@/components/ui/Button";
import { amountBox, lineKey, linesTotal } from "@/lib/fees/payment-form";
import { PAYMENT_WAYS, WAY_WORDS } from "@/lib/fees/receipt-page";
import { FEES_PAY_WORDS as words } from "@/lib/fees/words";
import { formatRupees } from "@/lib/pay/payslip";
import type { OwedMonth } from "@/lib/fees/owed";


const BOX =
  "min-h-[44px] rounded-md border border-edge bg-bg px-4 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const LABEL = "text-[15px] font-medium text-text";
const HINT = "text-[14px] text-muted";

/** An amount as the box shows it: 7000, or 1500.50 with its paise. */
const boxed = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export default function RecordPayment({
  action,
  studentId,
  months,
  today,
  year = null,
}: {
  action: (form: FormData) => Promise<string>;
  studentId: string;
  months: OwedMonth[];
  today: string;
  /** The earlier year the page shows, or null for this year. */
  year?: string | null;
}) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [amounts, setAmounts] = useState<Map<string, string>>(
    () => new Map(months.flatMap((m) => m.lines.map((l) => [lineKey(m.month, l.headId), boxed(l.owed)] as const))),
  );
  const total = useMemo(
    () =>
      linesTotal(
        [...ticked].map((key) => {
          const typed = (amounts.get(key) ?? "").replace(/^₹\s*/, "").replace(/,/g, "").trim();
          return { amount: /^\d+(\.\d{1,2})?$/.test(typed) ? typed : 0 };
        }),
      ),
    [ticked, amounts],
  );

  const toggle = (keys: string[], on: boolean) =>
    setTicked((was) => {
      const next = new Set(was);
      for (const k of keys) {
        if (on) next.add(k);
        else next.delete(k);
      }
      return next;
    });

  return (
    <SaveForm action={action} className="mt-4 flex flex-col gap-6">
      <input type="hidden" name="student" value={studentId} />
      {year ? <input type="hidden" name="year" value={year} /> : null}
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {months.map((m) => {
          const keys = m.lines.map((l) => lineKey(m.month, l.headId));
          const all = keys.every((k) => ticked.has(k));
          return (
            <fieldset key={m.month} className="rounded-lg border border-border bg-bg p-4">
              <legend className="px-1">
                <label className="flex min-h-[44px] items-center gap-3 text-[17px] font-semibold text-text">
                  <input type="checkbox" className="h-5 w-5" checked={all} onChange={(e) => toggle(keys, e.target.checked)} />
                  {m.label}
                </label>
              </legend>
              <ul className="flex flex-col gap-2">
                {m.lines.map((l) => {
                  const key = lineKey(m.month, l.headId);
                  return (
                    <li key={key} className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex min-h-[44px] items-center gap-3 text-[16px] text-text">
                        <input
                          type="checkbox"
                          name="line"
                          value={key}
                          className="h-5 w-5"
                          checked={ticked.has(key)}
                          onChange={(e) => toggle([key], e.target.checked)}
                        />
                        {l.head}
                        <span className="text-muted">
                          · {words.stillOwed} {formatRupees(l.owed)}
                        </span>
                      </label>
                      <input
                        name={amountBox(m.month, l.headId)}
                        inputMode="decimal"
                        aria-label={`${l.head}, ${m.label}`}
                        className={`${BOX} w-36 text-right tabular-nums`}
                        value={amounts.get(key) ?? ""}
                        onChange={(e) => setAmounts((was) => new Map(was).set(key, e.target.value))}
                      />
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
      </div>

      <p role="status" className="text-[20px] font-semibold tabular-nums text-text">
        {words.totalNow(formatRupees(total))}
      </p>

      <div className="flex flex-wrap items-start gap-4">
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.receivedOn}</span>
          <input type="date" name="received_on" required max={today} defaultValue={today} className={BOX} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={LABEL}>{words.way}</span>
          <select name="way" required defaultValue="" className={BOX}>
            <option value="" disabled>
              —
            </option>
            {PAYMENT_WAYS.map((w) => (
              <option key={w} value={w}>
                {WAY_WORDS[w]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex max-w-[340px] flex-col gap-1">
          <span className={LABEL}>{words.reference}</span>
          <input name="reference" maxLength={100} className={BOX} aria-describedby="pay-reference-hint" />
          <span id="pay-reference-hint" className={HINT}>
            {words.referenceHint}
          </span>
        </label>
        <label className="flex max-w-[340px] flex-col gap-1">
          <span className={LABEL}>{words.payer}</span>
          <input name="payer" maxLength={100} className={BOX} aria-describedby="pay-payer-hint" />
          <span id="pay-payer-hint" className={HINT}>
            {words.payerHint}
          </span>
        </label>
      </div>
      <div>
        <Button type="submit">{words.record}</Button>
      </div>
    </SaveForm>
  );
}
