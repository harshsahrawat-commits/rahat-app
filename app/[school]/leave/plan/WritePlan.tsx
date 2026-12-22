"use client";

/**
 * Asks Rahat to write its plan for a long leave (app/actions/write-leave-plan.ts):
 * by itself when none is written yet, and by the button when the last one
 * failed or something it was made from has changed. Until it is written, the
 * page below shows the plan by the school's rules, which can be applied.
 */

import { useEffect, useRef } from "react";
import { writeLongLeavePlan } from "@/app/actions/write-leave-plan";
import { SecondaryButton } from "../../admin/ui/buttons";
import { FormMessage } from "../../admin/ui/fields";
import { useSetupAction } from "../../admin/ui/useSetupAction";
import { LEAVE_COPY } from "../copy";

const R = LEAVE_COPY.plan.rahat;

type Props = {
  slug: string;
  staffId: string;
  startsOn: string;
  atOnce: boolean;
  again: boolean;
  /** The page above says already that Rahat couldn't write it. */
  saidFailed: boolean;
};

export default function WritePlan({ slug, staffId, startsOn, atOnce, again, saidFailed }: Props) {
  const action = useSetupAction();
  const asked = useRef(false);
  const write = () => action.run(() => writeLongLeavePlan(slug, { staffId, startsOn }));
  useEffect(() => {
    if (!atOnce || asked.current) return;
    asked.current = true;
    write();
    // Once, as the page opens: `write` is made anew on every draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atOnce]);
  if (atOnce || action.pending) {
    return (
      <div className="mt-2" role="status">
        {action.error ? <FormMessage error={action.error} /> : <p className="text-[16px] leading-[1.5] text-text">{R.writing}</p>}
      </div>
    );
  }
  if (!again) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <SecondaryButton type="button" onClick={write}>
        {R.again}
      </SecondaryButton>
      <FormMessage error={saidFailed ? null : action.error} />
    </div>
  );
}
