"use client";

/**
 * "Correct" beside a child's recorded last day (#1871; docs/leaving.md,
 * "Correcting a child's last day"), for whoever records the leaving. It opens
 * a box with the day and a reason: first what was already printed, marked in
 * UDISE+ or emailed, which stays as it is, then, for the typed day, what moves
 * with it and what can't come back, as the database works it out without
 * saving (previewLastDay()). A day the school can't use is refused there with
 * the same words as on Save, and holds Save. A list that could not be read
 * does not: "Try again" reads it once more.
 *
 * Whatever could not be given back never stops the correction, so it is named
 * once more after Save, until "Done". When Rahat couldn't list it, the box says
 * where to look instead.
 */

import { useEffect, useState } from "react";
import { correctLastDay, previewLastDay } from "@/app/actions/leaving";
import Button from "@/components/ui/Button";
import { LEAVING_DAYS_AHEAD, LEAVING_REASON_MAX } from "@/lib/admissions/leaving";
import { addDays } from "@/lib/calendar/days";
import { COULDNT_REACH } from "@/lib/documents/words";
import { changeLines, familySees, type AlreadyDone, type LastDayChange } from "@/lib/leaving/correct-last-day";
import { dayWithWeekday } from "@/lib/school/dates";
import { isIsoDay } from "@/lib/timetable/cover-day";
import { TextButton } from "../../admin/ui/buttons";
import { TextField, WIDTH } from "../../admin/ui/fields";
import { LEAVING_COPY, listNotRead } from "./copy";

const w = LEAVING_COPY.correct;
const ALERT = "rounded-md bg-error px-4 py-3 text-[15px] text-on-error";
/** How long typing must pause before the list is read again. */
const PAUSE_MS = 400;

type Preview = { day: string; change: LastDayChange } | { day: string; error: string } | null;

export default function CorrectLastDay({
  school,
  studentId,
  first,
  recorded,
  today,
  familyDays,
  alreadyDone,
}: {
  school: string;
  studentId: string;
  first: string;
  /** The last day that stands, as the page read it (yyyy-mm-dd). */
  recorded: string;
  /** Today in India, from the server. */
  today: string;
  /** The school's days after a last day that a family still reads their child. */
  familyDays: number;
  /** What was already printed, marked in UDISE+ or emailed (alreadyDone()). */
  alreadyDone: AlreadyDone;
}) {
  const [open, setOpen] = useState(false);
  const [lastDay, setLastDay] = useState(recorded);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview>(null);
  // Counts the "Try again" presses after a list that could not be read.
  const [tries, setTries] = useState(0);
  // After Save: what could not be given back, or null when Rahat couldn't list it.
  const [saved, setSaved] = useState<{ day: string; notBack: LastDayChange | null } | null>(null);

  const wanted = open && !saved && lastDay !== recorded && isIsoDay(lastDay) ? lastDay : null;
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    const timer = setTimeout(() => {
      void previewLastDay(school, { studentId, from: recorded, lastDay: wanted })
        .catch(() => null)
        .then((r) => {
          if (gone) return;
          setPreview(r?.ok ? { day: wanted, change: r.change } : { day: wanted, error: r ? r.error : COULDNT_REACH });
        });
    }, PAUSE_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [school, studentId, recorded, wanted, tries]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await correctLastDay(school, { studentId, from: recorded, lastDay, why }).catch(() => null);
    if (done?.ok) {
      if (done.change === null || done.change.missing.length > 0) {
        setSaved({ day: lastDay, notBack: done.change ? { changes: [], missing: done.change.missing } : null });
        setBusy(false);
        return;
      }
      // A plain reload, as Record leaving does: Next.js 15.5 can keep a page's old content after a server action's refresh (#252).
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(done ? done.error : COULDNT_REACH);
  }

  function close() {
    setOpen(false);
    setLastDay(recorded);
    setWhy("");
    setError(null);
    setPreview(null);
  }

  if (saved) {
    return (
      <div role="status" className="mt-3 flex max-w-[44rem] flex-col gap-3 rounded-md border border-edge bg-bg p-4">
        <p className="text-[15px] font-medium text-text">{w.saved(dayWithWeekday(saved.day) ?? saved.day)}</p>
        {saved.notBack ? <Lines lines={changeLines(saved.notBack)} /> : <p className="text-[15px] leading-[1.5] text-text">{w.notListed(first)}</p>}
        <div>
          <Button type="button" onClick={() => window.location.reload()}>
            {w.done}
          </Button>
        </div>
      </div>
    );
  }
  if (!open) {
    return (
      <div className="mt-2">
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          {w.open}
        </Button>
      </div>
    );
  }
  const shown = wanted && preview?.day === wanted ? preview : null;
  const notRead = shown && "error" in shown ? listNotRead(shown.error) : null;
  return (
    <form noValidate onSubmit={(e) => void save(e)} className="mt-3 flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
      <p className="text-[15px] leading-[1.5] text-muted">{w.intro(first)}</p>
      {alreadyDone.lines.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-[15px] font-medium text-text">{w.already}</p>
          <ul className="divide-y divide-border rounded-md border border-border bg-sheet">
            {alreadyDone.lines.map((line) => (
              <li key={line} className="px-4 py-2 text-[15px] text-text">
                {line}
              </li>
            ))}
          </ul>
          {alreadyDone.certificate ? <p className="text-[15px] leading-[1.5] text-muted">{w.printAgain}</p> : null}
          {alreadyDone.signing ? <p className="text-[15px] leading-[1.5] text-muted">{w.signing}</p> : null}
        </div>
      ) : null}
      <TextField
        id="correct-last-day"
        type="date"
        label={w.lastDay}
        value={lastDay}
        max={addDays(today, LEAVING_DAYS_AHEAD)}
        onChange={(e) => {
          setLastDay(e.target.value);
          setError(null);
        }}
        after={dayWithWeekday(lastDay)}
        readOnly={busy}
        width={WIDTH.date}
      />
      {wanted ? (
        !shown ? (
          <p role="status" className="text-[15px] text-muted">
            {w.reading}
          </p>
        ) : notRead ? (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <p className="text-[15px] text-text">{notRead}</p>
            <TextButton
              type="button"
              disabled={busy}
              onClick={() => {
                setPreview(null);
                setTries((n) => n + 1);
              }}
            >
              {w.retry}
            </TextButton>
          </div>
        ) : "error" in shown ? (
          <p role="alert" className="text-[15px] text-text">
            {shown.error}
          </p>
        ) : (
          <div aria-live="polite" className="flex flex-col gap-2">
            <p className="text-[15px] font-medium text-text">{w.heading(dayWithWeekday(wanted) ?? wanted, first)}</p>
            <Lines lines={changeLines(shown.change)} />
            <p className="text-[15px] leading-[1.5] text-muted">{familySees(first, wanted, familyDays, today)}</p>
          </div>
        )
      ) : null}
      <TextField
        id="correct-last-day-why"
        label={w.why}
        hint={w.whyHint}
        value={why}
        maxLength={LEAVING_REASON_MAX}
        onChange={(e) => {
          setWhy(e.target.value);
          setError(null);
        }}
        readOnly={busy}
        width={WIDTH.wide}
      />
      {error ? (
        <p role="alert" className={ALERT}>
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy} disabled={why.trim() === "" || lastDay === "" || lastDay === recorded || (shown !== null && "error" in shown && !notRead)}>
          {busy ? w.saving : w.save}
        </Button>
        <TextButton type="button" disabled={busy} onClick={close}>
          {w.cancel}
        </TextButton>
      </div>
    </form>
  );
}

function Lines({ lines }: { lines: { what: string; then: string }[] }) {
  if (lines.length === 0) return null;
  return (
    <ul className="divide-y divide-border rounded-md border border-border bg-sheet">
      {lines.map((line) => (
        <li key={line.what + line.then} className="px-4 py-2">
          <p className="text-[15px] text-text">{line.what}</p>
          <p className="text-[15px] text-muted">{line.then}</p>
        </li>
      ))}
    </ul>
  );
}
