"use client";

/**
 * "Change last day" on an approved leave (docs/leave.md, "Coming back
 * early"): she, or whoever approves her leave, names an earlier last day
 * ahead of time, and that one change tells the school (the owner, 21 November
 * 2026). Shown under the leave's row in "Your leave" (./MyLeave.tsx) and in
 * "Approved leave" (./ApprovedLeave.tsx); the days offered are
 * lastDayChoices() in lib/leave/view.ts, and the database checks them again
 * (change_leave_last_day(), migration 20261122020000). The row's own action
 * carries the answer, so it is said on the row once the form closes.
 */

import { useId, useState } from "react";
import { changeLeaveLastDay } from "@/app/actions/leave";
import { dayInWords } from "@/lib/leave/view";
import { PrimaryButton, TextButton } from "../admin/ui/buttons";
import { TextField, WIDTH } from "../admin/ui/fields";
import type { useCoverAction } from "../cover/voice";

export type LastDayWords = {
  label: string;
  hint: (from: string, to: string) => string;
  save: string;
  keep: string;
  done: (day: string) => string;
};

export default function LastDayForm({
  slug,
  leaveId,
  choices,
  words,
  action,
  onClose,
}: {
  slug: string;
  leaveId: string;
  choices: { from: string; to: string };
  words: LastDayWords;
  action: ReturnType<typeof useCoverAction>;
  onClose: () => void;
}) {
  const id = useId();
  const [day, setDay] = useState(choices.to);
  const valid = day >= choices.from && day <= choices.to;
  return (
    <div className="grid gap-3 md:col-span-2">
      <TextField
        id={`${id}-last`}
        type="date"
        label={words.label}
        hint={words.hint(dayInWords(choices.from), dayInWords(choices.to))}
        value={day}
        min={choices.from}
        max={choices.to}
        width={WIDTH.date}
        onChange={(e) => setDay(e.target.value)}
        required
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PrimaryButton
          type="button"
          busy={action.pending}
          disabled={!valid}
          onClick={() => action.run(() => changeLeaveLastDay(slug, leaveId, day), { doneMessage: words.done(dayInWords(day)), aloud: true, onDone: onClose })}
        >
          {words.save}
        </PrimaryButton>
        <TextButton type="button" onClick={onClose}>
          {words.keep}
        </TextButton>
      </div>
    </div>
  );
}
