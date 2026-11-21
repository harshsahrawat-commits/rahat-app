"use client";

/**
 * "Away at short notice" under "To decide" on the Leave page, for whoever
 * approves leave (docs/leave.md, "Same-day emergency leave"; the owner, 20
 * November 2026): each emergency of today of the people whose leave they
 * approve, with the person's name, the days, the reason, her words and what
 * it counts as now. A day reported more than once counts once between its
 * reports, so the card reads every report that still stands for a day it
 * counts, each with what it was for (#919; migration 20261121210000). She was away at
 * once and the day counts as paid leave; the approver decides once whether
 * it stays paid leave or becomes leave without pay, within 14 days of its
 * last day (decide_emergency_pay(), migration 20261121090000). Paid leave is
 * one press, since it keeps the day as it is; leave without pay asks once
 * more, since it cannot be changed afterwards. A later press by someone else
 * is refused in words.
 */

import { useState } from "react";
import { decideEmergencyPay } from "@/app/actions/leave";
import { dayInWords, datesInWords } from "@/lib/leave/view";
import { PrimaryButton, SecondaryButton, TextButton } from "../admin/ui/buttons";
import { FormMessage } from "../admin/ui/fields";
import { useCoverAction } from "../cover/voice";
import { LEAVE_COPY } from "./copy";
import { emergencyReasonWords, emergencyReportPartWords, type EmergencyToDecide as Emergency } from "./emergencies";

const M = LEAVE_COPY.emergency;

export default function EmergencyToDecide({ slug, items }: { slug: string; items: readonly Emergency[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-8">
      <h3 className="text-[20px] font-semibold leading-[1.3] text-text">{M.heading}</h3>
      <p className="mt-1 max-w-[48rem] text-[15px] leading-[1.55] text-muted">{M.intro}</p>
      <ul className="mt-3 grid gap-4 xl:grid-cols-2">
        {items.map((e) => (
          <Item key={e.absenceId} slug={slug} item={e} />
        ))}
      </ul>
    </div>
  );
}

function Item({ slug, item }: { slug: string; item: Emergency }) {
  const action = useCoverAction();
  const [unpaid, setUnpaid] = useState(false);
  const when = datesInWords(item.startsOn, item.endsOn, null);
  const oneDay = item.startsOn === item.endsOn;
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[18px] font-semibold leading-[1.35] text-text">{M.asks(item.name)}</p>
      <p className="mt-1 text-[16px] leading-[1.45] text-text">{when}</p>
      <ul className="mt-2 space-y-0.5 text-[15px] leading-[1.45] text-muted">
        {item.reports.length === 1 ? (
          <>
            <li className="text-text">{M.reason(emergencyReasonWords(item.reports[0]!.reason))}</li>
            <li className={item.reports[0]!.words ? "text-text" : undefined}>{item.reports[0]!.words ? M.words(item.reports[0]!.words) : M.noWords}</li>
          </>
        ) : (
          <>
            <li className="text-text">{M.severalReports(item.reports.length, oneDay)}</li>
            {item.reports.map((r, i) => (
              <li key={i} className="text-text">
                {M.reportOf(r.part ? emergencyReportPartWords(r.part, oneDay) : M.wholeDay, emergencyReasonWords(r.reason))} {r.words ? M.words(r.words) : M.noWords}
              </li>
            ))}
          </>
        )}
        <li>{M.countsNow(item.countsAs.join(" and "))}</li>
        <li>{M.decideBy(dayInWords(item.decideBy))}</li>
      </ul>

      {unpaid ? (
        <div className="mt-4 space-y-2">
          <p className="text-[15px] leading-[1.45] text-text">{M.unpaidSays}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() => action.run(() => decideEmergencyPay(slug, item.absenceId, false), { doneMessage: M.doneUnpaid(item.name), aloud: true })}
            >
              {M.confirmUnpaid}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setUnpaid(false)}>
              {M.keep}
            </TextButton>
            <FormMessage error={action.error} done={action.done} />
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <PrimaryButton
            type="button"
            busy={action.pending}
            aria-label={M.paidAria(item.name, when)}
            onClick={() => action.run(() => decideEmergencyPay(slug, item.absenceId, true), { doneMessage: M.donePaid(item.name), aloud: true })}
          >
            {M.paid}
          </PrimaryButton>
          <SecondaryButton type="button" aria-label={M.unpaidAria(item.name, when)} onClick={() => setUnpaid(true)}>
            {M.unpaid}
          </SecondaryButton>
          <FormMessage error={action.error} done={action.done} />
        </div>
      )}
    </li>
  );
}
