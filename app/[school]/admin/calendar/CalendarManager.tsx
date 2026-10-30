"use client";

/**
 * The Calendar screen of School set-up (the school calendar flow, step 1):
 * start a session's calendar by choosing the school's Saturdays, give a Class
 * its own Saturdays, and add, change or remove the days that break the week
 * (holidays and breaks, working days, exam weeks, PTMs, events). Every change
 * goes through app/actions/setup-calendar.ts, which the database checks again;
 * a change is kept as history there, never written over.
 *
 * Laid out for the whole screen: from 1536 px the months and their days on the
 * left, the week and the session's counts of school days on the right; below
 * that, inside School set-up's two columns, the week and the counts side by
 * side above the months, so the day form keeps the full width (at 1440 px a
 * right-hand column left the form about 300 px).
 *
 * Keyboard and screen readers (see ui/buttons.tsx): opening a form focuses its
 * first field; closing it returns the focus to the button that opened it; a
 * refusal that names a field moves the focus there.
 */

import { useEffect, useRef, useState } from "react";
import {
  removeCalendarDay,
  removeCalendarWeek,
  saveCalendarDay,
  saveCalendarWeek,
} from "@/app/actions/setup-calendar";
import { DAY_KINDS, DAY_NAME_LIMIT, type DayKind, type Saturdays, SATURDAYS } from "@/lib/calendar/days";
import { dayWithWeekday } from "@/lib/school/dates";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import CheckChip from "../ui/CheckChip";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { calendarCopy, type CalendarCopy } from "./copy";

export type DayView = {
  id: string;
  kind: DayKind;
  name: string;
  startsOn: string;
  endsOn: string;
  wholeSchool: boolean;
  classLevelIds: string[];
  marksDueOn: string | null;
  /** "10 October 2026". */
  marksDueInWords: string | null;
  /** "6 to 10 November 2026", or "14 November 2026". */
  datesInWords: string;
  /** "Whole school", or "Nursery to UKG and Class X". */
  classesInWords: string;
};

export type CalendarView = {
  session: { id: string; name: string; startsOn: string; endsOn: string };
  /** The school's Saturdays; null until the calendar is started. */
  saturdays: Saturdays | null;
  classWeeks: { id: string; classLevelId: string; className: string; saturdays: Saturdays }[];
  /** The school's Classes, in its order. */
  classes: { id: string; name: string }[];
  months: { key: string; label: string; schoolDays: number; days: DayView[] }[];
  counts: { classes: string; n: number }[];
};

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const H3 = "font-heading font-semibold text-text text-[20px] leading-[1.25]";
const COMMON = ADMIN_COPY.common;
/** The day form's fields that show their own refusal; any other shows under the buttons. */
const SHOWN_AT_FIELD: ReadonlySet<SetupField> = new Set(["kind", "name", "dates", "classes", "marksDue"]);

/** The two patterns that take some Saturdays off, where a fifth Saturday needs saying. */
const takesSomeOff = (saturdays: string) => saturdays === "second_fourth_off" || saturdays === "first_third_off";

function saturdayOptions(copy: CalendarCopy) {
  return SATURDAYS.map((s) => ({ value: s, label: copy.saturdays.options[s].label }));
}

export default function CalendarManager({ school, view, terms }: { school: string; view: CalendarView; terms: Terms }) {
  const copy = calendarCopy(terms);
  if (view.saturdays === null) return <StartCalendar school={school} view={view} copy={copy} />;
  return (
    <div className="mt-10 grid gap-12 2xl:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] 2xl:gap-16">
      <aside className="grid gap-12 lg:grid-cols-2 lg:gap-16 2xl:order-last 2xl:flex 2xl:flex-col 2xl:gap-12">
        <WeekPanel school={school} view={view} saturdays={view.saturdays} copy={copy} />
        <section aria-labelledby="calendar-counts">
          <h2 id="calendar-counts" className={H2}>
            {copy.counts.heading(view.session.name)}
          </h2>
          <ul className="mt-4 flex flex-col gap-1.5 text-[18px] leading-[1.5] text-text">
            {view.counts.map((c) => (
              <li key={c.classes}>{copy.counts.item(c.classes, c.n)}</li>
            ))}
          </ul>
          <p className="mt-3 text-[15px] leading-[1.55] text-muted">{copy.counts.note}</p>
        </section>
      </aside>
      <DaysPanel school={school} view={view} copy={copy} />
    </div>
  );
}

// ─── starting the calendar ───────────────────────────────────────────────────

function StartCalendar({ school, view, copy }: { school: string; view: CalendarView; copy: CalendarCopy }) {
  const [saturdays, setSaturdays] = useState("");
  const action = useSetupAction();
  return (
    <section aria-labelledby="calendar-start" className="mt-10 max-w-[60rem] rounded-md border border-border bg-surface p-5 sm:p-7">
      <h2 id="calendar-start" className={H2}>
        {copy.start.heading(view.session.name)}
      </h2>
      <p className="mt-2 text-[15px] leading-[1.55] text-muted">{copy.start.body}</p>
      <form
        noValidate
        className="mt-5 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (action.pending) return;
          action.run(() => saveCalendarWeek(school, { sessionId: view.session.id, classLevelId: null, saturdays }), {
            doneMessage: copy.start.started(view.session.name),
          });
        }}
      >
        <ChoiceGroup
          name="calendar-start-saturdays"
          legend={copy.saturdays.legend}
          hint={takesSomeOff(saturdays) ? copy.saturdays.fifth : undefined}
          options={saturdayOptions(copy)}
          value={saturdays}
          onChange={setSaturdays}
          readOnly={action.pending}
        />
        <div>
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : copy.start.submit}
          </PrimaryButton>
        </div>
        <FormMessage error={action.error} done={action.done} />
      </form>
    </section>
  );
}

// ─── the week ────────────────────────────────────────────────────────────────

function WeekPanel({
  school,
  view,
  saturdays,
  copy,
}: {
  school: string;
  view: CalendarView;
  saturdays: Saturdays;
  copy: CalendarCopy;
}) {
  const [changing, setChanging] = useState(false);
  const [adding, setAdding] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const own = copy.week.own;
  const withOwn = new Set(view.classWeeks.map((w) => w.classLevelId));
  const free = view.classes.filter((c) => !withOwn.has(c.id));

  return (
    <section aria-labelledby="calendar-week">
      <h2 id="calendar-week" className={H2}>
        {copy.week.heading}
      </h2>
      <p className="mt-3 text-[18px] leading-[1.5] text-text">{copy.week.line}</p>
      {changing ? (
        <WeekForm
          idPrefix="school-week"
          copy={copy}
          initial={saturdays}
          legend={copy.week.changeHeading}
          onSubmit={(value) => saveCalendarWeek(school, { sessionId: view.session.id, classLevelId: null, saturdays: value })}
          doneMessage={copy.week.saved}
          onClose={() => {
            setChanging(false);
            requestAnimationFrame(() => changeButton.current?.focus());
          }}
        />
      ) : (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[18px] leading-[1.5] text-text">
          <span>{copy.week.school(copy.saturdays.options[saturdays].short)}</span>
          <TextButton ref={changeButton} type="button" onClick={() => setChanging(true)}>
            {copy.week.change}
          </TextButton>
        </p>
      )}
      {takesSomeOff(saturdays) ? <p className="mt-2 text-[15px] leading-[1.55] text-muted">{copy.saturdays.fifth}</p> : null}

      <h3 className={`${H3} mt-8`}>{own.heading}</h3>
      {view.classWeeks.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2">
          {view.classWeeks.map((w) => (
            <ClassWeekRow key={w.id} school={school} week={w} copy={copy} />
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-[15px] leading-[1.55] text-muted">{own.none}</p>
      )}
      {view.classes.length === 0 ? (
        <p className="mt-3 text-[15px] leading-[1.55] text-muted">{own.noClasses}</p>
      ) : adding ? (
        <ClassWeekForm
          school={school}
          view={view}
          free={free}
          copy={copy}
          onClose={() => {
            setAdding(false);
            requestAnimationFrame(() => addButton.current?.focus());
          }}
        />
      ) : free.length > 0 ? (
        <SecondaryButton ref={addButton} type="button" className="mt-4" onClick={() => setAdding(true)}>
          {own.add}
        </SecondaryButton>
      ) : null}
    </section>
  );
}

function ClassWeekRow({
  school,
  week,
  copy,
}: {
  school: string;
  week: CalendarView["classWeeks"][number];
  copy: CalendarCopy;
}) {
  const own = copy.week.own;
  const remove = useSetupAction();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 text-[15px] text-text">
      <span>{own.item(week.className, copy.saturdays.options[week.saturdays].short)}</span>
      <ConfirmRemove
        label={own.remove}
        ariaLabel={own.removeAria(week.className)}
        question={own.removeQuestion(week.className)}
        confirmLabel={own.removeConfirm}
        pendingLabel={own.removing}
        cancelLabel={COMMON.cancel}
        pending={remove.pending}
        error={remove.error}
        onConfirm={() => remove.run(() => removeCalendarWeek(school, week.id))}
      />
    </li>
  );
}

function ClassWeekForm({
  school,
  view,
  free,
  copy,
  onClose,
}: {
  school: string;
  view: CalendarView;
  free: CalendarView["classes"];
  copy: CalendarCopy;
  onClose: () => void;
}) {
  const own = copy.week.own;
  const [classLevelId, setClassLevelId] = useState("");
  const [saturdays, setSaturdays] = useState("");
  const [field, setField] = useState<SetupField | null>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  const action = useSetupAction();

  useEffect(() => {
    selectRef.current?.focus();
  }, []);

  return (
    <form
      noValidate
      className="mt-4 flex flex-col gap-4 rounded-md border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        const name = free.find((c) => c.id === classLevelId)?.name ?? "";
        setField(null);
        action.run(
          async () => {
            const result: SetupResult = classLevelId
              ? await saveCalendarWeek(school, { sessionId: view.session.id, classLevelId, saturdays })
              : { ok: false, error: own.choose, field: "classLevel" };
            if (!result.ok) setField(result.field ?? null);
            if (!result.ok && result.field === "classLevel") selectRef.current?.focus();
            return result;
          },
          { doneMessage: own.saved(name), onDone: onClose },
        );
      }}
    >
      <SelectField
        ref={selectRef}
        id="class-week-class"
        label={own.classLabel}
        value={classLevelId}
        onChange={(e) => setClassLevelId(e.target.value)}
        error={field === "classLevel" ? action.error : null}
      >
        <option value="">{own.choose}</option>
        {free.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </SelectField>
      <ChoiceGroup
        name="class-week-saturdays"
        legend={copy.saturdays.legend}
        options={saturdayOptions(copy)}
        value={saturdays}
        onChange={setSaturdays}
        readOnly={action.pending}
        layout="column"
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? COMMON.saving : own.submit}
        </PrimaryButton>
        <TextButton type="button" onClick={onClose}>
          {COMMON.cancel}
        </TextButton>
      </div>
      <FormMessage error={field === "classLevel" ? null : action.error} done={action.done} />
    </form>
  );
}

function WeekForm({
  idPrefix,
  copy,
  initial,
  legend,
  onSubmit,
  doneMessage,
  onClose,
}: {
  idPrefix: string;
  copy: CalendarCopy;
  initial: Saturdays;
  legend: string;
  onSubmit: (saturdays: string) => Promise<SetupResult>;
  doneMessage: string;
  onClose: () => void;
}) {
  const [saturdays, setSaturdays] = useState<string>(initial);
  const action = useSetupAction();
  const firstRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    firstRef.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
  }, []);

  return (
    <form
      ref={firstRef}
      noValidate
      className="mt-3 flex flex-col gap-4 rounded-md border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        action.run(() => onSubmit(saturdays), { doneMessage, onDone: onClose });
      }}
    >
      <ChoiceGroup
        name={`${idPrefix}-saturdays`}
        legend={legend}
        options={saturdayOptions(copy)}
        value={saturdays}
        onChange={setSaturdays}
        readOnly={action.pending}
        layout="column"
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? COMMON.saving : COMMON.save}
        </PrimaryButton>
        <TextButton type="button" onClick={onClose}>
          {COMMON.cancel}
        </TextButton>
      </div>
      <FormMessage error={action.error} done={action.done} />
    </form>
  );
}

// ─── the days ────────────────────────────────────────────────────────────────

function DaysPanel({ school, view, copy }: { school: string; view: CalendarView; copy: CalendarCopy }) {
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const total = view.months.reduce((n, m) => n + m.days.length, 0);

  return (
    <section aria-labelledby="calendar-days" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="calendar-days" ref={heading} tabIndex={-1} className={H2}>
          {copy.days.heading}
        </h2>
        {adding ? null : (
          <PrimaryButton ref={addButton} type="button" onClick={() => setAdding(true)}>
            {copy.days.add}
          </PrimaryButton>
        )}
      </div>
      {adding ? (
        <section aria-labelledby="calendar-add-day" className="mt-5 rounded-md border border-border bg-surface p-5 sm:p-6">
          <h3 id="calendar-add-day" className={H3}>
            {copy.days.addHeading}
          </h3>
          <DayForm
            idPrefix="add-day"
            school={school}
            view={view}
            copy={copy}
            submitLabel={copy.form.add}
            onClose={() => {
              setAdding(false);
              requestAnimationFrame(() => addButton.current?.focus());
            }}
          />
        </section>
      ) : null}
      {total === 0 ? <p className="mt-4 text-[18px] leading-[1.55] text-muted">{copy.days.empty}</p> : null}

      <div className="mt-6 flex flex-col divide-y divide-border rounded-md border border-border bg-surface">
        {view.months.map((m) => (
          <section key={m.key} aria-labelledby={`month-${m.key}`} className="px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h3 id={`month-${m.key}`} className={H3}>
                {m.label}
              </h3>
              <p className="text-[15px] text-muted">{copy.days.monthCount(m.schoolDays)}</p>
            </div>
            {m.days.length > 0 ? (
              <ul className="mt-2 flex flex-col divide-y divide-border">
                {m.days.map((d) => (
                  <DayRow key={d.id} school={school} view={view} day={d} copy={copy} onRemoved={() => heading.current?.focus()} />
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[15px] text-muted">{copy.days.nothingThisMonth}</p>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}

function DayRow({
  school,
  view,
  day,
  copy,
  onRemoved,
}: {
  school: string;
  view: CalendarView;
  day: DayView;
  copy: CalendarCopy;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const remove = useSetupAction();
  const facts = [copy.kinds[day.kind].label, day.datesInWords, day.classesInWords];

  if (editing) {
    return (
      <li className="py-3">
        <h4 className="text-[15px] font-medium text-text">{copy.days.changeHeading(day.name)}</h4>
        <DayForm
          idPrefix={`day-${day.id}`}
          school={school}
          view={view}
          copy={copy}
          initial={day}
          submitLabel={copy.form.save}
          onClose={() => {
            setEditing(false);
            requestAnimationFrame(() => changeButton.current?.focus());
          }}
        />
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-1 py-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-x-6">
      <div className="min-w-0">
        <p className="text-[18px] font-medium leading-[1.4] text-text">{day.name}</p>
        <p className="text-[15px] leading-[1.5] text-muted">
          {facts.map((f, i) => (
            <span key={i}>
              {i > 0 ? (
                <>
                  <span aria-hidden="true">{" · "}</span>
                  <span className="sr-only">, </span>
                </>
              ) : null}
              {f}
            </span>
          ))}
        </p>
        {day.marksDueInWords ? <p className="text-[15px] leading-[1.5] text-text">{copy.days.marksDue(day.marksDueInWords)}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-4">
        <TextButton ref={changeButton} type="button" aria-label={copy.days.changeAria(day.name)} onClick={() => setEditing(true)}>
          {copy.days.change}
        </TextButton>
        <ConfirmRemove
          label={copy.days.remove}
          ariaLabel={copy.days.removeAria(day.name)}
          question={copy.days.removeQuestion(day.name)}
          confirmLabel={copy.days.removeConfirm}
          pendingLabel={copy.days.removing}
          cancelLabel={COMMON.cancel}
          pending={remove.pending}
          error={remove.error}
          onConfirm={() => remove.run(() => removeCalendarDay(school, day.id), { onDone: onRemoved })}
        />
      </div>
    </li>
  );
}

function DayForm({
  idPrefix,
  school,
  view,
  copy,
  initial,
  submitLabel,
  onClose,
}: {
  idPrefix: string;
  school: string;
  view: CalendarView;
  copy: CalendarCopy;
  /** The day being changed; empty for a new one. */
  initial?: DayView;
  submitLabel: string;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<string>(initial?.kind ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [startsOn, setStartsOn] = useState(initial?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(initial?.endsOn ?? "");
  const [who, setWho] = useState<"whole" | "some">(initial && !initial.wholeSchool ? "some" : "whole");
  const [chosen, setChosen] = useState<string[]>(initial?.classLevelIds ?? []);
  const [marksDueOn, setMarksDueOn] = useState(initial?.marksDueOn ?? "");
  const [field, setField] = useState<SetupField | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const marksRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const { session } = view;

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
          classLevelIds: who === "whole" ? [] : view.classes.filter((c) => chosen.includes(c.id)).map((c) => c.id),
          marksDueOn: kind === "exam" ? marksDueOn : "",
          replaces: initial?.id ?? null,
        };
        setField(null);
        action.run(
          async () => {
            const result = await saveCalendarDay(school, input);
            if (!result.ok) {
              setField(result.field ?? null);
              focusField(result.field ?? null);
            }
            return result;
          },
          {
            doneMessage: (initial ? copy.form.saved : copy.form.added)(name.trim()),
            onDone: onClose,
          },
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
              {view.classes.map((c) => (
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
