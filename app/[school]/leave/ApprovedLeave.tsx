"use client";

/**
 * "Approved leave" on the Leave page, for whoever approves leave: the
 * approved leave, running or still to come, of the people whose leave they
 * approve, each with the one button it carries today: Cancel leave before it
 * begins, "Back today" while it runs (leaveAction() in lib/leave/view.ts,
 * the rule her own row follows). Once cover is arranged for days still to
 * come, she can no longer end her leave herself and is told to ask whoever
 * approves it (leave_end_check(), leave_has_cover), so this is where they
 * do it: the database lets her approver through at any time. She is told in
 * "For your information" (./info-items.ts). A leave with a day still to give
 * up also carries "Change last day" (./LastDayForm.tsx), for someone who told
 * them she will be back sooner; the row then stays, with its new last day.
 *
 * The row goes once its leave is ended, so its words are said on the page's
 * one voice line. "Back today" on a leave's last day, once the school day
 * has begun, calls off only the covers still to come and the leave stays as
 * it was; the button is then put away for this visit.
 */

import { useState } from "react";
import { cancelLeave, leaveBackToday } from "@/app/actions/leave";
import { datesInWords, dayInWords, lastDayChoices, lastDayOf, leaveAction } from "@/lib/leave/view";
import { SecondaryButton } from "../admin/ui/buttons";
import { FormMessage } from "../admin/ui/fields";
import { useCoverAction } from "../cover/voice";
import { LEAVE_COPY } from "./copy";
import LastDayForm from "./LastDayForm";
import type { LeaveToEnd } from "./read";

const A = LEAVE_COPY.approved;

export default function ApprovedLeave({ slug, today, items }: { slug: string; today: string; items: readonly LeaveToEnd[] }) {
  return (
    <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
      {items.map((l) => (
        <Row key={l.id} slug={slug} today={today} leave={l} />
      ))}
    </ul>
  );
}

function Row({ slug, today, leave }: { slug: string; today: string; leave: LeaveToEnd }) {
  const action = useCoverAction();
  const [saidBack, setSaidBack] = useState(false);
  const when = datesInWords(leave.startsOn, leave.endsOn, leave.half);
  const button = saidBack ? null : leaveAction(leave, today);
  const choices = saidBack ? null : lastDayChoices(leave, today);
  const [changing, setChanging] = useState(false);
  return (
    <li className="grid gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div className="min-w-0">
        <p className="text-[17px] font-medium leading-[1.4] text-text">{A.line(leave.name, leave.typeName)}</p>
        <p className="mt-0.5 text-[15px] leading-[1.45] text-muted">
          {when} · {leave.startsOn <= today ? A.running : A.toCome}
          {leave.backOn ? ` · ${A.lastDayNow(dayInWords(lastDayOf(leave)))}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:justify-end">
        <FormMessage error={action.error} done={action.done} />
        {choices && !changing ? (
          <SecondaryButton type="button" aria-label={A.lastDay.openAria(leave.name, when)} onClick={() => setChanging(true)}>
            {A.lastDay.open}
          </SecondaryButton>
        ) : null}
        {button === "cancel" ? (
          <SecondaryButton
            type="button"
            busy={action.pending}
            aria-label={A.cancelAria(leave.name, when)}
            onClick={() => action.run(() => cancelLeave(slug, leave.id), { doneMessage: A.cancelled(leave.name), aloud: true })}
          >
            {A.cancel}
          </SecondaryButton>
        ) : button === "back" ? (
          <SecondaryButton
            type="button"
            busy={action.pending}
            aria-label={A.backAria(leave.name, when)}
            onClick={() =>
              action.run(() => leaveBackToday(slug, leave.id), { doneMessage: A.backDone(leave.name), aloud: true, onDone: () => setSaidBack(true) })
            }
          >
            {A.back}
          </SecondaryButton>
        ) : null}
      </div>
      {choices && changing ? (
        <LastDayForm
          slug={slug}
          leaveId={leave.id}
          choices={choices}
          words={{ ...A.lastDay, done: (day) => A.lastDay.done(leave.name, day) }}
          action={action}
          onClose={() => setChanging(false)}
        />
      ) : null}
    </li>
  );
}
