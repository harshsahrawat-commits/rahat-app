"use client";

/**
 * "Your leave" on the Leave page: her leave of the last year and still to
 * come, what waits or is coming first, each with its kind, dates and days,
 * where it stands, and the one button it carries today: Take back an
 * application, Cancel an approved leave not yet begun, "Back today"
 * while one runs (lib/leave/view.ts, leaveAction). On its last day "I'm
 * back" may leave that day counted (the school day had begun), so its words
 * there speak only of the covers called off. A sick day's leave ends
 * only when she cancels its absence, on her home page. An approved
 * leave with a day still to give up also carries "Shorten leave", which
 * opens ./LastDayForm.tsx under its row: she reports back ahead of time.
 */

import { useState } from "react";
import { cancelLeave, leaveBackToday, withdrawLeave } from "@/app/actions/leave";
import { datesInWords, lastDayChoices, lastDayOf, leaveAction, leaveStatus, type LeaveView } from "@/lib/leave/view";
import { SecondaryButton } from "../admin/ui/buttons";
import { FormMessage } from "../admin/ui/fields";
import { useCoverAction } from "../cover/voice";
import { LEAVE_COPY } from "./copy";
import LastDayForm from "./LastDayForm";

const M = LEAVE_COPY.mine;

export default function MyLeave({ slug, today, leaves }: { slug: string; today: string; leaves: readonly LeaveView[] }) {
  if (leaves.length === 0) return <p className="mt-3 text-[18px] text-text">{M.none}</p>;
  return (
    <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
      {leaves.map((l) => (
        <Row key={l.id} slug={slug} today={today} leave={l} />
      ))}
    </ul>
  );
}

function Row({ slug, today, leave }: { slug: string; today: string; leave: LeaveView }) {
  const action = useCoverAction();
  const when = datesInWords(leave.startsOn, leave.endsOn, leave.half);
  const button = leaveAction(leave, today);
  const choices = lastDayChoices(leave, today);
  const [changing, setChanging] = useState(false);
  return (
    <li className="grid gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div className="min-w-0">
        <p className="text-[17px] font-medium leading-[1.4] text-text">
          {leave.typeName} · {when}
        </p>
        <p className="mt-0.5 text-[15px] leading-[1.45] text-muted">{leaveStatus(leave, today)}</p>
        {leave.training ? (
          <p className="mt-0.5 text-[15px] leading-[1.45] text-muted">{leave.state === "applied" ? M.trainingWaiting : M.training}</p>
        ) : null}
        {leave.state === "declined" && leave.declineReason ? (
          <p className="mt-0.5 text-[15px] leading-[1.45] text-text">{M.reason(leave.declineReason)}</p>
        ) : null}
        {leave.source === "emergency" && leave.state === "approved" && leave.backOn === null && leave.endsOn >= today ? (
          <p className="mt-0.5 text-[15px] leading-[1.45] text-muted">{M.sickDayHint}</p>
        ) : null}
      </div>
      {button || choices ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:justify-end">
          <FormMessage error={action.error} done={action.done} />
          {choices && !changing ? (
            <SecondaryButton type="button" aria-label={M.lastDay.openAria(when)} onClick={() => setChanging(true)}>
              {M.lastDay.open}
            </SecondaryButton>
          ) : null}
          {button === null ? null : button === "withdraw" ? (
            <SecondaryButton
              type="button"
              busy={action.pending}
              aria-label={M.withdrawAria(when)}
              onClick={() => action.run(() => withdrawLeave(slug, leave.id), { doneMessage: M.withdrawn, aloud: true })}
            >
              {M.withdraw}
            </SecondaryButton>
          ) : button === "cancel" ? (
            <SecondaryButton
              type="button"
              busy={action.pending}
              aria-label={M.cancelAria(when)}
              onClick={() => action.run(() => cancelLeave(slug, leave.id), { doneMessage: M.cancelled, aloud: true })}
            >
              {M.cancel}
            </SecondaryButton>
          ) : (
            <SecondaryButton
              type="button"
              busy={action.pending}
              aria-label={M.backAria(when)}
              onClick={() => action.run(() => leaveBackToday(slug, leave.id), { doneMessage: lastDayOf(leave) === today ? M.backDoneLastDay : M.backDone, aloud: true })}
            >
              {M.back}
            </SecondaryButton>
          )}
        </div>
      ) : null}
      {choices && changing ? (
        <LastDayForm slug={slug} leaveId={leave.id} choices={choices} words={M.lastDay} action={action} onClose={() => setChanging(false)} />
      ) : null}
    </li>
  );
}
