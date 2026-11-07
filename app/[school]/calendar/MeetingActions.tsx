"use client";

/**
 * What the organiser can do from a meeting's card on My calendar (the My
 * calendar plan, pull request 3): Change, which opens the form filled in;
 * "Cancel this day only" for a weekly one ("Cancel Sat 14 Nov only"); and
 * cancelling the whole of it. Each cancel asks once, in the card, since
 * everyone invited is told and it can't be undone; then the page is read
 * again (a full load, as a router move could stall, #252), so the calendar,
 * the bell and "For your information" change together.
 */

import { useState, useTransition } from "react";
import { cancelMeeting } from "@/app/actions/meetings";
import { dateWords } from "@/lib/agent/schedule";
import { MY_CALENDAR_WORDS } from "@/lib/my-calendar/words";
import { PrimaryButton, SecondaryButton } from "../admin/ui/buttons";

const W = MY_CALENDAR_WORDS.card.meeting;
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const LINK = `inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline underline-offset-4 hover:text-primary-hover ${FOCUS}`;

type Asking = null | "day" | "all";

export default function MeetingActions({
  school,
  meetingId,
  day,
  weekly,
  canChange,
  canCancelDay,
}: {
  school: string;
  meetingId: string;
  day: string;
  weekly: boolean;
  canChange: boolean;
  canCancelDay: boolean;
}) {
  const [asking, setAsking] = useState<Asking>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function cancel(which: "day" | "all") {
    setError(null);
    startTransition(async () => {
      const result = await cancelMeeting(school, meetingId, which === "day" ? day : null);
      if (result.ok) {
        window.location.reload();
        return;
      }
      setError(result.error);
      setAsking(null);
    });
  }

  if (asking) {
    return (
      <div className="space-y-3">
        <p className="text-[18px] leading-[1.5] text-text">{asking === "day" ? W.sureDay(dateWords(day)) : weekly ? W.sureAll : W.sureOnce}</p>
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="button" busy={pending} onClick={() => cancel(asking)}>
            {pending ? W.cancelling : asking === "day" ? W.yesDay : weekly ? W.yesAll : W.cancelOnce}
          </PrimaryButton>
          <SecondaryButton type="button" busy={pending} onClick={() => setAsking(null)}>
            {W.keep}
          </SecondaryButton>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        {canChange ? (
          <a href={`/${school}/calendar/meeting/${meetingId}`} className={LINK}>
            {W.change}
          </a>
        ) : null}
        {weekly && canCancelDay ? (
          <button type="button" onClick={() => setAsking("day")} className={`${LINK} cursor-pointer`}>
            {W.cancelDay}
          </button>
        ) : null}
        {canChange ? (
          <button type="button" onClick={() => setAsking("all")} className={`${LINK} cursor-pointer`}>
            {weekly ? W.cancelAll : W.cancelOnce}
          </button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-[15px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}
