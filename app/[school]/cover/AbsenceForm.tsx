"use client";

/**
 * Saying who is away (docs/timetable.md, "The Cover page"): "I can't come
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
 */

import { useRef, useState } from "react";
import { reportAbsence } from "@/app/actions/cover";
import { addDays } from "@/lib/calendar/days";
import type { Terms } from "@/lib/terms";
import { clockInWords } from "@/lib/timetable/times";
import { PrimaryButton } from "../admin/ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextField, WIDTH } from "../admin/ui/fields";
import { useSetupAction } from "../admin/ui/useSetupAction";
import { ABSENCE_REASONS, coverCopy } from "./copy";

export type FormPeriod = { id: string; name: string; startsAt: string; endsAt: string };

type Props = {
  slug: string;
  terms: Terms;
  /** Today in India. */
  today: string;
  /** The day the form opens on. */
  firstDay: string;
  /** The bell times of that day's session. */
  periods: readonly FormPeriod[];
  /** What the teacher teaches in each period, by day and period id, to show beside the periods of the day chosen. */
  lessonsByDay?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Unique on the page, for the fields' ids. */
  id: string;
} & (
  | { mode: "self"; staffId: string }
  | {
      mode: "mark";
      /** The teachers whose cover the person arranges. */
      teachers: readonly { id: string; name: string }[];
    }
);

/** The 14 days ahead an absence may start in, and its 31 days at most. */
const AHEAD = 14;
const LONGEST = 30;

function newKey(): string {
  return crypto.randomUUID();
}

export default function AbsenceForm(props: Props) {
  const { slug, terms, today, firstDay, periods, lessonsByDay, id } = props;
  const copy = coverCopy(terms);
  const f = copy.form;
  const [teacher, setTeacher] = useState(props.mode === "self" ? props.staffId : "");
  const [from, setFrom] = useState(firstDay);
  const [to, setTo] = useState(firstDay);
  const [length, setLength] = useState<"whole" | "some">("whole");
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const key = useRef<string | null>(null);
  const action = useSetupAction();

  const oneDay = from === to;
  const some = oneDay && length === "some";

  function submit() {
    if (action.pending) return;
    if (!teacher) return action.setError(copy.errors.pickTeacher);
    if (!from || !to || to < from) return action.setError(copy.errors.pickDays);
    if (some && picked.length === 0) return action.setError(copy.errors.pickPeriods);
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
          key: pressKey,
        }),
      {
        doneMessage: props.mode === "mark" ? copy.mark.done(name) : copy.cantCome.done,
        onDone: () => {
          key.current = null;
          setPicked([]);
          setLength("whole");
          setReason("");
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
        <SelectField id={`${id}-teacher`} label={copy.mark.teacher} value={teacher} onChange={(e) => changed(setTeacher)(e.target.value)}>
          <option value="">{copy.mark.chooseTeacher}</option>
          {props.teachers.map((t) => (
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
          min={today}
          max={addDays(today, AHEAD)}
          width={WIDTH.date}
          onChange={(e) => {
            const v = e.target.value;
            changed(setFrom)(v);
            if (v && (to < v || to > addDays(v, LONGEST))) setTo(v);
          }}
          required
        />
        <TextField
          id={`${id}-to`}
          type="date"
          label={f.to}
          hint={f.toHint}
          value={to}
          min={from || today}
          max={addDays(from || today, LONGEST)}
          width={WIDTH.date}
          onChange={(e) => changed(setTo)(e.target.value)}
          required
        />
      </div>

      {periods.length > 0 ? (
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

      <SelectField id={`${id}-reason`} label={f.reason} hint={f.reasonHint} value={reason} onChange={(e) => changed(setReason)(e.target.value)}>
        <option value="">{f.reasonNone}</option>
        {ABSENCE_REASONS.map((r) => (
          <option key={r} value={r}>
            {copy.reasons[r]}
          </option>
        ))}
      </SelectField>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? (props.mode === "mark" ? copy.mark.pending : copy.cantCome.pending) : props.mode === "mark" ? copy.mark.submit : copy.cantCome.submit}
        </PrimaryButton>
        <FormMessage error={action.error} done={action.done} />
      </div>
    </form>
  );
}
