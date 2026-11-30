"use client";

/**
 * Saying who is away (docs/timetable.md, "The Substitution page"): "I can't come
 * today" on a teacher's home page, and "Mark a teacher absent" on the Cover
 * page for whoever arranges cover, when a teacher tells them instead of
 * Rahat. One form for both: the days (today or one of the next 14, for up to
 * 31 days), or some periods of one day, and a reason from a short list,
 * never free text, so no illness is written down.
 *
 * Each press carries its own key, so pressing twice saves one absence
 * (report_absence(), migration 20261115060000); a new key is made once a
 * save works. The database checks everything again: whose cover the person
 * arranges, the dates, and that the teacher is not already away then.
 *
 * Her own day ahead is leave (docs/leave.md, "Leave and absences"): once
 * "I can't come today" starts on a later day, the form asks the kind of
 * leave, whole days or half of one day, and a note, and applies for it
 * (apply_leave(), migration 20261117060000). It goes to whoever approves her
 * leave, and her lessons come up for cover once it is approved. Training and
 * school duty ahead are a kind of leave too ("Duty leave" in Rahat's list),
 * which counts against nothing. "Mark a teacher absent" stays an absence on
 * any day.
 *
 * Her own today is an emergency once the school offers a kind of leave
 * (docs/leave.md, "Same-day emergency leave"; the owner, 20 November 2026):
 * it stays an absence, so cover starts at once, but asks a reason from three
 * (Unwell or medical, Family emergency, Other emergency) and a line of her
 * words, which only whoever approves her leave, the principal and the admin
 * read (report_absence(), migration 20261121090000). Whoever marks a
 * colleague absent today may pass on what the colleague said.
 *
 * Today is worked out again when she presses: a page left open overnight
 * would otherwise send yesterday's today (#909). It is worked out by the
 * server's clock from the moment the page was drawn, so a device set to the
 * wrong date cannot make today a later day or one that has passed (#919).
 */

import { useEffect, useRef, useState } from "react";
import { reportAbsence } from "@/app/actions/cover";
import { applyLeave } from "@/app/actions/leave";
import { firstSeenAt, todayByServerClock } from "@/lib/attendance/register";
import type { Terms } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { absenceFormDays } from "@/lib/leave/form-days";
import { offeredFrom, type MarkableTeacher } from "@/lib/timetable/cover-day";
import { clockInWords } from "@/lib/timetable/times";
import { PrimaryButton } from "../admin/ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "../admin/ui/fields";
import type { LeaveTypeChoice } from "../leave/read";
import { ABSENCE_REASONS, EMERGENCY_REASONS, coverCopy } from "./copy";
import { useCoverAction } from "./voice";

export type FormPeriod = { id: string; name: string; startsAt: string; endsAt: string };

type Props = {
  slug: string;
  terms: Terms;
  /** Today in India when the page was drawn. */
  today: string;
  /** The server's moment when the page was drawn (Date.now()), so a device clock that is wrong cannot move today (#919). */
  drawnAt: number;
  /** The day the form opens on. */
  firstDay: string;
  /** The bell times of that day's session. */
  periods: readonly FormPeriod[];
  /** What the teacher teaches in each period, by day and period id, to show beside the periods of the day chosen. */
  lessonsByDay?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Unique on the page, for the fields' ids. */
  id: string;
} & (
  | {
      mode: "self";
      staffId: string;
      /** Her own last day at the school, if one is set: her absence or leave runs to it and no further (#1124). */
      leftOn: string | null;
      /** The kinds of leave the school offers: a day ahead applies for one of them. With none, a day ahead stays an absence. */
      leaveTypes: readonly LeaveTypeChoice[];
    }
  | {
      mode: "mark";
      /** The teachers whose cover the person arranges, each with her last day if one is set. */
      teachers: readonly MarkableTeacher[];
    }
);

type Half = "whole" | "first" | "second";

function newKey(): string {
  return crypto.randomUUID();
}

export default function AbsenceForm(props: Props) {
  const { slug, terms, firstDay, periods, lessonsByDay, id } = props;
  const [today, setToday] = useState(props.today);
  // The server's moment the page was drawn, and the device's moment it first arrived here: only the time that passes
  // on the device counts (todayByServerClock()). Taken again each time the page is drawn again, as a save does, but
  // not when Back or Forward brings the same drawing back (firstSeenAt()).
  const clock = useRef<{ drawnAt: number; seenAt: number } | null>(null);
  useEffect(() => {
    clock.current = { drawnAt: props.drawnAt, seenAt: firstSeenAt(props.drawnAt, Date.now()) };
  }, [props.drawnAt]);
  const copy = coverCopy(terms);
  const f = copy.form;
  const [teacher, setTeacher] = useState(props.mode === "self" ? props.staffId : "");
  const [from, setFrom] = useState(firstDay);
  const [to, setTo] = useState(firstDay);
  const [length, setLength] = useState<"whole" | "some">("whole");
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [leaveType, setLeaveType] = useState("");
  const [half, setHalf] = useState<Half>("whole");
  const [note, setNote] = useState("");
  const [words, setWords] = useState("");
  const key = useRef<string | null>(null);
  const action = useCoverAction();
  const ahead = copy.cantCome.ahead;
  const emergencyCopy = copy.cantCome.emergency;

  const leaveTypes = props.mode === "self" ? props.leaveTypes : [];
  /** Her own form, at a school that keeps leave. */
  const keepsLeave = props.mode === "self" && leaveTypes.length > 0;
  /** Her own day ahead, which is leave. */
  const leaveFrom = (day: string) => keepsLeave && day > today;
  const asLeave = leaveFrom(from);
  /** Her own today, once the school keeps leave: an emergency, with its reason and her words. */
  const emergency = keepsLeave && from === today;
  /** A colleague marked absent today: what they said may go to whoever approves their leave. */
  const theirWords = props.mode === "mark" && from === today && reason !== "training" && reason !== "school_duty";
  /** The colleague chosen, or the person herself, and that last day: the absence may run to it and no further (#1121, #1124). */
  const leftOn = (staffId: string) => (props.mode === "mark" ? (props.teachers.find((t) => t.id === staffId)?.leftOn ?? null) : props.leftOn);
  // The days the form lets her choose (lib/leave/form-days.ts, which the database suite also checks): an absence
  // starts within 14 days and lasts 31 at most, her own day ahead is leave and lasts a year at most, and neither
  // passes the last day of whoever is away.
  const days = (staffId: string) => absenceFormDays(today, leftOn(staffId), keepsLeave);
  const lastTo = (day: string, staffId: string) => days(staffId).toMax(day);
  const oneDay = from === to;
  const some = !asLeave && oneDay && length === "some";

  function apply() {
    if (!leaveType) return action.setError(ahead.pickType);
    key.current ??= newKey();
    const pressKey = key.current;
    action.run(
      () =>
        applyLeave(slug, {
          staffId: null,
          typeId: leaveType,
          startsOn: from,
          endsOn: to,
          half: oneDay && half !== "whole" ? half : null,
          note: note.trim() || null,
          key: pressKey,
        }),
      {
        // The principal's own leave, with nobody to approve it, is approved as they apply.
        // Left out when where it stands could not be read back (app/actions/leave.ts): only "saved" is promised.
        doneMessage: (result) => (result.approved === undefined ? ahead.doneSaved : result.approved ? ahead.doneApproved : ahead.done),
        onDone: () => {
          key.current = null;
          setLeaveType("");
          setHalf("whole");
          setNote("");
        },
      },
    );
  }

  function submit() {
    if (action.pending) return;
    // Midnight passed with the page open: what is today, and so what is leave, has changed. By the server's clock, so a
    // device set to the wrong date does not change it (#919).
    const now = clock.current ? todayByServerClock(clock.current.drawnAt, clock.current.seenAt, Date.now()) : today;
    if (now !== today) {
      key.current = null;
      setToday(now);
      return action.setError(copy.errors.newDay);
    }
    if (!teacher) return action.setError(copy.errors.pickTeacher);
    if (!from || !to || to < from) return action.setError(copy.errors.pickDays);
    if (asLeave) return apply();
    if (some && picked.length === 0) return action.setError(copy.errors.pickPeriods);
    if (emergency && !reason) return action.setError(emergencyCopy.pickReason);
    if (emergency && !words.trim()) return action.setError(emergencyCopy.writeWords);
    key.current ??= newKey();
    const pressKey = key.current;
    const name = props.mode === "mark" ? (props.teachers.find((t) => t.id === teacher)?.name ?? "") : "";
    action.run(
      () =>
        reportAbsence(slug, {
          staffId: teacher,
          startsOn: from,
          endsOn: to,
          periodIds: some ? periods.filter((p) => picked.includes(p.id)).map((p) => p.id) : null,
          reason: reason || null,
          note: emergency || theirWords ? words.trim() || null : null,
          key: pressKey,
        }),
      {
        doneMessage: props.mode === "mark" ? copy.mark.done(name) : emergency ? emergencyCopy.done : copy.cantCome.done,
        onDone: () => {
          key.current = null;
          setPicked([]);
          setLength("whole");
          setReason("");
          setWords("");
          if (props.mode === "mark") setTeacher("");
        },
      },
    );
  }

  // A change of what is asked is a new press: the key stays only while the same absence is sent again.
  function changed<T>(set: (v: T) => void) {
    return (v: T) => {
      key.current = null;
      set(v);
    };
  }

  return (
    <form
      className="mt-4 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {props.mode === "mark" ? (
        <SelectField
          id={`${id}-teacher`}
          label={copy.mark.teacher}
          value={teacher}
          onChange={(e) => {
            const v = e.target.value;
            changed(setTeacher)(v);
            if (v && from && to > lastTo(from, v)) setTo(lastTo(from, v));
          }}
        >
          <option value="">{copy.mark.chooseTeacher}</option>
          {offeredFrom(props.teachers, from || today).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </SelectField>
      ) : null}

      <div className="flex flex-wrap gap-4">
        <TextField
          id={`${id}-from`}
          type="date"
          label={f.from}
          value={from}
          min={days(teacher).fromMin}
          max={days(props.mode === "self" ? teacher : "").fromMax}
          width={WIDTH.date}
          onChange={(e) => {
            const v = e.target.value;
            changed(setFrom)(v);
            // A colleague whose last day is before the new first day is no longer offered.
            const still = props.mode !== "mark" || !v || offeredFrom(props.teachers.filter((t) => t.id === teacher), v).length > 0;
            if (!still) setTeacher("");
            if (v && (to < v || to > lastTo(v, still ? teacher : ""))) setTo(v);
          }}
          required
        />
        <TextField
          id={`${id}-to`}
          type="date"
          label={f.to}
          after={f.toHint}
          value={to}
          min={from || today}
          max={lastTo(from || today, teacher)}
          width={WIDTH.date}
          onChange={(e) => changed(setTo)(e.target.value)}
          required
        />
      </div>

      {asLeave ? (
        <>
          <p className="text-[15px] leading-[1.55] text-text">
            {ahead.says}{" "}
            <a href={`/${slug}/leave`} className="font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
              {ahead.daysLeft}
            </a>
          </p>
          <SelectField id={`${id}-type`} label={ahead.type} value={leaveType} onChange={(e) => changed(setLeaveType)(e.target.value)}>
            <option value="">{ahead.chooseType}</option>
            {leaveTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </SelectField>
          <ChoiceGroup
            name={`${id}-half`}
            legend={ahead.length}
            hint={oneDay ? undefined : ahead.halfOneDay}
            value={oneDay ? half : "whole"}
            onChange={(v) => changed(setHalf)(v === "first" || v === "second" ? v : "whole")}
            readOnly={!oneDay}
            options={[
              { value: "whole", label: ahead.wholeDays },
              { value: "first", label: ahead.firstHalf },
              { value: "second", label: ahead.secondHalf },
            ]}
          />
          <TextAreaField
            id={`${id}-note`}
            label={ahead.note}
            hint={ahead.noteHint}
            value={note}
            rows={2}
            maxLength={FIELD_LIMITS.leaveNote}
            onChange={(e) => changed(setNote)(e.target.value)}
          />
        </>
      ) : null}

      {!asLeave && periods.length > 0 ? (
        <ChoiceGroup
          name={`${id}-length`}
          legend={f.length}
          hint={oneDay ? undefined : f.somePeriodsOneDay}
          value={oneDay ? length : "whole"}
          onChange={(v) => changed(setLength)(v === "some" ? "some" : "whole")}
          readOnly={!oneDay}
          options={[
            { value: "whole", label: f.wholeDay },
            { value: "some", label: f.somePeriods },
          ]}
        />
      ) : null}

      {some ? (
        <fieldset className="min-w-0">
          <legend className="text-[15px] font-medium text-text">{f.periods}</legend>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {periods.map((p) => {
              const checked = picked.includes(p.id);
              const lesson = lessonsByDay?.[from]?.[p.id];
              return (
                <li key={p.id}>
                  <label className="flex min-h-[44px] cursor-pointer items-start gap-2 rounded-md border border-edge bg-bg px-3 py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => changed(setPicked)(checked ? picked.filter((x) => x !== p.id) : [...picked, p.id])}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 text-[15px] leading-[1.45] text-text">
                      {lesson ? f.periodTeaches(p.name, lesson) : p.name}
                      <span className="block text-muted">{copy.times(clockInWords(p.startsAt), clockInWords(p.endsAt))}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      {emergency ? (
        <>
          <p className="text-[15px] leading-[1.55] text-text">{emergencyCopy.says}</p>
          <SelectField
            id={`${id}-reason`}
            label={emergencyCopy.reason}
            value={reason}
            onChange={(e) => changed(setReason)(e.target.value)}
            required
          >
            <option value="">{emergencyCopy.chooseReason}</option>
            {EMERGENCY_REASONS.map((r) => (
              <option key={r} value={r}>
                {emergencyCopy.reasons[r]}
              </option>
            ))}
          </SelectField>
          <TextAreaField
            id={`${id}-words`}
            label={emergencyCopy.words}
            hint={emergencyCopy.wordsHint}
            value={words}
            rows={2}
            maxLength={FIELD_LIMITS.emergencyNote}
            onChange={(e) => changed(setWords)(e.target.value)}
            required
          />
        </>
      ) : asLeave ? null : (
        <SelectField id={`${id}-reason`} label={f.reason} hint={f.reasonHint} value={reason} onChange={(e) => changed(setReason)(e.target.value)}>
          <option value="">{f.reasonNone}</option>
          {ABSENCE_REASONS.map((r) => (
            <option key={r} value={r}>
              {copy.reasons[r]}
            </option>
          ))}
        </SelectField>
      )}

      {theirWords ? (
        <TextAreaField
          id={`${id}-words`}
          label={f.theirWords}
          hint={f.theirWordsHint}
          value={words}
          rows={2}
          maxLength={FIELD_LIMITS.emergencyNote}
          onChange={(e) => changed(setWords)(e.target.value)}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PrimaryButton type="submit" busy={action.pending}>
          {asLeave
            ? action.pending
              ? ahead.pending
              : ahead.submit
            : action.pending
              ? props.mode === "mark"
                ? copy.mark.pending
                : copy.cantCome.pending
              : props.mode === "mark"
                ? copy.mark.submit
                : copy.cantCome.submit}
        </PrimaryButton>
        <FormMessage error={action.error} done={action.done} />
      </div>
    </form>
  );
}
