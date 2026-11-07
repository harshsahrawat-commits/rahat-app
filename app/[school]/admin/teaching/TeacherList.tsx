"use client";

/**
 * The teachers of one teaching group: who teaches it now and since when, or
 * until when once a last day is set (#400), each with "Ends on". A last day
 * still ahead can be moved earlier, never later: a school's own files can end
 * every teacher on the session's last day (#647). "Assign a teacher" (a
 * group can have several); and the earlier
 * teachers, folded away. Used for Rahat's whole-Section groups and
 * for the admin's own. Every change goes through
 * app/actions/setup-teaching.ts, which the database checks again: a closed
 * group takes no teacher, one teacher is on a group once at a time.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): opening the assign form
 * focuses its first field; closing it returns to the button. Outcomes are
 * said in the section's status line, through onSaid.
 */

import { useEffect, useId, useRef, useState } from "react";
import { assignTeacher, endAssignment } from "@/app/actions/setup-teaching";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { SetupField } from "@/lib/school/setup-result";
import { ADMIN_COPY } from "../copy";
import type { StaffOption } from "../structure-reads";
import { todayInIndia } from "../subjects/logic";
import { PrimaryButton, TextButton } from "../ui/buttons";
import EndOnForm from "../ui/EndOnForm";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import Parts from "../ui/Parts";
import { useSetupAction } from "../ui/useSetupAction";
import type { TeachingCopy } from "./copy";

export type TeacherView = {
  assignmentId: string;
  staffId: string;
  name: string;
  from: string;
  to: string | null;
};

export default function TeacherList({
  school,
  copy,
  groupId,
  what,
  closed,
  open,
  earlier,
  staff,
  onSaid,
}: {
  school: string;
  copy: TeachingCopy;
  /** Null when Rahat has not made the group yet. */
  groupId: string | null;
  /** The group's words for a sentence: "Mathematics for 8-B". */
  what: string;
  closed: boolean;
  open: readonly TeacherView[];
  earlier: readonly TeacherView[];
  staff: readonly StaffOption[];
  onSaid: (message: string) => void;
}) {
  const words = copy.teachers;
  const [assigning, setAssigning] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!assigning && returnFocus) {
      opener.current?.focus();
      setReturnFocus(false);
    }
  }, [assigning, returnFocus]);

  function closeForm() {
    setAssigning(false);
    setReturnFocus(true);
  }

  return (
    <div className="min-w-0">
      {open.length === 0 ? (
        <p className="py-2 text-[15px] text-muted">{groupId === null ? copy.whole.noGroup : words.none}</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {open.map((t) => (
            <li key={t.assignmentId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
              <p className="text-[15px] text-text">
                <Parts
                  parts={[
                    t.name,
                    t.to === null
                      ? words.since(dayInWords(t.from) ?? t.from)
                      : words.until(dayInWords(t.from) ?? t.from, dayInWords(t.to) ?? t.to),
                  ]}
                />
              </p>
              {closed ? null : (
                <EndOnForm
                  label={words.end}
                  ariaLabel={words.endAria(t.name, what)}
                  dateLabel={words.fields.endsOn}
                  confirmLabel={words.endConfirm}
                  pendingLabel={words.ending}
                  cancelLabel={ADMIN_COPY.common.cancel}
                  min={t.from}
                  onEnd={(on) => endAssignment(school, t.assignmentId, on)}
                  onDone={(on) =>
                    onSaid((on < todayInIndia() ? words.ended : words.ends)(t.name, dayInWords(on) ?? on))
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {groupId !== null && !closed ? (
        assigning ? (
          <div className="mt-2 pb-2">
            <h5 className="sr-only">{words.assignHeading(what)}</h5>
            <AssignTeacherForm
              school={school}
              copy={copy}
              groupId={groupId}
              what={what}
              staff={staff}
              onDone={(message) => {
                closeForm();
                onSaid(message);
              }}
              onCancel={closeForm}
            />
          </div>
        ) : (
          <TextButton ref={opener} type="button" aria-label={words.assignAria(what)} onClick={() => setAssigning(true)}>
            {words.assign}
          </TextButton>
        )
      ) : null}
      {earlier.length > 0 ? (
        <details className="mt-1 pb-2">
          <summary className="cursor-pointer py-1 text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
            {words.earlier(earlier.length)}
          </summary>
          <ul className="mt-1 text-[15px] text-muted">
            {earlier.map((t) => (
              <li key={t.assignmentId} className="py-0.5">
                <Parts parts={[t.name, words.between(dayInWords(t.from) ?? t.from, dayInWords(t.to!) ?? t.to!)]} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

type Field = Extract<SetupField, "staff" | "from">;

function AssignTeacherForm({
  school,
  copy,
  groupId,
  what,
  staff,
  onDone,
  onCancel,
}: {
  school: string;
  copy: TeachingCopy;
  groupId: string;
  what: string;
  staff: readonly StaffOption[];
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const words = copy.teachers;
  const [staffId, setStaffId] = useState("");
  const [from, setFrom] = useState(() => todayInIndia());
  const [field, setField] = useState<Field | null>(null);
  const staffRef = useRef<HTMLSelectElement>(null);
  const fromRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  useEffect(() => {
    staffRef.current?.focus();
  }, []);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const person = staff.find((s) => s.id === staffId);
    setField(null);
    action.run(
      async () => {
        const result = await assignTeacher(school, { groupId, staffId, from });
        if (!result.ok && (result.field === "staff" || result.field === "from")) {
          setField(result.field);
          const ref = result.field === "staff" ? staffRef : fromRef;
          setTimeout(() => ref.current?.focus(), 0);
        }
        return result;
      },
      { onDone: () => onDone(words.assigned(person?.name ?? "", what)) },
    );
  }

  const errorFor = (at: Field) => (field === at ? action.error : null);

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <SelectField
          ref={staffRef}
          id={`${idBase}-staff`}
          label={words.fields.staff}
          value={staffId}
          onChange={(e) => {
            if (!action.pending) setStaffId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={errorFor("staff")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[14rem]"
        >
          <option value="">{words.fields.chooseStaff}</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </SelectField>
        <TextField
          ref={fromRef}
          id={`${idBase}-from`}
          type="date"
          label={words.fields.from}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          readOnly={action.pending}
          error={errorFor("from")}
          after={dayWithWeekday(from)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? words.assigning : words.assignConfirm}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}
