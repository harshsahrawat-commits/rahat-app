"use client";

/**
 * The person's due reminders, across the top of whatever Rahat page is open
 * (the owner, 6 November 2026, answering #622: "a pop-up, a notification
 * bar showing up on the web app"). Each says what it is for and when, with
 * "In an hour" and Done (./ReminderButtons.tsx); it stays until one is
 * pressed, here, in "Waiting for you" or in the bell. It keeps to the top of
 * the screen as the page scrolls (the layout holds it there, under the bar
 * of a meeting starting soon, ./MeetingSoonBar.tsx), and a screen reader
 * hears it arrive.
 *
 * Drawn in the school layout (app/[school]/layout.tsx), which reads the due
 * ones and when the next is due (app/[school]/reminders.ts). A page left
 * open reads itself again at that time, so the reminder shows then without
 * a reload; the wait is counted from the server's clock at the read, so a
 * browser clock set wrong never decides when it shows. A computer that slept
 * past the time looks again as soon as the page is seen. A page opened later
 * shows it from its first read.
 */

import { BellRing } from "lucide-react";
import { useEffect } from "react";
import { REMINDER_WORDS, type DueReminder } from "@/lib/reminders/view";
import ReminderButtons from "./ReminderButtons";
import { useRefreshPage } from "./use-refresh-page";

/** How many due reminders the bar shows; the rest are in "Waiting for you". */
export const BAR_SHOWN = 3;

/** After the time, so the read that follows finds it due. */
const SLACK_MS = 1_000;

/** The longest a browser timer can wait; a longer wait is made of several. */
const MAX_TIMER_MS = 2_147_000_000;

export default function ReminderBar({
  school,
  due,
  nextAt,
  readAt,
}: {
  school: string;
  due: DueReminder[];
  /** When the next reminder is due, after the read; null when none is set. */
  nextAt: string | null;
  /** The moment of the read, on the server's clock. */
  readAt: string;
}) {
  const refresh = useRefreshPage();

  useEffect(() => {
    if (!nextAt) return;
    const wait = Math.max(Date.parse(nextAt) - Date.parse(readAt), 0) + SLACK_MS;
    if (!Number.isFinite(wait)) return;
    // On this computer's clock, from now: only the length of the wait came from the server.
    const dueBy = Date.now() + wait;
    let timer = 0;
    const arm = () => {
      const left = dueBy - Date.now();
      if (left <= 0) {
        refresh();
        return;
      }
      timer = window.setTimeout(arm, Math.min(left, MAX_TIMER_MS));
    };
    arm();
    const seen = () => {
      if (document.visibilityState !== "visible" || Date.now() < dueBy) return;
      window.clearTimeout(timer);
      refresh();
    };
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("focus", seen);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("focus", seen);
    };
  }, [nextAt, readAt, refresh]);

  const shown = due.slice(0, BAR_SHOWN);
  return (
    // Always drawn, so a screen reader hears a reminder arrive in it.
    // The layout keeps it, with the meeting bar, at the top of the screen as the page scrolls.
    <div aria-live="polite">
      {shown.length > 0 ? (
        <section aria-label={REMINDER_WORDS.barLabel} className="border-b border-current-page-edge bg-primary-tint px-12 py-2">
          <ul className="divide-y divide-current-page">
            {shown.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2">
                <div className="flex min-w-0 items-start gap-3">
                  <BellRing size={22} strokeWidth={2} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                  <p className="min-w-0 text-[18px] leading-[1.4]">
                    <span className="font-semibold text-primary">{REMINDER_WORDS.tag}:</span> <span className="font-medium text-text">{r.words}</span>
                    <span className="block text-[15px] leading-[1.5] text-muted">{REMINDER_WORDS.itemDetail(r.at)}</span>
                  </p>
                </div>
                <ReminderButtons school={school} reminderId={r.id} what={r.words} />
              </li>
            ))}
          </ul>
          {due.length > shown.length ? (
            <a href={`/${school}#waiting`} className="inline-flex min-h-11 items-center text-[15px] font-medium text-primary underline underline-offset-4">
              {REMINDER_WORDS.more(due.length - shown.length)}
            </a>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
