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
 *
 * Leave is applied for beforehand (the owner, 20 November 2026), so her own
 * form opens on tomorrow, or on her last day when that is today (#1124). Today is an emergency (docs/leave.md, "Same-day
 * emergency leave"): chosen here, the form asks a reason from three and a
 * line of her words instead of a kind of leave, and sends it as "I can't come
 * today" does (reportMyAbsence(), report_absence()), so she is away at once
 * and cover starts. Today is worked out again when she presses (#909), by
 * the server's clock from the moment the page was drawn, so a device set to
 * the wrong date cannot move it (#919).
 *
 * "Training" marks a training or workshop she chose herself (audit F-178):
 * the kinds of leave then offered are those that use her paid days, and her
 * approver decides whether it is paid leave or unpaid leave. Training the
 * school sends her to is Duty leave, with no mark.
 */

import { useEffect, useRef, useState } from "react";
import { reportMyAbsence } from "@/app/actions/cover";
import { applyLeave } from "@/app/actions/leave";
import { firstSeenAt, todayByServerClock } from "@/lib/attendance/register";
import { emergencyCanRunLonger, leaveFormDays } from "@/lib/leave/form-days";
import { offeredFrom } from "@/lib/timetable/cover-day";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS } from "@/lib/text-input";
import { PrimaryButton } from "../admin/ui/buttons";
import CheckChip from "../admin/ui/CheckChip";
import { ChoiceGroup, FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "../admin/ui/fields";
import { EMERGENCY_REASONS, coverCopy } from "../cover/copy";
import { useCoverAction } from "../cover/voice";
import { LEAVE_COPY } from "./copy";
import type { LeavePerson, LeaveTypeChoice } from "./read";

type Props = {
  slug: string;
  today: string;
  /** The server's moment when the page was drawn (Date.now()), so a device clock that is wrong cannot move today (#919). */
  drawnAt: number;
  types: readonly LeaveTypeChoice[];
  /** Unique on the page, for the fields' ids. */
  id: string;
} & (
  | {
      mode: "self";
      /** Her own last day at the school, if one is set: her leave runs to it and no further (apply_leave(), leave_after_leaving; #1124). */
      leftOn: string | null;
    }
  | { mode: "record"; people: readonly LeavePerson[] }
);

type Length = "whole" | "first" | "second";

/** The words of an emergency, the home page's own. */
const EMERGENCY = coverCopy(DEFAULT_TERMS).cantCome.emergency;

export default function ApplyForm(props: Props) {
  const { slug, types, id } = props;
  const [today, setToday] = useState(props.today);
  // The server's moment the page was drawn, and the device's moment it first arrived here: only the time that passes
  // on the device counts (todayByServerClock()). Taken again each time the page is drawn again, as a save does, but
  // not when Back or Forward brings the same drawing back (firstSeenAt()).
  const clock = useRef<{ drawnAt: number; seenAt: number } | null>(null);
  useEffect(() => {
    clock.current = { drawnAt: props.drawnAt, seenAt: firstSeenAt(props.drawnAt, Date.now()) };
  }, [props.drawnAt]);
  const a = LEAVE_COPY.apply;
  const recording = props.mode === "record";
  /** Her own last day, if one is set: her leave runs to it and no further (#1124). */
  const ownLastDay = props.mode === "self" ? props.leftOn : null;
  // The days the form lets her choose (lib/leave/form-days.ts, which the database suite also checks). On her last
  // day her own form opens on that day, the only one still hers.
  const days = leaveFormDays(today, recording, ownLastDay);
  const opensOn = leaveFormDays(props.today, recording, ownLastDay).opensOn;
  const [person, setPerson] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState(opensOn);
  const [to, setTo] = useState(opensOn);
  const [length, setLength] = useState<Length>("whole");
  const [note, setNote] = useState("");
  const [training, setTraining] = useState(false);
  const [reason, setReason] = useState("");
  const [words, setWords] = useState("");
  const key = useRef<string | null>(null);
  // The page's one voice (../cover/voice.tsx): a later action on the page quiets "Sent." (#899).
  const action = useCoverAction();
  const oneDay = from === to;
  /** Her own leave from today: an emergency, sent as an absence. */
  const emergency = !recording && from === today;
  /** Whose leave it is, and that person's last day: the leave may run to it and no further (#1124). */
  const lastDayOf = (who: string) => (props.mode === "record" ? (props.people.find((p) => p.id === who)?.leftOn ?? null) : props.leftOn);
  const lastTo = (day: string, who: string) => leaveFormDays(today, recording, lastDayOf(who)).toMax(day);

  function sendEmergency() {
    if (!reason) return action.setError(EMERGENCY.pickReason);
    if (!words.trim()) return action.setError(EMERGENCY.writeWords);
    key.current ??= crypto.randomUUID();
    const pressKey = key.current;
    action.run(
      async () => {
        const result = await reportMyAbsence(slug, { startsOn: from, endsOn: to, periodIds: null, reason, note: words.trim(), key: pressKey });
        return result.ok ? { ok: true as const } : result;
      },
      {
        doneMessage: EMERGENCY.done,
        onDone: () => {
          key.current = null;
          setReason("");
          setWords("");
        },
      },
    );
  }

  function submit() {
    if (action.pending) return;
    // Midnight passed with the page open: what is today, and so what is an emergency, has changed. By the server's
    // clock, so a device set to the wrong date does not change it (#919).
    const now = clock.current ? todayByServerClock(clock.current.drawnAt, clock.current.seenAt, Date.now()) : today;
    if (now !== today) {
      key.current = null;
      setToday(now);
      return action.setError(coverCopy(DEFAULT_TERMS).errors.newDay);
    }
    if (!from || !to || to < from) return action.setError(LEAVE_COPY.errors.pickDays);
    if (emergency) return sendEmergency();
    if (recording && !person) return action.setError(LEAVE_COPY.errors.pickPerson);
    if (!type) return action.setError(LEAVE_COPY.errors.pickType);
    const asTraining = !recording && training;
    if (asTraining && !types.find((t) => t.id === type)?.paidDays) return action.setError(a.trainingTypes);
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
          ...(asTraining ? { training: true } : {}),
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
          setTraining(false);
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
        <SelectField
          id={`${id}-person`}
          label={LEAVE_COPY.record.person}
          value={person}
          onChange={(e) => {
            const v = e.target.value;
            changed(setPerson)(v);
            if (v && from && to > lastTo(from, v)) setTo(lastTo(from, v));
          }}
        >
          <option value="">{LEAVE_COPY.record.choosePerson}</option>
          {offeredFrom(props.people, from || days.fromMin).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
      ) : null}

      {emergency || recording ? null : (
        <div className="space-y-2">
          <CheckChip
            checked={training}
            readOnly={action.pending}
            onChange={() => {
              const next = !training;
              changed(setTraining)(next);
              // Only a kind that uses her paid days stays chosen for a training.
              if (next && type && !types.find((t) => t.id === type)?.paidDays) setType("");
            }}
          >
            {a.training}
          </CheckChip>
          <p className="text-[15px] leading-[1.45] text-muted">{a.trainingHint}</p>
        </div>
      )}

      {emergency ? null : (
        <SelectField id={`${id}-type`} label={a.type} value={type} onChange={(e) => changed(setType)(e.target.value)}>
          <option value="">{a.chooseType}</option>
          {types.filter((t) => recording || !training || t.paidDays).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </SelectField>
      )}

      <div className="flex flex-wrap gap-4">
        <TextField
          id={`${id}-from`}
          type="date"
          label={a.from}
          value={from}
          min={days.fromMin}
          max={days.fromMax}
          width={WIDTH.date}
          onChange={(e) => {
            const v = e.target.value;
            changed(setFrom)(v);
            // Someone whose last day is before the new first day is no longer offered.
            const still = props.mode !== "record" || !v || offeredFrom(props.people.filter((p) => p.id === person), v).length > 0;
            if (!still) setPerson("");
            if (v && (to < v || to > lastTo(v, still ? person : ""))) setTo(v);
          }}
          required
        />
        <TextField
          id={`${id}-to`}
          type="date"
          label={a.to}
          after={a.toHint}
          value={to}
          min={from || days.fromMin}
          max={lastTo(from || today, person)}
          width={WIDTH.date}
          onChange={(e) => changed(setTo)(e.target.value)}
          required
        />
      </div>

      {emergency ? (
        <>
          <p className="text-[15px] leading-[1.55] text-text">{a.today}</p>
          <p className="text-[15px] leading-[1.55] text-muted">
            {a.todayWhole} {a.todayLongest}
            {/* Only when there are days after the 31 for her to apply for: never on or near her last day (#1128). */}
            {emergencyCanRunLonger(today, ownLastDay) ? ` ${a.todayRest}` : null}
          </p>
          <SelectField id={`${id}-reason`} label={EMERGENCY.reason} value={reason} onChange={(e) => changed(setReason)(e.target.value)} required>
            <option value="">{EMERGENCY.chooseReason}</option>
            {EMERGENCY_REASONS.map((r) => (
              <option key={r} value={r}>
                {EMERGENCY.reasons[r]}
              </option>
            ))}
          </SelectField>
          <TextAreaField
            id={`${id}-words`}
            label={EMERGENCY.words}
            hint={EMERGENCY.wordsHint}
            value={words}
            rows={2}
            maxLength={FIELD_LIMITS.emergencyNote}
            onChange={(e) => changed(setWords)(e.target.value)}
            required
          />
        </>
      ) : (
        <>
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
        </>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PrimaryButton type="submit" busy={action.pending}>
          {emergency
            ? action.pending
              ? a.todayPending
              : a.todaySubmit
            : action.pending
              ? recording
                ? LEAVE_COPY.record.pending
                : a.pending
              : recording
                ? LEAVE_COPY.record.submit
                : a.submit}
        </PrimaryButton>
        <FormMessage error={action.error} done={action.done} />
      </div>
    </form>
  );
}
