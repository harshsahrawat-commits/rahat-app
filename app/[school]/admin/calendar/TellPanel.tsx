"use client";

/**
 * "Tell staff and families?" on the Calendar page (the owner's answer 3 of 30
 * October 2026): after the admin adds, changes or removes a day that falls in
 * the next seven days, Rahat shows the sentence it would send and asks. Yes
 * sends it (app/actions/setup-calendar.ts, announceCalendarChange) to every
 * member of staff and the families of the day's Classes, under For your
 * information; no closes the question and the change stays in the calendar
 * alone. lib/calendar/announce.ts decides when to ask and words the sentence.
 *
 * The question takes the focus when it appears, and is scrolled into view,
 * because the form that made the change has just closed.
 */

import { useEffect, useRef } from "react";
import { announceCalendarChange } from "@/app/actions/setup-calendar";
import { focusAfterDelete } from "@/components/app/focus-after-delete";
import { PrimaryButton, TextButton } from "../ui/buttons";
import { FormMessage } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import type { CalendarCopy } from "./copy";
import { H3 } from "./DayForm";

/** What Rahat offers to send: the day the announcement names, its sentence, and whose families it reaches. */
export type TellOffer = { dayId: string; what: string; who: string | null };

export function TellPanel({ school, offer, copy, onClose }: { school: string; offer: TellOffer; copy: CalendarCopy; onClose: () => void }) {
  const action = useSetupAction();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // After the closing form has put its own button back in focus.
    requestAnimationFrame(() => {
      heading.current?.scrollIntoView({ block: "center" });
      // The box that asked about removing a day may still be open, and nothing behind it can take the focus.
      focusAfterDelete(heading.current);
    });
  }, [offer.dayId, offer.what]);

  if (action.done) {
    return (
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface px-5 py-4">
        <p role="status" className="text-[18px] leading-[1.5] text-text">
          {action.done}
        </p>
        <TextButton type="button" onClick={onClose}>
          {copy.tell.close}
        </TextButton>
      </div>
    );
  }

  return (
    <section aria-labelledby="calendar-tell" className="mt-5 rounded-md border border-primary/40 bg-surface p-5 sm:p-6">
      <h3 id="calendar-tell" ref={heading} tabIndex={-1} className={H3}>
        {copy.tell.heading}
      </h3>
      <p className="mt-2 text-[15px] leading-[1.55] text-muted">{copy.tell.body(offer.who ?? copy.tell.wholeSchool)}</p>
      <blockquote className="mt-3 border-l-4 border-border pl-4 text-[18px] leading-[1.5] text-text">{offer.what}</blockquote>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <PrimaryButton
          type="button"
          busy={action.pending}
          onClick={() => {
            if (action.pending) return;
            action.run(() => announceCalendarChange(school, { dayId: offer.dayId, what: offer.what }), { doneMessage: copy.tell.told });
          }}
        >
          {action.pending ? copy.tell.sending : copy.tell.yes}
        </PrimaryButton>
        <TextButton type="button" onClick={onClose} busy={action.pending}>
          {copy.tell.no}
        </TextButton>
      </div>
      <FormMessage error={action.error} done={null} />
    </section>
  );
}
