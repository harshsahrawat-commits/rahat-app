"use client";

/**
 * "First admission" on a child's record, beside the admission number (#1895,
 * option B): the day the child first joined the school and the Class they
 * joined, as every certificate prints them (#1873). The admin and whoever
 * admits children read it, as they read the child's admissions. Under it,
 * what the school's list import filled in itself (a certificate leaves such a
 * Class empty and asks for such a day to be checked), then each correction
 * made, with who, when, what stood before and why.
 *
 * "Correct", for whoever admits this child, opens the day, the Class and a
 * reason, and first names the certificates it leaves as they are: those
 * printed, those still being signed, and any started and not yet issued.
 * The box is filled when Correct is pressed, from the admission as the page
 * shows it then, so a redraw after a colleague's correction is what it
 * starts from; what Rahat filled in starts empty, so a save never confirms
 * a stand-in day or Class nobody typed. The database decides the rest
 * (correct_first_admission(), migration 20261227140000) and keeps both
 * values; its refusals come back in words. The action revalidates the page,
 * so it redraws with the corrected day (useSetupAction).
 *
 * It is a <div> of the page's details list (<dl>), as the APAAR ID and PEN are.
 */

import { useState } from "react";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { correctFirstAdmission } from "@/app/actions/first-admission";
import { latestFirstDay } from "@/lib/admissions/first-admission";
import { FIRST_ADMISSION_WHY_MAX, FIRST_ADMISSION_WORDS as W } from "@/lib/admissions/first-admission-words";
import { dayWithWeekday } from "@/lib/school/dates";
import type { CertificateLeftAsIs, ClassChoice, FirstAdmissionCorrection, FirstAdmissionView } from "./first-admission-read";

export default function FirstAdmission({
  school,
  studentId,
  first,
  admission,
  corrections,
  canCorrect,
  classes,
  leftAsIs,
  today,
}: {
  school: string;
  studentId: string;
  /** The child's first name, for the box's opening line. */
  first: string;
  admission: FirstAdmissionView | null;
  corrections: FirstAdmissionCorrection[];
  /** Whoever admits this child, while the admission stands: "Correct". */
  canCorrect: boolean;
  /** The school's Classes, for "Class joined"; read only for whoever may correct. */
  classes: ClassChoice[];
  leftAsIs: CertificateLeftAsIs;
  /** Today in India, from the server: the latest day the box offers. */
  today: string;
}) {
  const [open, setOpen] = useState(false);
  // The day and Class the page showed when Correct was pressed, sent as what stood, so a colleague's
  // correction made while the box was open is refused (admission_changed), never laid over.
  const [shown, setShown] = useState<{ day: string; classLevelId: string | null } | null>(null);
  const [day, setDay] = useState("");
  const [classId, setClassId] = useState("");
  const [why, setWhy] = useState("");
  const { pending, error, done, run, setError } = useSetupAction();
  // A child admitted from a coming day keeps that day while only the Class is put right (the database allows it).
  const latest = admission ? latestFirstDay(admission.admittedOn, today) : today;
  // When Rahat filled that day in, the line names it as Rahat's, never asking to keep it as the school's own.
  const comingDay = admission && admission.admittedOn > today ? admission.admittedOn : null;

  const start = () => {
    if (!admission) return;
    setShown({ day: admission.admittedOn, classLevelId: admission.classLevelId });
    setDay(admission.dayFilledIn ? "" : admission.admittedOn);
    setClassId(admission.classFilledIn ? "" : (admission.classLevelId ?? ""));
    setWhy("");
    setError(null);
    setOpen(true);
  };
  const save = () =>
    run(() => correctFirstAdmission(school, { studentId, was: shown!.day, wasClassLevelId: shown!.classLevelId, admittedOn: day, classLevelId: classId, why }), {
      doneMessage: W.done,
      onDone: () => {
        setOpen(false);
        setWhy("");
      },
    });
  const close = () => {
    setOpen(false);
    setWhy("");
    setError(null);
  };

  return (
    // Open, the form takes the whole row of the details grid, so its fields are not squeezed into one column.
    <div className={open ? "col-span-full" : undefined}>
      <dt className="text-muted text-[15px]">{W.label}</dt>
      <dd className="mt-0.5 text-text text-[18px]">{admission ? W.value(admission.admittedOn, admission.classFilledIn ? null : admission.className) : W.none}</dd>
      {admission?.dayFilledIn ? <dd className="mt-0.5 max-w-[40ch] text-muted text-[15px]">{W.dayFilledIn}</dd> : null}
      {admission?.classFilledIn ? <dd className="mt-0.5 max-w-[40ch] text-muted text-[15px]">{W.classFilledIn}</dd> : null}
      {corrections.map((c) => (
        <dd key={c.line} className="mt-0.5 max-w-[40ch] text-muted text-[15px]">
          {c.line}
        </dd>
      ))}
      {admission && canCorrect && !open ? (
        <dd>
          <TextButton type="button" aria-label={`${W.correct} ${W.label}`} onClick={start}>
            {W.correct}
          </TextButton>
        </dd>
      ) : null}
      {!open ? (
        <dd>
          <FormMessage done={done} />
        </dd>
      ) : null}
      {admission && canCorrect && open ? (
        <dd className="mt-2">
          <form
            noValidate
            className="flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <p className="text-[15px] leading-[1.5] text-muted">{W.intro(first)}</p>
            {leftAsIs.printed.length > 0 || leftAsIs.signing.length > 0 ? (
              <div className="flex flex-col gap-2">
                <Certificates heading={W.printed} lines={leftAsIs.printed} />
                <Certificates heading={W.signing} lines={leftAsIs.signing} />
                <p className="text-[15px] leading-[1.5] text-muted">{W.makeAgain}</p>
              </div>
            ) : null}
            <p className="text-[15px] leading-[1.5] text-muted">{W.drafts}</p>
            <TextField
              id="first-admission-day"
              type="date"
              label={W.admittedOn}
              value={day}
              max={latest}
              hint={comingDay ? (admission?.dayFilledIn ? W.comingFilledIn(comingDay) : W.comingDay(comingDay)) : undefined}
              readOnly={pending}
              after={dayWithWeekday(day)}
              width={WIDTH.date}
              onChange={(e) => {
                setDay(e.target.value);
                setError(null);
              }}
            />
            <SelectField
              id="first-admission-class"
              label={W.classJoined}
              value={classId}
              disabled={pending}
              onChange={(e) => {
                setClassId(e.target.value);
                setError(null);
              }}
            >
              <option value="">{W.pickClass}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <TextField
              id="first-admission-why"
              label={W.why}
              hint={W.whyHint}
              value={why}
              maxLength={FIRST_ADMISSION_WHY_MAX}
              readOnly={pending}
              width={WIDTH.wide}
              onChange={(e) => {
                setWhy(e.target.value);
                setError(null);
              }}
            />
            <FormMessage error={error} />
            <div className="flex flex-wrap items-center gap-3">
              <PrimaryButton type="submit" busy={pending} disabled={day === "" || classId === "" || why.trim() === ""}>
                {pending ? W.saving : W.save}
              </PrimaryButton>
              <TextButton type="button" busy={pending} onClick={close}>
                {W.cancel}
              </TextButton>
            </div>
          </form>
        </dd>
      ) : null}
    </div>
  );
}

function Certificates({ heading, lines }: { heading: string; lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <>
      <p className="text-[15px] font-medium text-text">{heading}</p>
      <ul className="divide-y divide-border rounded-md border border-border bg-sheet">
        {lines.map((line) => (
          <li key={line} className="px-4 py-2 text-[15px] text-text">
            {line}
          </li>
        ))}
      </ul>
    </>
  );
}
