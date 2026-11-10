"use client";

/**
 * The sender's one nudge on a notice with a deadline (requests, R10;
 * lib/notices/reminder.ts): "Remind the 5 who haven't" on a notice to staff,
 * whose page never shows who the five are, or "Remind the 4 families who
 * haven't" on a notice to parents, whose page names them. Asked once in
 * plain words before anything happens, then the page redraws saying when
 * they reminded.
 */

import { useState, useTransition } from "react";
import { remindNotice } from "@/app/actions/notices";
import { REMINDER_WORDS } from "@/lib/notices/reminder";
import { PrimaryButton, SecondaryButton } from "../../admin/ui/buttons";
import { FormMessage } from "../../admin/ui/fields";

export default function RemindNotice({
  school,
  noticeId,
  left,
  toParents = false,
  offRahat = 0,
}: {
  school: string;
  noticeId: string;
  left: number;
  /** A notice to parents: the words name families. */
  toParents?: boolean;
  /** To parents: the families not done with no parent on Rahat, whom it won't reach. */
  offRahat?: number;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remind() {
    startTransition(async () => {
      setError(null);
      const result = await remindNotice(school, noticeId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      // A plain page load: a router refresh could stall (#252).
      window.location.assign(`/${school}/notices/${encodeURIComponent(noticeId)}`);
    });
  }

  if (!asking) {
    return (
      <SecondaryButton type="button" onClick={() => setAsking(true)}>
        {toParents ? REMINDER_WORDS.families.button(left) : REMINDER_WORDS.button(left)}
      </SecondaryButton>
    );
  }
  return (
    <div role="group" aria-labelledby="remind-ask" className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4">
      <p id="remind-ask" className="text-[15px] leading-[1.5] text-text">
        {toParents ? REMINDER_WORDS.families.ask(left, offRahat) : REMINDER_WORDS.ask(left)}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <SecondaryButton type="button" busy={pending} 
          onClick={() => {
            if (pending) return;
            setAsking(false);
            setError(null);
          }}
        >
          {REMINDER_WORDS.keep}
        </SecondaryButton>
        <PrimaryButton type="button" busy={pending} onClick={remind}>
          {pending ? REMINDER_WORDS.reminding : REMINDER_WORDS.confirm}
        </PrimaryButton>
      </div>
      <FormMessage error={error} />
    </div>
  );
}
