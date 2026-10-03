"use client";

/**
 * The register itself: one row per child in roll-number order, four buttons
 * per child, each tap saved at once (the owner's rule for daily work, part 10
 * "How changes are saved"). There is deliberately no "mark everyone present":
 * a teacher calls each child's name (the owner, 1 October 2026).
 *
 * A tap shows at once and is undone, with the reason beside the child, if the
 * save is refused: the register never shows a mark Rahat does not hold. A
 * note is saved on its own, so a tap never wipes it (#99).
 *
 * KEEPING THE KEYBOARD'S PLACE (#121). A button that is saving ignores
 * presses (aria-disabled) instead of being disabled, which would throw the
 * focus to the top of the page; closing a note sends the focus back to the
 * button that opened it.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { markAttendance, saveAttendanceNote } from "@/app/actions/attendance";
import {
  ATTENDANCE_STATUSES,
  countDay,
  longDay,
  namesList,
  type AttendanceStatus,
} from "@/lib/attendance/register";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { ATTENDANCE_COPY as COPY } from "./copy";

export type RegisterRow = {
  studentId: string;
  name: string;
  rollNo: string | null;
  status: AttendanceStatus | null;
  note: string | null;
  /** Who last set the mark, and when; null for a mark nobody signed in made. */
  markedBy: string | null;
  markedAt: string | null;
};

type Props = {
  slug: string;
  sectionId: string;
  sectionLabel: string;
  day: string;
  /** The signed-in teacher, shown as the marker of what they tap. */
  myName: string;
  rows: RegisterRow[];
};

export default function AttendanceRegister({ slug, sectionId, sectionLabel, day, myName, rows: initial }: Props) {
  const [rows, setRows] = useState(initial);

  function update(studentId: string, change: Partial<RegisterRow>) {
    setRows((rs) => rs.map((r) => (r.studentId === studentId ? { ...r, ...change } : r)));
  }

  const counts = countDay(rows.map((r) => r.status));
  // The people who took this day, earliest first.
  const markers = [...rows]
    .filter((r) => r.markedBy && r.markedAt)
    .sort((a, b) => (a.markedAt! < b.markedAt! ? -1 : 1))
    .map((r) => r.markedBy!)
    .filter((name, i, all) => all.indexOf(name) === i);

  return (
    <div className="mt-10">
      <h2 className="font-heading font-semibold text-text text-[22px] md:text-[24px]">{longDay(day)}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-text text-[16px]">{COPY.noChildren(sectionLabel)}</p>
      ) : (
        <>
          <p role="status" aria-live="polite" className="mt-2 text-text text-[16px] tabular-nums">
            {COPY.counts(counts)}
          </p>
          {/* A mark nobody signed in made (the Rahat team's, or one from
              before Rahat recorded who marked) names nobody; it is not
              "nobody has marked". */}
          {markers.length > 0 ? (
            <p className="mt-1 text-muted text-[15px]">{COPY.takenBy(namesList(markers))}</p>
          ) : counts.notMarked === counts.total ? (
            <p className="mt-1 text-muted text-[15px]">{COPY.notTakenYet}</p>
          ) : null}

          <ol className="mt-6 divide-y divide-border border border-border rounded-md bg-bg">
            {rows.map((row) => (
              <Row key={row.studentId} row={row} slug={slug} sectionId={sectionId} day={day} myName={myName} onChange={update} />
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

function Row({
  row,
  slug,
  sectionId,
  day,
  myName,
  onChange,
}: {
  row: RegisterRow;
  slug: string;
  sectionId: string;
  day: string;
  myName: string;
  onChange: (studentId: string, change: Partial<RegisterRow>) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function mark(next: AttendanceStatus) {
    if (pending || next === row.status) return;
    const before = { status: row.status, markedBy: row.markedBy, markedAt: row.markedAt };
    setError(null);
    onChange(row.studentId, { status: next, markedBy: myName || null, markedAt: new Date().toISOString() });
    startTransition(async () => {
      const result = await markAttendance(slug, { sectionId, studentId: row.studentId, day, status: next });
      if (!result.ok) {
        onChange(row.studentId, before);
        setError(result.error);
      }
    });
  }

  // On a wide screen the buttons sit close beside the name, not at the far
  // edge: a teacher's eye goes from the name straight to its row's buttons.
  return (
    <li className="px-4 py-3 lg:px-5 grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 gap-y-2 lg:grid-cols-[3.5rem_minmax(14rem,26rem)_auto] lg:items-center">
      <span className="text-muted text-[15px] tabular-nums pt-0.5 lg:pt-0">{row.rollNo ?? COPY.noRoll}</span>
      <div className="min-w-0">
        <Note row={row} slug={slug} sectionId={sectionId} day={day} onChange={onChange} />
        {error ? (
          <p role="alert" className="mt-1 text-[14px] text-primary-hover">
            {error}
          </p>
        ) : null}
      </div>
      <div
        role="group"
        aria-label={COPY.statusGroup(row.name)}
        className="col-span-2 lg:col-span-1 flex flex-wrap gap-1.5"
      >
        {ATTENDANCE_STATUSES.map((status) => {
          const on = row.status === status;
          return (
            <button
              key={status}
              type="button"
              aria-pressed={on}
              aria-disabled={pending || undefined}
              onClick={() => mark(status)}
              className={`min-h-[44px] min-w-[52px] px-3 rounded-md border text-[15px] font-medium transition-colors cursor-pointer aria-disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                on ? onStyle(status) : "bg-bg text-text border-muted/60 hover:border-muted"
              }`}
            >
              <span className="sm:hidden" aria-hidden="true">
                {COPY.shortStatuses[status]}
              </span>
              <span className="hidden sm:inline">{COPY.statuses[status]}</span>
              <span className="sr-only sm:hidden">{COPY.statuses[status]}</span>
            </button>
          );
        })}
      </div>
    </li>
  );
}

/** Present is the quiet default; an absence or a leave stands out, as on the
 * parents' register (app/parent/AttendanceSection.tsx). */
function onStyle(status: AttendanceStatus): string {
  switch (status) {
    case "present":
      return "bg-text text-bg border-text";
    case "absent":
      return "bg-primary text-on-primary border-primary";
    default:
      return "bg-bg text-primary-hover border-primary border-2";
  }
}

function Note({
  row,
  slug,
  sectionId,
  day,
  onChange,
}: {
  row: RegisterRow;
  slug: string;
  sectionId: string;
  day: string;
  onChange: (studentId: string, change: Partial<RegisterRow>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(row.note ?? "");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);

  // Into the box when it opens; back to the button that opened it when it closes.
  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) toggle.current?.focus();
    wasOpen.current = open;
  }, [open]);

  // A note sits beside a mark; there is nothing to note before the child is
  // marked. The way in sits on the name's line, so the row does not grow when
  // a child is marked and the next child's buttons stay where they were.
  const canNote = row.status !== null || row.note !== null;

  const fieldId = `note-${row.studentId}`;

  function save() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await saveAttendanceNote(slug, { sectionId, studentId: row.studentId, day, note: draft });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const note = draft.trim().replace(/\s+/g, " ");
      onChange(row.studentId, { note: note === "" ? null : note });
      setDone(note === "" ? COPY.note.cleared : COPY.note.saved);
      setOpen(false);
    });
  }

  const nameLine = (
    <div className="flex flex-wrap items-center gap-x-3 min-h-[36px]">
      <p className="text-text text-[16px] font-medium">{row.name}</p>
      {canNote && !open ? (
        <TextButton
          ref={toggle}
          type="button"
          onClick={() => {
            setDraft(row.note ?? "");
            setDone(null);
            setOpen(true);
          }}
          className="text-[14px] min-h-[36px]"
        >
          {row.note ? COPY.note.edit : COPY.note.add}
        </TextButton>
      ) : null}
      {done && !open ? (
        <span role="status" className="text-muted text-[14px]">
          {done}
        </span>
      ) : null}
    </div>
  );

  if (!open) {
    return (
      <>
        {nameLine}
        {row.note ? <p className="text-muted text-[15px]">{row.note}</p> : null}
      </>
    );
  }

  return (
    <>
      {nameLine}
      <form
        className="mt-2 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label htmlFor={fieldId} className="sr-only">
          {COPY.note.label(row.name)}
        </label>
        <input
          ref={input}
          id={fieldId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={500}
          placeholder={COPY.note.placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          className={`min-h-[44px] w-full max-w-[28rem] rounded-md border bg-bg px-3 text-[16px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
            error ? "border-primary-hover" : "border-muted/75"
          }`}
        />
        <PrimaryButton type="submit" busy={pending}>
          {pending ? COPY.note.saving : COPY.note.save}
        </PrimaryButton>
        <TextButton type="button" onClick={() => setOpen(false)}>
          {COPY.note.cancel}
        </TextButton>
        {error ? (
          <p id={`${fieldId}-error`} role="alert" className="w-full text-[14px] text-primary-hover">
            {error}
          </p>
        ) : null}
      </form>
    </>
  );
}
