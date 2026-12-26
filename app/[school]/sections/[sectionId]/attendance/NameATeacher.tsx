"use client";

/**
 * "Name a teacher for a day", on a Section's class attendance page, for its
 * Class teacher and for the admin (audit F-046; lib/attendance/naming.ts).
 * A colleague and a day (today or one of the next fourteen) go to the
 * database's name_register_teacher(), which decides and answers in words
 * when it refuses; the names still to come are listed beneath with "Remove",
 * which asks first (components/app/ConfirmDelete.tsx). Naming again for the same day replaces
 * the name. The named teacher finds the attendance in their Waiting for you
 * that day (lib/waiting/register-item.ts). The Name button and each row's
 * Remove save on their own (lib/attendance/naming-box.ts; #1252).
 *
 * After a save has answered, the page is nudged until the list of names
 * arrives, because the redraw can get stuck in Next.js 15.5 (#252): the name
 * was kept and "is named for" showed, but the list kept saying "Nobody is
 * named for a day yet." until a reload (3 presses in 14 on a local production
 * build, 9 December 2026). It waits for the list rather than a transition,
 * so no button shares a "saving" state with another (#1252). Remove the
 * nudge with the move to Next.js 16 (#252).
 */

import { useEffect, useId, useReducer, useState } from "react";
import { nameRegisterTeacher } from "@/app/actions/attendance-naming";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";
import { FormMessage, SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { NAMING_WORDS as W, canTakeNameAway, type ClassTeacherSpan, type Naming } from "@/lib/attendance/naming";
import { initialNameBox, nameBoxReducer, nameButtonSaving, removeButtonSaving } from "@/lib/attendance/naming-box";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";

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
  /** The first day offered: today, or the session's first day when it has not begun. */
  firstDay: string;
  /** The last day offered: two weeks ahead, the session's last day, or the end of the Class teacher's own time as one, whichever comes first (offeredDays). */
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
  const [box, dispatch] = useReducer(nameBoxReducer, initialNameBox);
  // A save has answered and the list it changed has not arrived yet (#252).
  const [awaitingList, setAwaitingList] = useState(false);
  useEffect(() => setAwaitingList(false), [namings]);
  useRedrawNudge(awaitingList, awaitingList);
  const canName = colleagues.length > 0 && firstDay <= lastDay;

  // A call that could not reach Rahat at all (the connection dropped) is a plain failure, not a broken page.
  const reachFailed = () => ({ ok: false as const, error: W.refusals.tryAgain });

  async function name() {
    if (!teacher || !day) {
      dispatch({ type: "name-refused", text: W.refusals.badChoice });
      return;
    }
    const chosen = colleagues.find((c) => c.staffId === teacher);
    dispatch({ type: "name-started" });
    // Drawn before the save answers, so each save starts a nudge of its own.
    setAwaitingList(false);
    const r = await nameRegisterTeacher(slug, { sectionId, day, staffId: teacher }).catch(reachFailed);
    if (!r.ok) {
      dispatch({ type: "name-failed", text: r.error });
      return;
    }
    setAwaitingList(true);
    dispatch({ type: "name-succeeded", text: W.done(chosen?.name ?? "", day) });
    setTeacher("");
  }

  async function takeAway(n: Naming) {
    dispatch({ type: "remove-started", day: n.day });
    setAwaitingList(false);
    const r = await nameRegisterTeacher(slug, { sectionId, day: n.day, staffId: null }).catch(reachFailed);
    if (!r.ok) {
      dispatch({ type: "remove-failed", day: n.day, text: r.error });
      return;
    }
    setAwaitingList(true);
    dispatch({ type: "remove-succeeded", day: n.day, text: W.takenAway(n.day) });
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
            void name();
          }}
        >
          <div className="flex flex-wrap items-end gap-4">
            <SelectField
              id={`${id}-teacher`}
              label={W.teacher}
              value={teacher}
              onChange={(e) => {
                setTeacher(e.target.value);
                dispatch({ type: "choice-changed" });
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
                dispatch({ type: "choice-changed" });
              }}
              required
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={nameButtonSaving(box)}>
              {nameButtonSaving(box) ? W.pending : W.submit}
            </PrimaryButton>
            <FormMessage error={box.error} done={box.done} />
          </div>
        </form>
      )}

      <h3 className="mt-8 font-heading font-semibold text-text text-[20px] leading-[1.25]">{W.listHeading}</h3>
      <div className="mt-2">
        <FormMessage error={null} done={box.removed} />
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
                <ConfirmDelete
                  label={W.takeAwayLabel}
                  ariaLabel={W.takeAway(n.staffName)}
                  what={W.takeAwayWhat(n.staffName, n.day)}
                  verb="remove"
                  pendingLabel={W.pending}
                  pending={removeButtonSaving(box, n.day)}
                  error={box.removeError?.day === n.day ? box.removeError.text : null}
                  onConfirm={() => void takeAway(n)}
                  onCancel={() => dispatch({ type: "remove-cancelled" })}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
