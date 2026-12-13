"use client";

/**
 * School set-up › Leave, "Away at short notice" (docs/leave.md, "Same-day
 * emergency leave"; audit F-058, the owner's decision of 8 December 2026):
 * for the person chosen under "One person's days", every short-notice
 * absence whose paid-or-unpaid answer was given, at any time, with who
 * decided it, any correction, and what it counts as now. "Correct" asks once more, naming what follows, and then makes it the
 * other answer through correct_emergency_pay() (migration 20261209150000),
 * which only the admin may run: the leave days and the month's unpaid days
 * follow, she is told, and whoever looks after salaries is told when that
 * month was already ticked paid.
 */

import { useState } from "react";
import { correctEmergencyPay } from "@/app/actions/leave";
import { dayInWords, datesInWords } from "@/lib/leave/view";
import type { Terms } from "@/lib/terms";
import { PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { FormMessage } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { leaveSetupCopy } from "./copy";
import type { DecidedEmergency } from "./read";

/** India's day of a moment: "2026-12-15". */
const indianDay = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);

export default function ShortNoticeCorrections({
  school,
  terms,
  person,
  items,
}: {
  school: string;
  terms: Terms;
  person: { id: string; name: string } | null;
  items: readonly DecidedEmergency[];
}) {
  const c = leaveSetupCopy(terms).corrections;
  return (
    <section aria-labelledby="leave-short-notice" className="mt-16 min-w-0">
      <h2 id="leave-short-notice" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {c.heading}
      </h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{c.intro}</p>
      {person === null ? (
        <p className="mt-6 text-[15px] leading-[1.55] text-muted">{c.choose}</p>
      ) : items.length === 0 ? (
        <p className="mt-6 text-[15px] leading-[1.55] text-muted">{c.none(person.name)}</p>
      ) : (
        <ul aria-label={c.listLabel(person.name)} className="mt-6 grid gap-4 xl:grid-cols-2">
          {items.map((e) => (
            <Item key={e.absenceId} school={school} terms={terms} name={person.name} item={e} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Item({ school, terms, name, item }: { school: string; terms: Terms; name: string; item: DecidedEmergency }) {
  const c = leaveSetupCopy(terms).corrections;
  const action = useSetupAction();
  const [asking, setAsking] = useState(false);
  const when = datesInWords(item.startsOn, item.endsOn, null);
  return (
    <li className="rounded-md border border-border bg-surface px-5 py-4">
      <p className="text-[18px] font-semibold leading-[1.35] text-text">{when}</p>
      <p className="mt-1 text-[16px] leading-[1.45] text-text">{c.answer(item.paid)}</p>
      <ul className="mt-2 space-y-0.5 text-[15px] leading-[1.45] text-muted">
        <li>{c.decidedBy(item.deciderName)}</li>
        {item.correctedAt ? <li>{c.correctedBy(item.correctorName, dayInWords(indianDay(item.correctedAt)))}</li> : null}
        {item.countsAs.length > 0 ? <li>{c.countsNow(item.countsAs.join(" and "))}</li> : null}
      </ul>
      {asking ? (
        <div className="mt-4 space-y-2">
          <p className="text-[15px] leading-[1.45] text-text">{item.paid ? c.unpaidSays(name) : c.paidSays(name)}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => correctEmergencyPay(school, item.absenceId, !item.paid), {
                  doneMessage: c.done(name),
                  onDone: () => setAsking(false),
                })
              }
            >
              {item.paid ? c.makeUnpaid : c.makePaid}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {c.cancel}
            </TextButton>
            <FormMessage error={action.error} done={action.done} />
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <SecondaryButton type="button" aria-label={c.correctAria(name, when)} onClick={() => setAsking(true)}>
            {c.correct}
          </SecondaryButton>
          <FormMessage error={action.error} done={action.done} />
        </div>
      )}
    </li>
  );
}
