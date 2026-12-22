"use client";

/**
 * A move to another Section planned for a later day, on the child's record,
 * for whoever could plan it (the Section allotment teacher for the Class, or
 * the admin; lib/school/section-move.ts): what is planned, any reason Rahat
 * could not make it yet, and "Call off", which asks first and then calls the
 * plan off (app/actions/section-move.ts, callOffMove). Calling off ends a
 * plan, so it asks before it acts, as every delete in Rahat does (Harsh, 22
 * December 2026). Everyone else reads the plan beside the child's Section.
 */

import { useState } from "react";
import { callOffMove } from "@/app/actions/section-move";
import Button from "@/components/ui/Button";
import { COULDNT_REACH } from "@/lib/documents/words";
import { dayWithWeekday } from "@/lib/school/dates";
import type { PlannedMove as Plan } from "@/lib/school/section-move";
import type { Terms } from "@/lib/terms";
import { TextButton } from "../../admin/ui/buttons";
import { moveCopy } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";

export default function PlannedMove({
  school,
  studentId,
  first,
  fromLabel,
  plan,
  terms,
}: {
  school: string;
  studentId: string;
  first: string;
  /** The child's Section today, which the move leaves. */
  fromLabel: string;
  plan: Plan;
  terms: Terms;
}) {
  const w = moveCopy(terms);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const day = dayWithWeekday(plan.firstDay) ?? plan.firstDay;

  async function callOff() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await callOffMove(school, { studentId, planId: plan.id }).catch(() => null);
    if (done?.ok) {
      // A plain reload, so the record shows the plan called off: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }

  return (
    <section aria-labelledby="child-move" className="mt-10">
      <h2 id="child-move" className={H2}>
        {w.heading}
      </h2>
      <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-text">{`${w.pending(plan.toLabel, day)}.`}</p>
      {plan.refusal ? <p className="mt-2 max-w-[70ch] text-[15px] leading-[1.55] text-text">{w.notYet(plan.refusal, fromLabel)}</p> : null}
      {asking ? (
        <div className="mt-4 flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
          <p className="text-[15px] leading-[1.5] text-text">{w.callOffSure(first, plan.toLabel, day, fromLabel)}</p>
          {error ? (
            <p role="alert" className={ALERT}>
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" busy={busy} onClick={() => void callOff()}>
              {busy ? w.callingOff : w.callOff}
            </Button>
            <TextButton
              type="button"
              disabled={busy}
              onClick={() => {
                setAsking(false);
                setError(null);
              }}
            >
              {w.keep}
            </TextButton>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <Button type="button" variant="secondary" onClick={() => setAsking(true)}>
            {w.callOff}
          </Button>
        </div>
      )}
    </section>
  );
}
