"use client";

/**
 * Apply on the plan for a long leave (docs/leave.md, "The plan for a long
 * leave"), for whoever arranges cover for her classes: the changes in plain
 * words, then one confirm. The press carries what the person saw, and the
 * server makes the plan again before applying it (app/actions/leave-plan.ts),
 * so a plan that changed since applies nothing and says so. Once applied the
 * page reads again and shows it under "Applied", and this card goes when
 * nothing is left to apply, so "Applied: 2 handed over." is said on the
 * page's line (../../cover/voice.tsx), which stays; a refusal still shows
 * here, beside the button, since the card stays then.
 */

import { useState } from "react";
import { applyLongLeavePlan } from "@/app/actions/leave-plan";
import type { PlanItems } from "@/lib/leave/long-leave-plan";
import { PrimaryButton, SecondaryButton } from "../../admin/ui/buttons";
import { FormMessage } from "../../admin/ui/fields";
import { useCoverAction } from "../../cover/voice";
import { LEAVE_COPY } from "../copy";

const A = LEAVE_COPY.plan.apply;

export default function ApplyPlan({
  slug,
  staffId,
  startsOn,
  items,
  lines,
}: {
  slug: string;
  staffId: string;
  startsOn: string;
  items: PlanItems;
  /** Each change in words, groups first: "English, 3-B: Mrs Rao". */
  lines: readonly string[];
}) {
  const action = useCoverAction();
  // The changes the person was asked about: when Rahat's plan arrives and names others, the confirm is asked again.
  const now = JSON.stringify(items);
  const [askedOf, setAskedOf] = useState<string | null>(null);
  const asking = askedOf === now || action.pending;
  return (
    <div className="mt-4">
      <ul className="grid gap-2">
        {lines.map((line) => (
          <li key={line} className="rounded-md border border-border bg-surface px-4 py-3 text-[17px] leading-[1.4] text-text">
            {line}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        {asking ? (
          <>
            <PrimaryButton
              type="button"
              busy={action.pending}
              onClick={() =>
                action.run(() => applyLongLeavePlan(slug, { staffId, startsOn, items }), {
                  doneMessage: (r) => A.done(r.applied),
                  aloud: true,
                  onDone: () => setAskedOf(null),
                })
              }
            >
              {action.pending ? A.working : A.confirm}
            </PrimaryButton>
            <SecondaryButton type="button" busy={action.pending} onClick={() => setAskedOf(null)}>
              {A.cancel}
            </SecondaryButton>
          </>
        ) : (
          <PrimaryButton type="button" onClick={() => setAskedOf(now)}>
            {A.button}
          </PrimaryButton>
        )}
        <FormMessage error={action.error} done={action.done} />
      </div>
    </div>
  );
}
