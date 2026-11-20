"use client";

/**
 * Applying for leave on the Leave page (docs/leave.md, "The Leave page"),
 * and "Record leave for someone" for whoever approves leave: a kind of
 * leave, the first and last days, half of one day if she likes, and a short
 * note her approvers read. One form for both, as the absence form is
 * (../cover/AbsenceForm.tsx).
 *
 * Each press carries its own key, so pressing twice saves one leave
 * (apply_leave(), migration 20261117060000); a new key is made once a save
 * works or what is asked changes. The database checks everything again:
 * whose leave the person approves, the dates, and that no day is already
 * leave.
 */

import { useRef, useState } from "react";
import { applyLeave } from "@/app/actions/leave";
import { applyWindow } from "@/lib/leave/view";
import { addDays } from "@/lib/calendar/days";
import { FIELD_LIMITS } from "@/lib/text-input";
import { PrimaryButton } from "../admin/ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "../admin/ui/fields";
import { useSetupAction } from "../admin/ui/useSetupAction";
import { LEAVE_COPY } from "./copy";
import type { LeavePerson, LeaveTypeChoice } from "./read";

type Props = {
  slug: string;
  today: string;
  types: readonly LeaveTypeChoice[];
  /** Unique on the page, for the fields' ids. */
  id: string;
} & ({ mode: "self" } | { mode: "record"; people: readonly LeavePerson[] });

type Length = "whole" | "first" | "second";

/** The longest leave: a year (apply_leave(), staff_leaves_dates_check). */
const LONGEST = 365;

export default function ApplyForm(props: Props) {
  const { slug, today, types, id } = props;
  const a = LEAVE_COPY.apply;
  const recording = props.mode === "record";
  const window = applyWindow(today, recording);
  const [person, setPerson] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [length, setLength] = useState<Length>("whole");
  const [note, setNote] = useState("");
  const key = useRef<string | null>(null);
  const action = useSetupAction();
  const oneDay = from === to;

  function submit() {
    if (action.pending) return;
    if (recording && !person) return action.setError(LEAVE_COPY.errors.pickPerson);
    if (!type) return action.setError(LEAVE_COPY.errors.pickType);
    if (!from || !to || to < from) return action.setError(LEAVE_COPY.errors.pickDays);
    key.current ??= crypto.randomUUID();
    const pressKey = key.current;
    const name = props.mode === "record" ? (props.people.find((p) => p.id === person)?.name ?? "") : "";
    action.run(
      () =>
        applyLeave(slug, {
          staffId: recording ? person : null,
          typeId: type,
          startsOn: from,
          endsOn: to,
          half: oneDay && length !== "whole" ? length : null,
          note: note.trim() || null,
          key: pressKey,
        }),
      {
        // The principal's own leave, with nobody to approve it, is approved as she applies.
        // When the action could not read back where it stands, the words say only that it was saved.
        doneMessage: (result) =>
          recording
            ? LEAVE_COPY.record.done(name)
            : result.approved === undefined
              ? a.doneSaved
              : result.approved
                ? a.doneApproved
                : a.done,
        onDone: () => {
          key.current = null;
          setLength("whole");
          setNote("");
          if (recording) setPerson("");
        },
      },
    );
  }

  // A change of what is asked is a new press: the key stays only while the same leave is sent again.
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
      {props.mode === "record" ? (
        <SelectField id={`${id}-person`} label={LEAVE_COPY.record.person} value={person} onChange={(e) => changed(setPerson)(e.target.value)}>
          <option value="">{LEAVE_COPY.record.choosePerson}</option>
          {props.people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
      ) : null}

      <SelectField id={`${id}-type`} label={a.type} value={type} onChange={(e) => changed(setType)(e.target.value)}>
        <option value="">{a.chooseType}</option>
        {types.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </SelectField>

      <div className="flex flex-wrap gap-4">
        <TextField
          id={`${id}-from`}
          type="date"
          label={a.from}
          value={from}
          min={window.from}
          max={window.to}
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
          label={a.to}
          after={a.toHint}
          value={to}
          min={from || window.from}
          max={addDays(from || today, LONGEST)}
          width={WIDTH.date}
          onChange={(e) => changed(setTo)(e.target.value)}
          required
        />
      </div>

      <ChoiceGroup
        name={`${id}-length`}
        legend={a.length}
        hint={oneDay ? undefined : a.halfOneDay}
        value={oneDay ? length : "whole"}
        onChange={(v) => changed(setLength)(v === "first" || v === "second" ? v : "whole")}
        readOnly={!oneDay}
        options={[
          { value: "whole", label: a.wholeDays },
          { value: "first", label: a.firstHalf },
          { value: "second", label: a.secondHalf },
        ]}
      />

      <TextAreaField
        id={`${id}-note`}
        label={a.note}
        hint={a.noteHint}
        value={note}
        rows={2}
        maxLength={FIELD_LIMITS.leaveNote}
        onChange={(e) => changed(setNote)(e.target.value)}
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? (recording ? LEAVE_COPY.record.pending : a.pending) : recording ? LEAVE_COPY.record.submit : a.submit}
        </PrimaryButton>
        <FormMessage error={action.error} done={action.done} />
      </div>
    </form>
  );
}
