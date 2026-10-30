"use client";

/**
 * The Calendar page's shared parts (the school calendar flow): the headings'
 * styles, the Saturday choices, and the form for one day, which both the
 * calendar itself (CalendarManager.tsx) and the review of a read planner
 * (Planner.tsx) use.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): opening the form focuses
 * its first field; a refusal that names a field moves the focus there.
 */

import { useEffect, useRef, useState } from "react";
import type { CalendarDayInput } from "@/app/actions/setup-calendar";
import { DAY_KINDS, DAY_NAME_LIMIT, SATURDAYS, type DayKind } from "@/lib/calendar/days";
import { dayWithWeekday } from "@/lib/school/dates";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import { ADMIN_COPY } from "../copy";
import CheckChip from "../ui/CheckChip";
import { PrimaryButton, TextButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import type { CalendarCopy } from "./copy";
import type { DayFields } from "./day-check";
import type { CalendarView } from "./view";

export const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
export const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.25]";
export const COMMON = ADMIN_COPY.common;
/** The day form's fields that show their own refusal; any other shows under the buttons. */
const SHOWN_AT_FIELD: ReadonlySet<SetupField> = new Set(["kind", "name", "dates", "classes", "marksDue"]);

/** The two patterns that take some Saturdays off, where a fifth Saturday needs saying. */
export const takesSomeOff = (saturdays: string) => saturdays === "second_fourth_off" || saturdays === "first_third_off";

export function saturdayOptions(copy: CalendarCopy) {
  return SATURDAYS.map((s) => ({ value: s, label: copy.saturdays.options[s].label }));
}

/** A day as the form starts from: one in the calendar, or one Rahat read from the planner. */
export type DayFormStart = Omit<DayFields, "marksDueOn"> & { id?: string; marksDueOn: string | null };

/**
 * The form for one day: kind, name, first and last day, the whole school or
 * chosen Classes, and an exam week's "Marks due by". It hands the day to
 * `save` (the calendar's action, or the planner review's own check) and shows
 * a refusal beside the field it names.
 */
export function DayForm({
  idPrefix,
  calendar,
  copy,
  initial,
  submitLabel,
  save,
  doneMessage,
  onClose,
}: {
  idPrefix: string;
  calendar: Pick<CalendarView, "session" | "classes">;
  copy: CalendarCopy;
  /** The day being changed; empty for a new one. */
  initial?: DayFormStart;
  submitLabel: string;
  save: (input: CalendarDayInput) => Promise<SetupResult>;
  doneMessage: (name: string) => string;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<string>(initial?.kind ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [startsOn, setStartsOn] = useState(initial?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(initial?.endsOn ?? "");
  const [who, setWho] = useState<"whole" | "some">(initial && !initial.wholeSchool ? "some" : "whole");
  const [chosen, setChosen] = useState<string[]>([...(initial?.classLevelIds ?? [])]);
  const [marksDueOn, setMarksDueOn] = useState(initial?.marksDueOn ?? "");
  const [field, setField] = useState<SetupField | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const marksRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const { session } = calendar;

  useEffect(() => {
    formRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, []);

  function toggle(id: string) {
    setChosen((now) => (now.includes(id) ? now.filter((c) => c !== id) : [...now, id]));
  }

  function focusField(at: SetupField | null) {
    if (at === "name") nameRef.current?.focus();
    else if (at === "dates") startRef.current?.focus();
    else if (at === "marksDue") marksRef.current?.focus();
    else if (at === "kind" || at === "classes") {
      formRef.current?.querySelector<HTMLInputElement>(`[name="${idPrefix}-${at === "kind" ? "kind" : "who"}"]`)?.focus();
    }
  }

  const errorAt = (at: SetupField) => (field === at ? action.error : null);
  const placeholder = kind && (DAY_KINDS as readonly string[]).includes(kind) ? copy.kinds[kind as DayKind].placeholder : "";

  return (
    <form
      ref={formRef}
      noValidate
      className="mt-4 flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        const input = {
          sessionId: session.id,
          kind,
          name,
          startsOn,
          endsOn,
          wholeSchool: who === "whole",
          classLevelIds: who === "whole" ? [] : calendar.classes.filter((c) => chosen.includes(c.id)).map((c) => c.id),
          marksDueOn: kind === "exam" ? marksDueOn : "",
          replaces: initial?.id ?? null,
        };
        setField(null);
        action.run(
          async () => {
            const result = await save(input);
            if (!result.ok) {
              setField(result.field ?? null);
              focusField(result.field ?? null);
            }
            return result;
          },
          { doneMessage: doneMessage(name.trim()), onDone: onClose },
        );
      }}
    >
      <ChoiceGroup
        name={`${idPrefix}-kind`}
        legend={copy.form.kind}
        options={DAY_KINDS.map((k) => ({ value: k, label: copy.kinds[k].label, description: copy.kinds[k].description }))}
        value={kind}
        onChange={setKind}
        readOnly={action.pending}
        layout="compact"
      >
        {errorAt("kind") ? (
          <p role="alert" className="mt-2 text-[15px] text-primary-hover">
            {action.error}
          </p>
        ) : null}
      </ChoiceGroup>

      <TextField
        ref={nameRef}
        id={`${idPrefix}-name`}
        label={copy.form.name}
        hint={copy.form.nameHint}
        placeholder={placeholder}
        value={name}
        maxLength={DAY_NAME_LIMIT}
        onChange={(e) => setName(e.target.value)}
        readOnly={action.pending}
        autoComplete="off"
        error={errorAt("name")}
        width={WIDTH.wide}
      />

      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <TextField
          ref={startRef}
          id={`${idPrefix}-starts`}
          type="date"
          label={copy.form.startsOn}
          value={startsOn}
          min={session.startsOn}
          max={session.endsOn}
          onChange={(e) => {
            const next = e.target.value;
            setStartsOn(next);
            // A single day is the usual case: the last day follows the first until it is changed.
            if (!endsOn || endsOn < next) setEndsOn(next);
          }}
          readOnly={action.pending}
          error={errorAt("dates")}
          after={dayWithWeekday(startsOn)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
        <TextField
          id={`${idPrefix}-ends`}
          type="date"
          label={copy.form.endsOn}
          hint={copy.form.endsOnHint}
          value={endsOn}
          min={startsOn || session.startsOn}
          max={session.endsOn}
          onChange={(e) => setEndsOn(e.target.value)}
          readOnly={action.pending}
          after={dayWithWeekday(endsOn)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>

      <ChoiceGroup
        name={`${idPrefix}-who`}
        legend={copy.form.who}
        options={[
          { value: "whole", label: copy.form.whole },
          { value: "some", label: copy.form.some },
        ]}
        value={who}
        onChange={(v) => setWho(v === "some" ? "some" : "whole")}
        readOnly={action.pending}
      >
        {who === "some" ? (
          <fieldset className="mt-3 min-w-0">
            <legend className="text-[15px] font-medium text-text">{copy.form.classes}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {calendar.classes.map((c) => (
                <CheckChip key={c.id} checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} readOnly={action.pending}>
                  {c.name}
                </CheckChip>
              ))}
            </div>
          </fieldset>
        ) : null}
        {errorAt("classes") ? (
          <p role="alert" className="mt-2 text-[15px] text-primary-hover">
            {action.error}
          </p>
        ) : null}
      </ChoiceGroup>

      {kind === "exam" ? (
        <TextField
          ref={marksRef}
          id={`${idPrefix}-marks-due`}
          type="date"
          label={copy.form.marksDue}
          hint={copy.form.marksDueHint}
          value={marksDueOn}
          min={endsOn || session.startsOn}
          onChange={(e) => setMarksDueOn(e.target.value)}
          readOnly={action.pending}
          error={errorAt("marksDue")}
          after={dayWithWeekday(marksDueOn)}
          width={WIDTH.date}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? copy.form.saving : submitLabel}
        </PrimaryButton>
        <TextButton type="button" onClick={onClose}>
          {COMMON.cancel}
        </TextButton>
      </div>
      <FormMessage error={field && SHOWN_AT_FIELD.has(field) ? null : action.error} done={action.done} />
    </form>
  );
}
