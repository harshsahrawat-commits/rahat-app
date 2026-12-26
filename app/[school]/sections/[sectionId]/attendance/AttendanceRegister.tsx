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
 *
 * SPEAKING IT (voice V5). Where the server can hear and SPEAK_ATTENDANCE is on,
 * "Speak the register" sits above the rows, and a spoken status is saved
 * through the same `save` a tap uses. One child's saves run one after
 * another, so "Riya absent, no, present" reaches the database in the order
 * said. What the database holds for each child is kept apart from what the
 * row shows (`held`): a save refused puts the row back to it, only if nothing
 * changed the row since; a status it already holds is not saved again; and
 * "undo" reads from it what the child had before a spoken status, never from a
 * row still showing a status on its way.
 *
 * A CHILD ON LEAVE (docs/children-leave.md, "The register"). A child whose
 * family told the school they are away on the day has "Approved leave"
 * ready: the button is outlined on their row, and one button above the rows
 * saves it for every such child not marked yet. A child already marked
 * absent gets "Change today's mark to Approved leave" on their row. Each goes
 * through the same `save` a tap uses; Rahat saves or changes no mark by
 * itself, and a child marked present stays present. On a day the school is
 * closed (a Sunday inside a leave) nothing is offered for a child not marked
 * yet. Both buttons leave the page as they are pressed, so each first sends
 * the keyboard to the child's own Approved leave button (#121).
 */

import { useEffect, useRef, useState, useTransition } from "react";
import { markAttendance, saveAttendanceNote, takeBackAttendanceMark } from "@/app/actions/attendance";
import {
  ATTENDANCE_STATUSES,
  countDay,
  longDay,
  namesList,
  type AttendanceStatus,
} from "@/lib/attendance/register";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { leaveOffer, leaveToSave, namesOnRegister } from "@/lib/children-leave/on-register";
import { COLLECT_WORDS } from "@/lib/early-collection/collect";
import { ATTENDANCE_COPY as COPY } from "./copy";
import SpeakRegister, { type Saved, type Undone } from "./SpeakRegister";

export type RegisterRow = {
  studentId: string;
  name: string;
  rollNo: string | null;
  status: AttendanceStatus | null;
  note: string | null;
  /** Who last set the mark, and when; null for a mark nobody signed in made. */
  markedBy: string | null;
  markedAt: string | null;
  /** The school was told the child is on leave this day (who, never why). */
  onLeave: boolean;
  /** When the office recorded the child collected early this day, at reception (docs/early-collection.md): never who took him. */
  leftEarlyAt: string | null;
};

/** A child's mark as the register holds it: the status and who set it when. */
type Mark = Pick<RegisterRow, "status" | "markedBy" | "markedAt">;

const NO_MARK: Mark = { status: null, markedBy: null, markedAt: null };

type Props = {
  slug: string;
  sectionId: string;
  sectionLabel: string;
  day: string;
  /** Today in India, as the server says it, for "today's mark". */
  today: string;
  /** Whether the school is open for this Section's Class on the day, by its calendar: a closed day offers no leave to save. */
  schoolOpen: boolean;
  /** The signed-in teacher, shown as the marker of what they tap. */
  myName: string;
  rows: RegisterRow[];
  /** The school's id, for the Speak control, where Speak on this page is switched on (SPEAK_ATTENDANCE); null shows no Speak control. */
  voiceSchoolId: string | null;
};

export default function AttendanceRegister({ slug, sectionId, sectionLabel, day, today, schoolOpen, myName, rows: initial, voiceSchoolId }: Props) {
  const [rows, setRows] = useState(initial);
  /** The rows as they stand this moment: a spoken piece can arrive before React draws the last change. */
  const rowsNow = useRef(initial);
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  /** Each child's saves, one after another. */
  const queue = useRef(new Map<string, Promise<unknown>>());
  const inFlight = useRef(new Map<string, number>());
  /** Each child's latest change on screen: a save or undo that ends puts the row to `held` only if it is still the latest. */
  const latest = useRef(new Map<string, number>());
  const changeId = useRef(0);
  /**
   * Each child's mark as the database last confirmed it, apart from what the row shows while saves are on their
   * way. Read and set only inside the child's queue, so each save sees the mark the one before it left.
   */
  const held = useRef(new Map<string, Mark>(initial.map((r) => [r.studentId, { status: r.status, markedBy: r.markedBy, markedAt: r.markedAt }])));

  function update(studentId: string, change: Partial<RegisterRow>) {
    rowsNow.current = rowsNow.current.map((r) => (r.studentId === studentId ? { ...r, ...change } : r));
    setRows(rowsNow.current);
  }

  function setError(studentId: string, error: string | null) {
    setErrors((es) => {
      if (error === null) {
        if (!(studentId in es)) return es;
        const rest = { ...es };
        delete rest[studentId];
        return rest;
      }
      return { ...es, [studentId]: error };
    });
  }

  function showSaving() {
    setSaving(new Set([...inFlight.current].filter(([, n]) => n > 0).map(([id]) => id)));
  }

  /** Runs a child's save after the ones before it, showing the row as saving meanwhile. */
  function run<T>(studentId: string, task: () => Promise<T>): Promise<T> {
    const next = (queue.current.get(studentId) ?? Promise.resolve()).then(task, task);
    queue.current.set(studentId, next.catch(() => undefined));
    inFlight.current.set(studentId, (inFlight.current.get(studentId) ?? 0) + 1);
    showSaving();
    return next.finally(() => {
      inFlight.current.set(studentId, (inFlight.current.get(studentId) ?? 1) - 1);
      showSaving();
    });
  }

  /** Makes a change the child's latest, showing it at once (null leaves the row as it is); the number names it for `settle`. */
  function show(studentId: string, change: Mark | null): number {
    const mine = ++changeId.current;
    latest.current.set(studentId, mine);
    if (change) update(studentId, change);
    return mine;
  }

  /** Once a change has ended, shows the mark the database holds, unless a newer change is on the row. */
  function settle(studentId: string, mine: number) {
    if (latest.current.get(studentId) === mine) update(studentId, held.current.get(studentId) ?? NO_MARK);
  }

  /**
   * Saves a child's status, by a tap or spoken: shown at once, put back with the reason if refused. A status the
   * database already holds for the child is not saved again, as a tap on it is not: saving it would count as a
   * change, and the mark could no longer be taken back. That is decided in the child's queue, from `held`, so a
   * status still on its way, or one being taken back, does not count as held. The answer carries the status the
   * child held just before this save, as the database held it, for "undo".
   */
  function save(studentId: string, status: AttendanceStatus): Promise<Saved> {
    setError(studentId, null);
    const row = rowsNow.current.find((r) => r.studentId === studentId);
    const mark: Mark = { status, markedBy: myName || null, markedAt: new Date().toISOString() };
    // A row already showing the status keeps who marked it until the database answers.
    const mine = show(studentId, row?.status === status ? { status, markedBy: row.markedBy, markedAt: row.markedAt } : mark);
    return run(studentId, async () => {
      const before = held.current.get(studentId)?.status ?? null;
      try {
        if (before === status) return { error: null, markId: null, before };
        const result = await markAttendance(slug, { sectionId, studentId, day, status }).catch(() => ({ ok: false as const, error: COPY.refusals.tryAgain }));
        if (result.ok) {
          held.current.set(studentId, mark);
          setError(studentId, null);
          return { error: null, markId: result.markId, before };
        }
        setError(studentId, result.error);
        return { error: result.error, markId: null, before };
      } finally {
        settle(studentId, mine);
      }
    });
  }

  /**
   * Puts a child back as they were before a spoken status, as Rahat's Undo on a register card does: the earlier
   * status marked again, or the spoken first mark taken back. `guess` is shown at once, as a tap is, while the row
   * still shows the spoken status; a change made since stays in view until the database answers. In the child's
   * queue, once the spoken save has answered, what the child had before comes from the database's side. Refused
   * when the mark was changed since (a tap after it; for a first mark the database checks that too); nothing to
   * do when the spoken status was never saved, and unchanged when the child already had it.
   */
  function restore(studentId: string, spoken: AttendanceStatus, saved: Promise<Saved>, guess: AttendanceStatus | null): Promise<Undone> {
    const onRow = rowsNow.current.find((r) => r.studentId === studentId)?.status ?? null;
    if (onRow === spoken) setError(studentId, null);
    const mine = show(studentId, onRow !== spoken ? null : guess === null ? NO_MARK : { status: guess, markedBy: myName || null, markedAt: new Date().toISOString() });
    return run(studentId, async () => {
      const { error, markId, before } = await saved;
      try {
        // The spoken status never reached the register: the row is back as it was, with nothing to put back.
        if (error) return { outcome: "not_saved" };
        if ((held.current.get(studentId)?.status ?? null) !== spoken) return { outcome: "refused", error: COPY.speak.changedSince };
        // The child already had it: the spoken status changed nothing, so neither does taking it back.
        if (before === spoken) return { outcome: "unchanged" };
        if (before === null) {
          const result = markId === null ? null : await takeBackAttendanceMark(slug, { markId }).catch(() => ({ ok: false as const, error: COPY.refusals.tryAgain }));
          if (result?.ok && result.outcome === "taken_back") {
            held.current.set(studentId, NO_MARK);
            return { outcome: "taken_back" };
          }
          return { outcome: "refused", error: result && !result.ok ? result.error : COPY.speak.changedSince };
        }
        const mark: Mark = { status: before, markedBy: myName || null, markedAt: new Date().toISOString() };
        const result = await markAttendance(slug, { sectionId, studentId, day, status: before }).catch(() => ({ ok: false as const, error: COPY.refusals.tryAgain }));
        if (result.ok) {
          held.current.set(studentId, mark);
          return { outcome: "taken_back" };
        }
        setError(studentId, result.error);
        return { outcome: "refused", error: result.error };
      } finally {
        settle(studentId, mine);
      }
    });
  }

  const counts = countDay(rows.map((r) => r.status));
  // The children on leave and not marked yet: Approved leave is ready for the person to save.
  const toSave = leaveToSave(rows, schoolOpen);
  const toSaveNames = namesList(namesOnRegister(toSave, rows));
  // The people who took this day, earliest first.
  const markers = [...rows]
    .filter((r) => r.markedBy && r.markedAt)
    .sort((a, b) => (a.markedAt! < b.markedAt! ? -1 : 1))
    .map((r) => r.markedBy!)
    .filter((name, i, all) => all.indexOf(name) === i);

  return (
    <div className="mt-10">
      <h2 className="font-heading font-semibold text-text text-[26px]">{longDay(day)}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-text text-[18px]">{COPY.noChildren(sectionLabel)}</p>
      ) : (
        <>
          <p role="status" aria-live="polite" className="mt-2 text-text text-[18px] tabular-nums">
            {COPY.counts(counts)}
          </p>
          {/* A mark nobody signed in made (the Rahat team's, or one from
              before Rahat recorded who marked) names nobody; it is not
              "nobody has marked". */}
          {markers.length > 0 ? (
            <p className="mt-1 text-muted text-[15px]">{counts.notMarked > 0 ? COPY.markedSoFarBy(namesList(markers)) : COPY.takenBy(namesList(markers))}</p>
          ) : counts.notMarked === counts.total ? (
            <p className="mt-1 text-muted text-[15px]">{COPY.notTakenYet}</p>
          ) : null}

          {toSave.length > 0 ? (
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border bg-sheet px-4 py-3 lg:px-5">
              <p className="max-w-[70ch] text-[16px] leading-[1.5] text-text">{COPY.leave.offer(toSaveNames, toSave.length, day === today)}</p>
              <SecondaryButton
                type="button"
                onClick={() => {
                  const children = leaveToSave(rowsNow.current, schoolOpen);
                  // This button goes once they are saved: the keyboard moves to the first child's own button first.
                  if (children[0]) document.getElementById(markButtonId(children[0].studentId, "approved_leave"))?.focus();
                  for (const r of children) void save(r.studentId, "approved_leave");
                }}
              >
                {COPY.leave.save(toSaveNames, toSave.length)}
              </SecondaryButton>
            </div>
          ) : null}

          {voiceSchoolId ? <SpeakRegister schoolId={voiceSchoolId} schoolOpen={schoolOpen} rows={rows} currentRows={() => rowsNow.current} save={save} restore={restore} /> : null}

          <ol className="mt-6 divide-y divide-border border border-border rounded-md bg-bg">
            {rows.map((row) => (
              <Row
                key={row.studentId}
                row={row}
                slug={slug}
                sectionId={sectionId}
                day={day}
                isToday={day === today}
                schoolOpen={schoolOpen}
                saving={saving.has(row.studentId)}
                error={errors[row.studentId] ?? null}
                onMark={(status) => void save(row.studentId, status)}
                onChange={update}
              />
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
  isToday,
  schoolOpen,
  saving,
  error,
  onMark,
  onChange,
}: {
  row: RegisterRow;
  slug: string;
  sectionId: string;
  day: string;
  isToday: boolean;
  schoolOpen: boolean;
  saving: boolean;
  error: string | null;
  onMark: (status: AttendanceStatus) => void;
  onChange: (studentId: string, change: Partial<RegisterRow>) => void;
}) {
  const pending = saving;
  const offer = leaveOffer(row.onLeave, row.status, schoolOpen);

  function mark(next: AttendanceStatus) {
    if (pending || next === row.status) return;
    onMark(next);
  }

  // On a wide screen the buttons sit close beside the name, not at the far
  // edge: a teacher's eye goes from the name straight to its row's buttons.
  return (
    <li className="px-4 py-3 lg:px-5 grid grid-cols-[3rem_minmax(0,1fr)] gap-x-3 gap-y-2 lg:grid-cols-[3.5rem_minmax(14rem,26rem)_auto] lg:items-center">
      <span className="text-muted text-[15px] tabular-nums pt-0.5 lg:pt-0">{row.rollNo ?? COPY.noRoll}</span>
      <div className="min-w-0">
        <Note row={row} slug={slug} sectionId={sectionId} day={day} onChange={onChange} />
        {row.onLeave ? (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-[15px] text-muted">{COPY.leave.told}</p>
            {offer === "change" ? (
              <TextButton
                type="button"
                aria-disabled={pending || undefined}
                onClick={() => {
                  if (pending) return;
                  // This button goes as the mark changes: the keyboard moves to the row's own button first.
                  document.getElementById(markButtonId(row.studentId, "approved_leave"))?.focus();
                  mark("approved_leave");
                }}
                className="text-[15px] min-h-[36px]"
              >
                {COPY.leave.change(isToday)}
              </TextButton>
            ) : null}
          </div>
        ) : null}
        {row.leftEarlyAt ? <p className="mt-0.5 text-[15px] text-muted">{COLLECT_WORDS.leftEarly(row.leftEarlyAt)}</p> : null}
        {error ? (
          <p role="alert" className="mt-1 text-[15px] text-primary-hover">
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
              id={markButtonId(row.studentId, status)}
              type="button"
              aria-pressed={on}
              aria-disabled={pending || undefined}
              onClick={() => mark(status)}
              className={`min-h-[44px] min-w-[52px] px-3 rounded-md border text-[15px] font-medium transition-colors cursor-pointer aria-disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
                on
                  ? onStyle(status)
                  : offer === "save" && status === "approved_leave"
                    ? "bg-bg text-primary-hover border-primary border-dashed hover:border-solid"
                    : "bg-bg text-text border-edge hover:border-muted"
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

/** A child's status button, by its id: where the keyboard goes when a leave button above it is pressed and leaves the page. */
const markButtonId = (studentId: string, status: AttendanceStatus) => `mark-${studentId}-${status}`;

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
      <p className="text-text text-[18px] font-medium">{row.name}</p>
      {canNote && !open ? (
        <TextButton
          ref={toggle}
          type="button"
          onClick={() => {
            setDraft(row.note ?? "");
            setDone(null);
            setOpen(true);
          }}
          className="text-[15px] min-h-[36px]"
        >
          {row.note ? COPY.note.edit : COPY.note.add}
        </TextButton>
      ) : null}
      {done && !open ? (
        <span role="status" className="text-muted text-[15px]">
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
          className={`min-h-[44px] w-full max-w-[28rem] rounded-md border bg-bg px-3 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 ${
            error ? "border-primary-hover" : "border-edge"
          }`}
        />
        <PrimaryButton type="submit" busy={pending}>
          {pending ? COPY.note.saving : COPY.note.save}
        </PrimaryButton>
        <TextButton type="button" onClick={() => setOpen(false)}>
          {COPY.note.cancel}
        </TextButton>
        {error ? (
          <p id={`${fieldId}-error`} role="alert" className="w-full text-[15px] text-primary-hover">
            {error}
          </p>
        ) : null}
      </form>
    </>
  );
}
