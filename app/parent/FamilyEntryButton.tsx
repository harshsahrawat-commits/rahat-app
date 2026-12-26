"use client";

/**
 * One item on the parent's own calendar, and the card it opens (the My
 * calendar plan, pull request 4; the staff side's twin is
 * app/[school]/calendar/EntryButton.tsx). The item is a button with its
 * first line ("4 pm to 5 pm") and its words; in a day of the month it is up
 * to two lines. The card says what it is, when and whose, and carries what
 * the family can do there:
 *   - a meeting or class: how often, the room, who set it up, its note, a
 *     closed day's reason, Join with the service's name, and one
 *     "I can't come" for each child it invites (or "can come after all" once
 *     said), through POST /api/parent/meetings/[meetingId]/answer;
 *   - a notice's deadline: its own button, to the notice;
 *   - a school day: its dates, and the School calendar tab.
 * An answer reads the calendar again (onChanged), so the card shows where
 * it stands.
 */

import { useEffect, useId, useRef, useState } from "react";
import { familyShortWords, type FamilyEntry } from "@/lib/my-calendar/family";
import { joinNames } from "@/lib/notices/parent-items";
import { FAMILY_CALENDAR_WORDS as F, MY_CALENDAR_WORDS as W } from "@/lib/my-calendar/words";
import { ACTION } from "@/components/app/WaitingCard";
import { answerMeeting } from "./parent-api";
import { SCHOOL_CALENDAR_PATH } from "./parent-view";

const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const LINK = `inline-flex min-h-[44px] items-center text-[15px] font-medium text-primary underline underline-offset-4 hover:text-primary-hover ${FOCUS}`;
const QUIET = `inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-edge bg-bg px-4 text-[15px] font-medium text-text hover:border-muted disabled:cursor-default disabled:opacity-60 ${FOCUS}`;

/** An item's look, as on the staff side: the family's own on a pink tint, a school day on white, a closed or cancelled one quieter. */
function tone(e: FamilyEntry): string {
  if (e.kind === "school") return e.closed ? "bg-sheet text-muted border border-border" : "bg-sheet text-text border border-border";
  if (e.kind === "meeting" && e.cancelled) return "bg-bg text-muted border border-dashed border-edge";
  if (e.kind === "meeting") return "bg-primary-tint text-text border-l-4 border-primary";
  return "bg-primary-tint text-text";
}

const struck = (e: FamilyEntry) => (e.kind === "meeting" && e.cancelled ? "line-through" : "");

/** "I can't come" for one child, or taking it back. */
function Answer({ entry, child, onChanged }: { entry: Extract<FamilyEntry, { kind: "meeting" }>; child: { studentId: string; name: string; cantCome: boolean }; onChanged: () => void }) {
  const M = F.card.meeting;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function press() {
    setBusy(true);
    setError(null);
    const result = await answerMeeting(entry.meetingId, child.studentId, entry.day, !child.cantCome);
    setBusy(false);
    if (result.ok) onChanged();
    else setError(result.error);
  }
  return (
    <div className="flex flex-col gap-1">
      {child.cantCome ? <p className="text-[15px] leading-[1.5] text-text">{M.saidCant(child.name, entry.organiser)}</p> : null}
      {entry.canAnswer ? (
        <button type="button" onClick={press} disabled={busy} aria-busy={busy} className={QUIET}>
          {busy ? M.saving : child.cantCome ? M.canCome(child.name) : M.cantCome(child.name)}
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

function MeetingBody({ entry: e, onChanged }: { entry: Extract<FamilyEntry, { kind: "meeting" }>; onChanged: () => void }) {
  const S = W.card.meeting;
  const line = "text-[18px] leading-[1.5] text-text";
  return (
    <>
      {e.cancelled ? <p className="text-[15px] font-medium text-primary-hover">{e.cancelled === "day" ? S.cancelledDay : S.cancelledAll}</p> : null}
      <p className={line}>{e.repeat}.</p>
      {e.place ? <p className={line}>{S.place(e.place)}</p> : null}
      <p className={line}>{S.from(e.organiser)}</p>
      <p className={line}>{F.card.meeting.invited(joinNames(e.children.map((c) => c.name)))}</p>
      {e.note ? <p className="mt-3 whitespace-pre-line text-[18px] leading-[1.55] text-text">{e.note}</p> : null}
      {e.closedWhy && !e.cancelled ? <p className="mt-3 text-[15px] leading-[1.5] text-muted">{S.closed(e.closedWhy, false)}</p> : null}
      {e.over && !e.cancelled ? <p className="mt-3 text-[15px] leading-[1.5] text-muted">{S.over}</p> : null}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-3">
          {e.children.map((c) => (
            <Answer key={c.studentId} entry={e} child={c} onChanged={onChanged} />
          ))}
        </div>
        {e.link && e.join && !e.cancelled && !e.over ? (
          <a href={e.link} target="_blank" rel="noopener noreferrer" className={`${ACTION} ${FOCUS}`}>
            {e.join}
          </a>
        ) : null}
      </div>
    </>
  );
}

function CardBody({ entry: e, onChanged }: { entry: FamilyEntry; onChanged: () => void }) {
  const text = "text-[18px] leading-[1.55] text-text";
  switch (e.kind) {
    case "meeting":
      return <MeetingBody entry={e} onChanged={onChanged} />;
    case "deadline":
      return (
        <>
          <p className={text}>{F.card.deadline}</p>
          {e.detail ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{e.detail}</p> : null}
          <div className="mt-5 flex justify-end">
            <a href={e.href} className={`${ACTION} ${FOCUS}`}>
              {e.action}
            </a>
          </div>
        </>
      );
    case "school":
      return (
        <>
          <p className={text}>{F.card.school}</p>
          <p className="mt-1 text-[15px] leading-[1.5] text-muted">{e.detail}</p>
          <a href={SCHOOL_CALENDAR_PATH} className={`mt-3 ${LINK}`}>
            {F.card.seeSchool}
          </a>
        </>
      );
  }
}

export default function FamilyEntryButton({ entry, look, onChanged }: { entry: FamilyEntry; look: "week" | "month"; onChanged: () => void }) {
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
        title={look === "month" ? familyShortWords(entry) : undefined}
        aria-haspopup="dialog"
        className={`block w-full min-h-[44px] cursor-pointer break-words rounded-md px-2 py-1.5 text-left transition-[filter] duration-150 hover:brightness-[0.97] ${tone(entry)} ${FOCUS}`}
      >
        {look === "month" ? (
          <span className={`line-clamp-2 block text-[15px] leading-[1.35] ${struck(entry)}`}>{familyShortWords(entry)}</span>
        ) : (
          <>
            <span className="block text-[15px] leading-[1.35] text-muted">{entry.label}</span>
            <span className={`line-clamp-2 block text-[15px] font-medium leading-[1.35] ${struck(entry)}`}>{entry.what}</span>
            {entry.whose ? <span className="line-clamp-1 block text-[15px] leading-[1.35] text-muted">{entry.whose}</span> : null}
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
                {entry.whose ? <p className="text-[15px] leading-[1.5] text-muted">{entry.whose}</p> : null}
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
              <CardBody entry={entry} onChanged={onChanged} />
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
