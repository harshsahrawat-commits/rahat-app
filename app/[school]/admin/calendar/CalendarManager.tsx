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
 * A day added, changed or removed in the next seven days brings "Tell staff
 * and families?" above the months (TellPanel.tsx; the owner's answer 3).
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
import type { Saturdays } from "@/lib/calendar/days";
import { cleanName } from "@/lib/school/validate";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage, SelectField } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { calendarCopy, type CalendarCopy } from "./copy";
import { COMMON, DayForm, H2, H3, saturdayOptions, takesSomeOff } from "./DayForm";
import { tellAfterChange } from "./helpers";
import { PlannerReview, PlannerUpload, type ReadPlanner } from "./Planner";
import { TellPanel, type TellOffer } from "./TellPanel";
import type { CalendarView, DayView } from "./view";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { focusAfterDelete } from "@/components/app/focus-after-delete";

export type { CalendarView, DayView } from "./view";

export default function CalendarManager({ school, view, terms }: { school: string; view: CalendarView; terms: Terms }) {
  const copy = calendarCopy(terms);
  // A planner Rahat has read waits here for the admin's review, which takes
  // the page's place until it is saved or closed.
  const [read, setRead] = useState<ReadPlanner | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  const plannerButton = useRef<HTMLButtonElement>(null);

  if (read) {
    return (
      <PlannerReview
        school={school}
        view={view}
        copy={copy}
        read={read}
        onClose={(message) => {
          setRead(null);
          setAdded(message);
          requestAnimationFrame(() => plannerButton.current?.focus());
        }}
      />
    );
  }

  return (
    <>
      <PlannerUpload
        ref={plannerButton}
        school={school}
        view={view}
        copy={copy}
        added={added}
        onRead={(r) => {
          setAdded(null);
          setRead(r);
        }}
      />
      {view.saturdays === null ? (
        <StartCalendar school={school} view={view} copy={copy} />
      ) : (
        <CalendarDays school={school} view={view} saturdays={view.saturdays} copy={copy} />
      )}
    </>
  );
}

function CalendarDays({ school, view, saturdays, copy }: { school: string; view: CalendarView; saturdays: Saturdays; copy: CalendarCopy }) {
  return (
    <div className="mt-12 grid gap-12 2xl:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] 2xl:gap-16">
      <aside className="grid gap-12 lg:grid-cols-2 lg:gap-16 2xl:order-last 2xl:flex 2xl:flex-col 2xl:gap-12">
        <WeekPanel school={school} view={view} saturdays={saturdays} copy={copy} />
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
    <section aria-labelledby="calendar-start" className="mt-12 max-w-[60rem] rounded-md border border-border bg-surface p-5 sm:p-7">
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
      {/* delete-confirm-allow: puts the Class back on the school's Saturdays, deleting nothing anyone wrote; it asks first. */}
      <ConfirmRemove
        label={own.remove}
        ariaLabel={own.removeAria(week.className)}
        question={own.removeQuestion(week.className)}
        confirmLabel={own.removeConfirm}
        pendingLabel={own.removing}
        cancelLabel={COMMON.cancel}
        pending={remove.pending}
        error={remove.error}
        // delete-confirm-allow: the same "Follow school" as above.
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

/** Day fields as the form sends them, or a day as the page shows it. */
type DayLike = Parameters<typeof tellAfterChange>[1];

function DaysPanel({ school, view, copy }: { school: string; view: CalendarView; copy: CalendarCopy }) {
  const [adding, setAdding] = useState(false);
  const [tell, setTell] = useState<TellOffer | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const total = view.months.reduce((n, m) => n + m.days.length, 0);

  /**
   * After a change is saved: ask "Tell staff and families?" when it falls in
   * the next seven days. A removal that asks nothing says "<name> removed."
   * in the panel's status line instead, since the row itself is gone (#440).
   */
  function changed(dayId: string | undefined, now: DayLike, before: DayLike | null, removed = false) {
    const offer = tellAfterChange(dayId, now, before, removed, view.classes, view.today);
    setSaid(removed && !offer ? copy.days.removed(cleanName(now.name)) : null);
    if (offer) setTell(offer);
  }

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
      <p role="status" className={said ? "mt-2 text-[15px] leading-[1.5] text-text" : "sr-only"}>
        {said}
      </p>
      {tell ? (
        <TellPanel
          key={`${tell.dayId} ${tell.what}`}
          school={school}
          offer={tell}
          copy={copy}
          onClose={() => {
            setTell(null);
            requestAnimationFrame(() => heading.current?.focus());
          }}
        />
      ) : null}
      {adding ? (
        <section aria-labelledby="calendar-add-day" className="mt-5 rounded-md border border-border bg-surface p-5 sm:p-6">
          <h3 id="calendar-add-day" className={H3}>
            {copy.days.addHeading}
          </h3>
          <DayForm
            idPrefix="add-day"
            calendar={view}
            copy={copy}
            submitLabel={copy.form.add}
            save={async (input) => {
              const result = await saveCalendarDay(school, input);
              if (result.ok) changed(result.id, input, null);
              return result;
            }}
            doneMessage={copy.form.added}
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
                  <DayRow
                    key={d.id}
                    school={school}
                    view={view}
                    day={d}
                    copy={copy}
                    onChanged={(id, input) => changed(id, input, d)}
                    onRemoved={() => {
                      focusAfterDelete(heading.current);
                      changed(d.id, d, null, true);
                    }}
                  />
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
  onChanged,
  onRemoved,
}: {
  school: string;
  view: CalendarView;
  day: DayView;
  copy: CalendarCopy;
  /** The change is saved, as the new row's id and what was sent. */
  onChanged: (id: string | undefined, input: DayLike) => void;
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
          calendar={view}
          copy={copy}
          initial={day}
          submitLabel={copy.form.save}
          save={async (input) => {
            const result = await saveCalendarDay(school, input);
            if (result.ok) onChanged(result.id, input);
            return result;
          }}
          doneMessage={copy.form.saved}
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
        <ConfirmDelete
          label={copy.days.remove}
          ariaLabel={copy.days.removeAria(day.name)}
          what={copy.days.removeWhat(day.name)}
          note={copy.days.removeNote}
          pending={remove.pending}
          error={remove.error}
          onConfirm={() => remove.run(() => removeCalendarDay(school, day.id), { onDone: onRemoved })}
        />
      </div>
    </li>
  );
}
