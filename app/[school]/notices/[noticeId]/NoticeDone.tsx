"use client";

/**
 * Done, on a notice with a deadline that reached the signed-in member of
 * staff (docs/build-plan.md, decision 6; the communication plan's Done
 * button), once they have done what it asks. It takes the notice out of their
 * "Waiting for you" and their bell, and counts in the sender's report. The
 * page then redraws, saying when they pressed it. A notice without a deadline
 * has nothing to press (./NoticeRead.tsx).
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
  terms,
}: {
  school: string;
  noticeId: string;
  terms: Terms;
}) {
  const copy = noticesCopy(terms).received;
  const action = useSetupAction();
  return (
    <div className="space-y-2">
      <p id="notice-done-hint" className="text-[15px] leading-[1.5] text-muted">
        {copy.doneHint}
      </p>
      <PrimaryButton
        type="button"
        busy={action.pending}
        aria-describedby="notice-done-hint"
        onClick={() => action.run(() => markNoticeDone(school, noticeId))}
      >
        {action.pending ? copy.saving : copy.done}
      </PrimaryButton>
      <FormMessage error={action.error} />
    </div>
  );
}
