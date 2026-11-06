"use client";

/**
 * One reminder in the Reminders list of Your chats (lib/reminders/view.ts;
 * the owner, 6 November 2026): its words, when it goes off in words, when it
 * shows next or that it is showing now, and Stop. Stop asks first ("Stop it
 * for good?"), since a stopped reminder can't be started again, then asks
 * POST /api/rahat/reminders/act under the person's own sign-in. A finished
 * one-off says the day it was done, a stopped one the day it stopped. A
 * reminder showing now is done from the bar across the top of the page.
 */

import { useState } from "react";
import { dateWords } from "@/lib/agent/schedule";
import { todayInIndia } from "@/lib/attendance/register";
import { REMINDER_WORDS, type ShownReminder } from "@/lib/reminders/view";
import { BUTTON, PLAIN } from "./rahat-card";
import { pressReminder } from "./reminder-press";
import { useRefreshPage } from "./use-refresh-page";

export function ReminderRow({ reminder: given, school }: { reminder: ShownReminder; school: string }) {
  const refresh = useRefreshPage();
  const [reminder, setReminder] = useState(given);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  async function stop() {
    if (busy) return;
    setBusy(true);
    setSaid(null);
    const error = await pressReminder(school, reminder.id, "stop");
    setBusy(false);
    setAsking(false);
    if (error === null) {
      setReminder({ ...reminder, next: null, due: false, stoppedOn: dateWords(todayInIndia()) });
      // The bar across the top lets a stopped reminder go.
      refresh();
      return;
    }
    setSaid(error);
  }

  const ended = reminder.stoppedOn !== null || reminder.doneOn !== null;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[18px] font-semibold leading-[1.4]">{reminder.words}</p>
        <p className="text-[15px] font-medium">{reminder.when}</p>
        {reminder.stoppedOn ? (
          <p className="text-[15px] text-muted">{REMINDER_WORDS.stoppedOn(reminder.stoppedOn)}</p>
        ) : reminder.doneOn ? (
          <p className="text-[15px] text-muted">{REMINDER_WORDS.doneOn(reminder.doneOn)}</p>
        ) : reminder.due ? (
          <p className="text-[15px] font-medium text-primary">{REMINDER_WORDS.showing}</p>
        ) : reminder.next ? (
          <p className="text-[15px] text-muted">
            {REMINDER_WORDS.next} {reminder.next}
          </p>
        ) : null}
        {asking && !ended ? <p className="pt-1 text-[15px]">{REMINDER_WORDS.sure}</p> : null}
        {busy ? (
          <p role="status" className="text-[15px] text-muted">
            {REMINDER_WORDS.stopping}
          </p>
        ) : null}
        {said ? (
          <p role="alert" className="text-[15px]">
            {said}
          </p>
        ) : null}
      </div>
      {ended ? null : asking ? (
        <div className="flex shrink-0 gap-3">
          <button type="button" onClick={() => void stop()} disabled={busy} className={`${BUTTON} bg-primary text-on-primary hover:bg-primary-hover`}>
            {REMINDER_WORDS.stopIt}
          </button>
          <button type="button" onClick={() => setAsking(false)} disabled={busy} className={PLAIN}>
            {REMINDER_WORDS.keep}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setAsking(true)} aria-label={REMINDER_WORDS.stopLabel(reminder.words)} className={`${PLAIN} shrink-0`}>
          {REMINDER_WORDS.stop}
        </button>
      )}
    </li>
  );
}
