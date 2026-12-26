"use client";

/**
 * "Ends on": the two-step that ends a dated assignment (a teacher on a
 * group, a Class teacher of a Section, a responsibility). First a quiet text
 * button; then a date box, already holding today (or the day it began, when
 * that is later), with the real button and
 * Cancel beside it. Nothing ends on the first press, and nothing is ever
 * deleted: the row keeps its dates and moves under "Earlier".
 *
 * Same keyboard care as ConfirmRemove (ui/buttons.tsx): the focus moves to
 * the date box when the form opens and back to the opener when it closes.
 */

import { useEffect, useId, useRef, useState } from "react";
import { dayWithWeekday } from "@/lib/school/dates";
import type { SetupResult } from "@/lib/school/setup-result";
import { todayInIndia } from "../subjects/logic";
import { PrimaryButton, TextButton } from "./buttons";
import { FormMessage, TextField, WIDTH } from "./fields";
import { useSetupAction } from "./useSetupAction";

export default function EndOnForm({
  label,
  ariaLabel,
  dateLabel,
  confirmLabel,
  pendingLabel,
  cancelLabel,
  min,
  onEnd,
  onDone,
}: {
  /** The quiet button's words: "Ends on". */
  label: string;
  /** For screen readers: "End Asha Verma's teaching of Mathematics for 8-B". */
  ariaLabel: string;
  dateLabel: string;
  confirmLabel: string;
  pendingLabel: string;
  cancelLabel: string;
  /** The day it began: the box cannot go before it. */
  min?: string;
  onEnd: (on: string) => Promise<SetupResult>;
  /** It ended: the parent says so and redraws. */
  onDone: (on: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  // Today, or the day it began when that is still to come: a box that opened
  // on today for something beginning later would be refused on the first press.
  const [on, setOn] = useState(() => {
    const today = todayInIndia();
    return min !== undefined && min > today ? min : today;
  });
  const box = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  const action = useSetupAction();
  const idBase = useId();

  useEffect(() => {
    if (asking) box.current?.focus();
    else if (wasAsking.current) opener.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  function cancel() {
    if (action.pending) return;
    setAsking(false);
    action.setError(null);
  }

  if (!asking) {
    return (
      <TextButton ref={opener} type="button" aria-label={ariaLabel} onClick={() => setAsking(true)}>
        {label}
      </TextButton>
    );
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const day = on;
    action.run(() => onEnd(day), {
      onDone: () => {
        setAsking(false);
        onDone(day);
      },
    });
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
      className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
        <TextField
          ref={box}
          id={`${idBase}-on`}
          type="date"
          label={dateLabel}
          value={on}
          min={min}
          onChange={(e) => setOn(e.target.value)}
          readOnly={action.pending}
          error={action.error}
          after={dayWithWeekday(on)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
        <div className="flex items-center gap-x-3">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? pendingLabel : confirmLabel}
          </PrimaryButton>
          <TextButton type="button" onClick={cancel}>
            {cancelLabel}
          </TextButton>
        </div>
      </div>
      <FormMessage />
    </form>
  );
}
