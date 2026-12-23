"use client";

/**
 * One item on My calendar, and the card it opens (the My calendar plan:
 * "pressing an item opens it in a card over the calendar, never a new
 * page"). The item is a button that shows its first line ("8 am,
 * reminder") and its words; in a day of the month it is one line. The card
 * says what it is and when, and carries what can be done with it there:
 *   - a reminder showing now: "In 1 hour" and Done, as in the bar
 *     (components/app/ReminderButtons.tsx); one still to come links to the
 *     Reminders list, since Done before its time changes nothing;
 *   - a promise: Done, as in "Waiting for you" (PromiseDoneButton);
 *   - a task Rahat runs: when it runs, and the scheduled tasks list;
 *   - a deadline: its own button, to where it is done;
 *   - a School calendar day: its dates and Classes, an exam week's "Marks
 *     due by", and the School calendar tab;
 *   - their own approved leave: its kind, and the Leave page, where it is
 *     cancelled or ended (docs/leave.md);
 *   - a lesson: its period and times, its room, and whose it is: the
 *     person's own (away, and who covers it), or one they cover for a
 *     colleague who is away (docs/timetable.md, "A teacher's own week");
 *   - a meeting or class: its times, Join with the service's name, its
 *     room, its note, who set it up or whom it invites, a closed day's
 *     reason; for the organiser who can't come that day ("2 can't come"),
 *     Change and Cancel (./MeetingActions.tsx), and for anyone else it
 *     invites "Can't come" (./MeetingAnswer.tsx, pull request 5).
 * A repeating reminder's card says how often it comes back (#642).
 * Done redraws the page (each button reads it again), so the calendar, the
 * bell and the bar change together.
 */

import { useEffect, useId, useRef, useState } from "react";
import { dateWords } from "@/lib/agent/schedule";
import { remindersHref } from "@/lib/reminders/view";
import { shortWords, type CalendarEntry } from "@/lib/my-calendar/build";
import { MY_CALENDAR_WORDS as W } from "@/lib/my-calendar/words";
import PromiseDoneButton from "@/components/app/PromiseDoneButton";
import ReminderButtons from "@/components/app/ReminderButtons";
import { ACTION } from "@/components/app/WaitingCard";
import MeetingActions from "./MeetingActions";
import MeetingAnswer from "./MeetingAnswer";

const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/** An item's look: the person's own on a pink tint, the School calendar's on white, a closed day and a finished reminder quieter. */
function tone(e: CalendarEntry): string {
  if (e.kind === "school") return e.closed ? "bg-sheet text-muted border border-border" : "bg-sheet text-text border border-border";
  if (e.kind === "reminder" && e.state === "done") return "bg-bg text-muted border border-border";
  if (e.kind === "meeting" && e.cancelled) return "bg-bg text-muted border border-dashed border-edge";
  if (e.kind === "meeting") return "bg-primary-tint text-text border-l-4 border-primary";
  // A lesson is the week's routine, drawn plainer than what is the person's own to remember; a substitution stands out as a meeting does.
  if (e.kind === "lesson" && e.role === "cover") return "bg-primary-tint text-text border-l-4 border-primary";
  if (e.kind === "lesson" && e.away) return "bg-bg text-muted border border-dashed border-edge";
  if (e.kind === "lesson") return "bg-bg text-text border border-border";
  return "bg-primary-tint text-text";
}

const LINK = `inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline underline-offset-4 hover:text-primary-hover ${FOCUS}`;

function CardBody({ school, entry: e }: { school: string; entry: CalendarEntry }) {
  switch (e.kind) {
    case "reminder":
      return (
        <>
          <p className="text-[18px] leading-[1.5] text-text">{e.state === "due" ? W.card.reminderDue : e.state === "done" ? W.card.reminderDone : W.card.reminderSet}</p>
          {e.every ? <p className="mt-1 text-[18px] leading-[1.5] text-text">{W.card.every(e.every)}</p> : null}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <a href={remindersHref(school)} className={LINK}>
              {W.card.seeReminders}
            </a>
            {e.state === "due" ? <ReminderButtons school={school} reminderId={e.reminderId} what={e.what} /> : null}
          </div>
        </>
      );
    case "promise":
      return (
        <>
          <p className="text-[18px] leading-[1.5] text-text">{W.card.promise}</p>
          <div className="mt-5 flex justify-end">
            <PromiseDoneButton school={school} entryId={e.promiseId} what={e.what} byRahat={e.byRahat} />
          </div>
        </>
      );
    case "task":
      return (
        <>
          <p className="text-[18px] leading-[1.5] text-text">{W.card.task(e.every)}</p>
          <div className="mt-5">
            <a href={`/${school}/chats?view=scheduled`} className={LINK}>
              {W.card.seeTasks}
            </a>
          </div>
        </>
      );
    case "deadline":
      return (
        <>
          {e.urgent ? <p className="text-[15px] font-medium text-primary-hover">{W.card.urgent}</p> : null}
          {e.detail ? <p className="text-[18px] leading-[1.5] text-text">{e.detail}</p> : <p className="text-[18px] leading-[1.5] text-text">{W.card.deadline}</p>}
          <div className="mt-5 flex justify-end">
            <a href={e.href} className={`${ACTION} ${FOCUS}`}>
              {e.action}
            </a>
          </div>
        </>
      );
    case "leave":
      return (
        <>
          <p className="text-[18px] leading-[1.5] text-text">{W.card.leave}</p>
          <div className="mt-5">
            <a href={`/${school}/leave`} className={LINK}>
              {W.card.seeLeave}
            </a>
          </div>
        </>
      );
    case "lesson":
      return <LessonBody entry={e} />;
    case "meeting":
      return <MeetingBody school={school} entry={e} />;
    case "school":
      return (
        <>
          <p className="text-[18px] leading-[1.5] text-text">{e.detail}</p>
          {e.marksDueOn ? <p className="mt-1 text-[18px] leading-[1.5] text-text">{W.card.marksDue(dateWords(e.marksDueOn))}</p> : null}
          <div className="mt-5">
            <a href={`/${school}/calendar?tab=school`} className={LINK}>
              {W.card.seeSchool}
            </a>
          </div>
        </>
      );
  }
}

/** A lesson's card: its period, its room, and whose it is. */
function LessonBody({ entry: e }: { entry: Extract<CalendarEntry, { kind: "lesson" }> }) {
  const L = W.card.lesson;
  const line = "text-[18px] leading-[1.5] text-text";
  return (
    <>
      <p className={line}>{L.period(e.period, e.times)}</p>
      {e.room ? <p className={line}>{L.room(e.room)}</p> : null}
      {e.role === "cover" && e.coverKind ? (
        <p className={`mt-3 ${line}`}>{L.cover(e.teacher ?? "", e.coverKind)}</p>
      ) : e.away ? (
        <>
          <p className={`mt-3 text-[15px] font-medium text-primary-hover`}>{L.away}</p>
          <p className={line}>{e.coveredBy ? L.coveredBy(e.coveredBy.name, e.coveredBy.kind) : L.notCovered}</p>
        </>
      ) : e.coveredBy ? (
        <p className={`mt-3 ${line}`}>{L.coveredBy(e.coveredBy.name, e.coveredBy.kind)}</p>
      ) : (
        <p className={`mt-3 ${line}`}>{L.yours}</p>
      )}
    </>
  );
}

/** A meeting or class's card: when, Join, where, what it says, who, and the organiser's own buttons. */
function MeetingBody({ school, entry: e }: { school: string; entry: Extract<CalendarEntry, { kind: "meeting" }> }) {
  const M = W.card.meeting;
  const line = "text-[18px] leading-[1.5] text-text";
  return (
    <>
      {e.cancelled ? <p className="text-[15px] font-medium text-primary-hover">{e.cancelled === "day" ? M.cancelledDay : M.cancelledAll}</p> : null}
      <p className={line}>{e.repeat}.</p>
      {e.place ? <p className={line}>{M.place(e.place)}</p> : null}
      <p className={line}>{e.mine ? M.yours : M.from(e.organiser)}</p>
      {e.mine && e.invited.length > 0 ? <p className={line}>{M.invited(e.invited.join(", "))}</p> : null}
      {e.mine && e.cantCome.length > 0 && !e.cancelled ? <p className={`mt-3 ${line}`}>{M.whoCant(e.cantCome)}</p> : null}
      {e.note ? <p className="mt-3 whitespace-pre-line text-[18px] leading-[1.55] text-text">{e.note}</p> : null}
      {e.closedWhy && !e.cancelled ? <p className="mt-3 text-[15px] leading-[1.5] text-muted">{M.closed(e.closedWhy, e.mine)}</p> : null}
      {e.over && !e.cancelled ? <p className="mt-3 text-[15px] leading-[1.5] text-muted">{M.over}</p> : null}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        {e.mine ? (
          <MeetingActions school={school} meetingId={e.meetingId} day={e.day} weekly={e.weekly} canChange={e.canChange} canCancelDay={e.canCancelDay} />
        ) : (
          <MeetingAnswer school={school} meetingId={e.meetingId} day={e.day} organiser={e.organiser} cantCome={e.iCantCome} canAnswer={e.canAnswer} />
        )}
        {e.link && e.join && !e.cancelled && !e.over ? (
          <a href={e.link} target="_blank" rel="noopener noreferrer" className={`${ACTION} ${FOCUS}`}>
            {e.join}
          </a>
        ) : null}
      </div>
    </>
  );
}

export default function EntryButton({ school, entry, look }: { school: string; entry: CalendarEntry; look: "week" | "month" }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ids = useId();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={look === "month" ? shortWords(entry) : undefined}
        aria-haspopup="dialog"
        className={`block w-full min-h-[44px] cursor-pointer break-words rounded-md px-2 py-1.5 text-left transition-[filter] duration-150 hover:brightness-[0.97] ${tone(entry)} ${FOCUS}`}
      >
        {look === "month" ? (
          <span className={`line-clamp-2 block text-[15px] leading-[1.35] ${entry.kind === "meeting" && entry.cancelled ? "line-through" : ""}`}>{shortWords(entry)}</span>
        ) : (
          <>
            <span className="block text-[15px] leading-[1.35] text-muted">{entry.label}</span>
            <span className={`line-clamp-2 block text-[15px] font-medium leading-[1.35] ${entry.kind === "meeting" && entry.cancelled ? "line-through" : ""}`}>{entry.what}</span>
            {entry.kind === "meeting" && entry.cantCome.length > 0 && !entry.cancelled ? (
              <span className="block text-[15px] leading-[1.35] text-muted">{W.cantCount(entry.cantCome.length)}</span>
            ) : null}
            {entry.kind === "lesson" && entry.coveredBy ? <span className="block text-[15px] leading-[1.35] text-muted">{W.coveredBy(entry.coveredBy.name)}</span> : null}
            {entry.kind === "lesson" && entry.role === "cover" && entry.teacher ? <span className="block text-[15px] leading-[1.35] text-muted">{W.coverFor(entry.teacher)}</span> : null}
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`${ids}-title`}
        onClose={() => setOpen(false)}
        className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-md bg-bg p-6 text-text shadow-[0_12px_32px_rgba(42,21,24,0.14)] backdrop:bg-text/40"
      >
        {open ? (
          <>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[15px] leading-[1.5] text-muted">{entry.label}</p>
                <h2 id={`${ids}-title`} className="mt-1 text-[22px] font-medium leading-[1.3] break-words">
                  {entry.what}
                </h2>
                <p className="mt-1 text-[15px] leading-[1.5] text-muted">{entry.when}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center rounded-lg px-3 text-[15px] font-medium text-primary hover:bg-text/[0.06] hover:text-primary-hover ${FOCUS}`}
              >
                {W.card.close}
              </button>
            </div>
            <div className="mt-4">
              <CardBody school={school} entry={entry} />
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
