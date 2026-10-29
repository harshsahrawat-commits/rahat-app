"use client";

/**
 * Done, or "I know", on a notice that reached the signed-in member of staff
 * (docs/build-plan.md, decision 6; the communication plan's Done button): a
 * notice with a deadline asks for Done once they have done what it asks; one
 * without asks only to be known. Either takes it out of their "Waiting for
 * you" and their bell, and counts in the sender's report. The page then
 * redraws, saying when they pressed it.
 */

import { markNoticeDone } from "@/app/actions/notices";
import type { noticesCopy } from "@/lib/notices/compose";
import { PrimaryButton } from "../../admin/ui/buttons";
import { FormMessage } from "../../admin/ui/fields";
import { useSetupAction } from "../../admin/ui/useSetupAction";

type ReceivedCopy = ReturnType<typeof noticesCopy>["received"];

export default function NoticeDone({
  school,
  noticeId,
  hasDeadline,
  copy,
}: {
  school: string;
  noticeId: string;
  hasDeadline: boolean;
  copy: ReceivedCopy;
}) {
  const action = useSetupAction();
  return (
    <div className="space-y-2">
      <p id="notice-done-hint" className="text-[15px] leading-[1.5] text-muted">
        {hasDeadline ? copy.doneHint : copy.knowHint}
      </p>
      <PrimaryButton
        type="button"
        busy={action.pending}
        aria-describedby="notice-done-hint"
        onClick={() => action.run(() => markNoticeDone(school, noticeId))}
      >
        {action.pending ? copy.saving : hasDeadline ? copy.done : copy.know}
      </PrimaryButton>
      <FormMessage error={action.error} />
    </div>
  );
}
