"use client";

/**
 * "In an hour" and "Done" on one of the person's own reminders, wherever a
 * due one shows: the bar across the top of the page (./ReminderBar.tsx),
 * "Waiting for you" on the home page and the bell (lib/reminders/view.ts;
 * the owner, 6 November 2026). Done finishes a one-off and moves a
 * repeating reminder on to its next time; "In an hour" shows it again an
 * hour from now. Either asks POST /api/rahat/reminders/act under the
 * person's own sign-in, then reads the page again, so the reminder leaves
 * the bar, the list and the bell together.
 */

import { useState } from "react";
import { REMINDER_WORDS } from "@/lib/reminders/view";
import { QUIET } from "./PromiseDoneButton";
import { pressReminder } from "./reminder-press";
import { useRefreshPage } from "./use-refresh-page";
import { ACTION } from "./WaitingCard";

type Act = "done" | "later";

export default function ReminderButtons({
  school,
  reminderId,
  what,
  look = "card",
}: {
  school: string;
  reminderId: string;
  what: string;
  /** "card" on the home page's card and in the bar; "quiet" beside a row in the bell. */
  look?: "card" | "quiet";
}) {
  const refresh = useRefreshPage();
  const [busy, setBusy] = useState<Act | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  async function press(act: Act) {
    if (busy) return;
    setBusy(act);
    setSaid(null);
    const error = await pressReminder(school, reminderId, act);
    setBusy(null);
    // One that finished meanwhile has left the list too: read the page again either way.
    if (error === null || error === REMINDER_WORDS.finished) {
      refresh();
      return;
    }
    setSaid(error);
  }

  const done = look === "quiet" ? QUIET : `${ACTION} cursor-pointer aria-disabled:cursor-wait aria-disabled:opacity-70`;
  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex flex-wrap items-center justify-end gap-x-1 gap-y-2">
        <button
          type="button"
          aria-disabled={busy !== null || undefined}
          aria-label={REMINDER_WORDS.laterLabel(what)}
          onClick={() => void press("later")}
          className={QUIET}
        >
          {busy === "later" ? REMINDER_WORDS.saving : REMINDER_WORDS.later}
        </button>
        <button
          type="button"
          aria-disabled={busy !== null || undefined}
          aria-label={REMINDER_WORDS.doneLabel(what)}
          onClick={() => void press("done")}
          className={done}
        >
          {busy === "done" ? REMINDER_WORDS.saving : REMINDER_WORDS.done}
        </button>
      </span>
      {said ? (
        <span role="alert" className="max-w-[16rem] text-right text-[15px] leading-[1.5] text-primary-hover">
          {said}
        </span>
      ) : null}
    </span>
  );
}
