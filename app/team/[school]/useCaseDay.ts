"use client";

/**
 * The day a note or an upload is dated, on a school's case file: today until
 * the member chooses another. A source's day never changes once it is saved,
 * so "today" must be the real one: on a page left open past midnight it
 * moves to the new day, by the server's clock and the time that passed on
 * the device (todayByServerClock(), as the leave form does, #909 and #919),
 * when the member comes back to the tab and again at the moment they save.
 * A day the member chose themselves is left alone.
 */

import { useEffect, useRef, useState } from "react";
import { firstSeenAt, todayByServerClock } from "@/lib/attendance/register";
import { earliestCaseDay } from "@/lib/adapting/case-entry";

export function useCaseDay(serverToday: string, drawnAt: number) {
  // Null while the member has not touched the day: it is today, whichever day that has become.
  const [chosen, setChosen] = useState<string | null>(null);
  // A later day the clock found for this drawing of the page; a new drawing brings its own today.
  const [moved, setMoved] = useState<{ drawnAt: number; day: string } | null>(null);
  const today = moved && moved.drawnAt === drawnAt && moved.day > serverToday ? moved.day : serverToday;

  const clock = useRef<{ drawnAt: number; seenAt: number } | null>(null);
  useEffect(() => {
    clock.current = { drawnAt, seenAt: firstSeenAt(drawnAt, Date.now()) };
    const look = () => {
      if (document.visibilityState !== "visible" || !clock.current) return;
      const now = todayByServerClock(clock.current.drawnAt, clock.current.seenAt, Date.now());
      setMoved((was) => (was && was.drawnAt === drawnAt && was.day === now ? was : { drawnAt, day: now }));
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [drawnAt]);

  /** The day to send, worked out at the moment of sending. */
  function dayToSend(): string {
    if (chosen !== null) return chosen;
    if (!clock.current) return today;
    const now = todayByServerClock(clock.current.drawnAt, clock.current.seenAt, Date.now());
    if (now !== today) setMoved({ drawnAt, day: now });
    return now > serverToday ? now : serverToday;
  }

  return { day: chosen ?? today, today, earliest: earliestCaseDay(today), setDay: (day: string) => setChosen(day), dayToSend };
}
