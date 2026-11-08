"use client";

/**
 * "I can't come" for a member of staff a colleague's meeting invites, from
 * its card on My calendar (the My calendar plan, pull request 5; the owner's
 * answer (a) to question 4: nobody has to answer, and one button tells the
 * organiser). It answers for the one day the card is open on, through
 * answerMeeting (app/actions/meetings.ts) and answer_meeting(); once said,
 * the card says so and offers "I can come after all". Then the page's data
 * is read again in place (router.refresh(), which keeps the page's own state),
 * so the card stays open and shows where it stands; a full load closed it
 * (#661). The calendar, the bell and the bar of a meeting starting soon
 * change with it.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { answerMeeting } from "@/app/actions/meetings";
import { MY_CALENDAR_WORDS } from "@/lib/my-calendar/words";

const W = MY_CALENDAR_WORDS.card.meeting;
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const QUIET = `inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-edge bg-bg px-4 text-[15px] font-medium text-text hover:border-muted disabled:cursor-default disabled:opacity-60 ${FOCUS}`;

export default function MeetingAnswer({
  school,
  meetingId,
  day,
  organiser,
  cantCome,
  canAnswer,
}: {
  school: string;
  meetingId: string;
  day: string;
  organiser: string;
  /** The person already said "I can't come" to this day. */
  cantCome: boolean;
  /** The day is on and not over, so the answer can still change. */
  canAnswer: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function press() {
    setError(null);
    startTransition(async () => {
      const result = await answerMeeting(school, meetingId, day, !cantCome);
      if (result.ok) {
        router.refresh();
        return;
      }
      setError(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-1">
      {cantCome ? <p className="text-[15px] leading-[1.5] text-text">{W.saidCant(organiser)}</p> : null}
      {canAnswer ? (
        <button type="button" onClick={press} disabled={pending} aria-busy={pending} className={QUIET}>
          {pending ? W.saving : cantCome ? W.canCome : W.cantCome}
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="text-[15px] leading-[1.5] text-primary-hover">
          {error}
        </p>
      ) : null}
    </div>
  );
}
