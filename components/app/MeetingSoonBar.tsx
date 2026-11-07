"use client";

/**
 * The bar across the top of any open Rahat page from ten minutes before a
 * meeting or class until it ends (the My calendar plan, pull request 5: "At
 * 3:52 pm on Thursday, wherever she is in Rahat, the top bar says 'Staff
 * meeting starts in 8 minutes' with Join on Google Meet, the same bar her
 * reminders use"). Staff and parents both see it: the school layout hands it
 * the person's slots for today (app/[school]/meeting-slots.ts), the parent's
 * frame the family's, from the lists it already reads
 * (app/parent/ParentMeetingSoonBar.tsx).
 *
 * The minutes count on this computer, but from the server's clock: the gap
 * between the server's moment at the read and this computer's is taken once,
 * so a clock set wrong never decides when the bar shows. It looks again every
 * fifteen seconds while a meeting is still to end today, and as soon as the
 * page is seen again. "Hide" takes one meeting off the bar for the rest of
 * this visit (kept in the tab's session, so another page keeps it hidden);
 * Join and the calendar still have it. A screen reader hears the bar arrive.
 */

import { Video } from "lucide-react";
import { useEffect, useState } from "react";
import { slotState, slotWords, type MeetingSlot } from "@/lib/my-calendar/soon";
import { SOON_WORDS as S } from "@/lib/my-calendar/words";
import { ACTION } from "./WaitingCard";

const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const HIDE = `inline-flex min-h-11 cursor-pointer items-center rounded-md px-3 text-[15px] font-medium text-primary hover:bg-text/[0.06] hover:text-primary-hover ${FOCUS}`;

/** How often the bar looks again while a meeting is still to end. */
const TICK_MS = 15_000;

/** Where this tab keeps the meetings it hid. */
const HIDDEN_KEY = "rahat.meetingSoon.hidden";

function readHidden(): string[] {
  try {
    const raw = window.sessionStorage.getItem(HIDDEN_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function keepHidden(keys: readonly string[]) {
  try {
    window.sessionStorage.setItem(HIDDEN_KEY, JSON.stringify(keys));
  } catch {
    // Private windows may refuse; it stays hidden on this page only.
  }
}

export default function MeetingSoonBar({ slots, readAt }: { slots: readonly MeetingSlot[]; readAt: string }) {
  // The first drawing counts from the read itself, on the server and here alike.
  const [nowMs, setNowMs] = useState(() => Date.parse(readAt));
  const [hidden, setHidden] = useState<readonly string[]>([]);

  useEffect(() => {
    setHidden(readHidden());
  }, []);

  useEffect(() => {
    const offset = Date.parse(readAt) - Date.now();
    if (!Number.isFinite(offset)) return;
    const look = () => setNowMs(Date.now() + offset);
    look();
    const lastEnd = Math.max(0, ...slots.map((s) => Date.parse(s.endsAt)));
    if (!(lastEnd > Date.now() + offset)) return;
    const timer = window.setInterval(look, TICK_MS);
    const seen = () => {
      if (document.visibilityState === "visible") look();
    };
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("focus", seen);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("focus", seen);
    };
  }, [slots, readAt]);

  function hide(key: string) {
    const next = [...new Set([...hidden, key])];
    setHidden(next);
    keepHidden(next);
  }

  const shown = slots.filter((s) => !hidden.includes(s.key)).filter((s) => {
    const state = slotState(s, nowMs);
    return state === "soon" || state === "on";
  });

  return (
    // Always drawn, so a screen reader hears a meeting arrive in it.
    <div aria-live="polite">
      {shown.length > 0 ? (
        <section aria-label={S.barLabel} className="border-b border-current-page-edge bg-primary-tint px-12 py-2">
          <ul className="divide-y divide-current-page">
            {shown.map((s) => {
              const on = slotState(s, nowMs) === "on";
              const more = [s.times, s.place ? S.place(s.place) : null, s.whose].filter((w): w is string => Boolean(w)).join(" · ");
              return (
                <li key={s.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2">
                  <div className="flex min-w-0 items-start gap-3">
                    <Video size={22} strokeWidth={2} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                    <p className="min-w-0 text-[18px] leading-[1.4]">
                      <span className="font-semibold text-primary">{on ? S.tagOn : S.tag}:</span> <span className="font-medium text-text">{slotWords(s, nowMs)}</span>
                      <span className="block text-[15px] leading-[1.5] text-muted">{more}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => hide(s.key)} aria-label={S.hideLabel(s.title)} className={HIDE}>
                      {S.hide}
                    </button>
                    {s.link && s.join ? (
                      <a href={s.link} target="_blank" rel="noopener noreferrer" className={`${ACTION} ${FOCUS}`}>
                        {s.join}
                      </a>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
