"use client";

/**
 * Done, or "I know", on a notice that reached the signed-in member of staff
 * (docs/build-plan.md, decision 6; the communication plan's Done button): a
 * notice with a deadline asks for Done once they have done what it asks; one
 * without asks only to be known. Either takes it out of their "Waiting for
 * you" and their bell, and counts in the sender's report. The page then
 * redraws, saying when they pressed it.
 *
 * It builds its own words from the school's terms: the page's words hold
 * functions, and a function can't travel from the server to the browser.
 */

import { markNoticeDone } from "@/app/actions/notices";
import { noticesCopy } from "@/lib/notices/compose";
import type { Terms } from "@/lib/terms";
import { PrimaryButton } from "../../admin/ui/buttons";
import { FormMessage } from "../../admin/ui/fields";
import { useSetupAction } from "../../admin/ui/useSetupAction";

export default function NoticeDone({
  school,
  noticeId,
  hasDeadline,
  terms,
}: {
  school: string;
  noticeId: string;
  hasDeadline: boolean;
  terms: Terms;
}) {
  const copy = noticesCopy(terms).received;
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
