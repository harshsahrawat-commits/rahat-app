"use client";

/**
 * "Name a teacher for a day", on a Section's class attendance page, for its
 * Class teacher and for the admin (audit F-046; lib/attendance/naming.ts).
 * A colleague and a day (today or one of the next fourteen) go to the
 * database's name_register_teacher(), which decides and answers in words
 * when it refuses; the names still to come are listed beneath with "Take the
 * name away" (a two-step, like every removal). Naming again for the same day
 * replaces the name. The named teacher finds the attendance in their Waiting
 * for you that day (lib/waiting/register-item.ts).
 */

import { useId, useState, useTransition } from "react";
import { nameRegisterTeacher } from "@/app/actions/attendance-naming";
import { ConfirmRemove, PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { NAMING_WORDS as W, canTakeNameAway, type ClassTeacherSpan, type Naming } from "@/lib/attendance/naming";

export type Colleague = { staffId: string; name: string };

export default function NameATeacher({
  slug,
  sectionId,
  label,
  today,
  firstDay,
  lastDay,
  colleagues,
  namings,
  classTeacherSpans,
  iAmAdmin,
}: {
  slug: string;
  sectionId: string;
  label: string;
  today: string;
  /** The first day a name may be given for: today, or the session's first day when it has not begun. */
  firstDay: string;
  /** The last day a name may be given for: two weeks ahead, or the session's last day. */
  lastDay: string;
  colleagues: Colleague[];
  namings: Naming[];
  /** When the person is this Section's Class teacher: the database decides who may take a name away by the day named for. */
  classTeacherSpans: ClassTeacherSpan[];
  iAmAdmin: boolean;
}) {
  const id = useId();
  const [teacher, setTeacher] = useState("");
  const [day, setDay] = useState(firstDay);
  const [pending, start] = useTransition();
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [removed, setRemoved] = useState<string | null>(null);
  // The failure belongs to the one day whose name did not go, so no other row shows it.
  const [removeError, setRemoveError] = useState<{ day: string; text: string } | null>(null);
  const canName = colleagues.length > 0 && firstDay <= lastDay;

  function name() {
    if (!teacher || !day) {
      setError(W.refusals.badChoice);
      return;
    }
    const chosen = colleagues.find((c) => c.staffId === teacher);
    setError(null);
    setDone(null);
    setRemoved(null);
    start(async () => {
      const r = await nameRegisterTeacher(slug, { sectionId, day, staffId: teacher });
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setDone(W.done(chosen?.name ?? "", day));
      setTeacher("");
    });
  }

  function takeAway(n: Naming) {
    const key = `${n.day}`;
    setRemoving(key);
    setRemoveError(null);
    setRemoved(null);
    setDone(null);
    setError(null);
    start(async () => {
      const r = await nameRegisterTeacher(slug, { sectionId, day: n.day, staffId: null });
      setRemoving(null);
      if (!r.ok) {
        setRemoveError({ day: n.day, text: r.error });
        return;
      }
      setRemoved(W.takenAway(n.day));
    });
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="mt-12">
      <h2 id={`${id}-heading`} className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {W.heading}
      </h2>
      <p className="mt-2 max-w-[60ch] text-muted text-[15px] leading-[1.55]">{W.hint(label)}</p>

      {!canName ? (
        <p className="mt-4 text-text text-[18px]">{firstDay > lastDay ? (firstDay > today ? W.notBegun(firstDay) : W.noDaysLeft) : W.noColleagues}</p>
      ) : (
        <form
          className="mt-4 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            name();
          }}
        >
          <div className="flex flex-wrap items-end gap-4">
            <SelectField
              id={`${id}-teacher`}
              label={W.teacher}
              value={teacher}
              onChange={(e) => {
                setTeacher(e.target.value);
                setDone(null);
              }}
            >
              <option value="">{W.chooseTeacher}</option>
              {colleagues.map((c) => (
                <option key={c.staffId} value={c.staffId}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <TextField
              id={`${id}-day`}
              type="date"
              label={W.day}
              value={day}
              min={firstDay}
              max={lastDay}
              width={WIDTH.date}
              onChange={(e) => {
                setDay(e.target.value);
                setDone(null);
              }}
              required
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={pending}>
              {pending && removing === null ? W.pending : W.submit}
            </PrimaryButton>
            <FormMessage error={error} done={done} />
          </div>
        </form>
      )}

      <h3 className="mt-8 font-heading font-semibold text-text text-[20px] leading-[1.25]">{W.listHeading}</h3>
      <div className="mt-2">
        <FormMessage error={null} done={removed} />
      </div>
      {namings.length === 0 ? (
        <p className="mt-2 text-muted text-[15px]">{W.none}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-surface">
          {namings.map((n) => (
            <li key={n.day} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2">
              <p className="text-text text-[16px]">
                {W.line(n.staffName, n.day)}
                <span className="text-muted text-[15px]">
                  {" · "}
                  {W.namedBy(n.namedByName)}
                </span>
              </p>
              {canTakeNameAway(n, { classTeacherSpans, iAmAdmin }) ? (
                <ConfirmRemove
                  label={W.takeAwayLabel}
                  ariaLabel={W.takeAway(n.staffName)}
                  question={W.takeAway(n.staffName) + "?"}
                  confirmLabel={W.takeAwayLabel}
                  pendingLabel={W.pending}
                  cancelLabel="Cancel"
                  pending={pending && removing === n.day}
                  error={removeError?.day === n.day ? removeError.text : null}
                  onConfirm={() => takeAway(n)}
                  onCancel={() => setRemoveError(null)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
