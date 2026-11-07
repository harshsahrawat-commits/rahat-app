"use client";

/**
 * "+ New" above My calendar (the My calendar plan: "+ New offers 'Meeting
 * or class' and 'Reminder'"). Meeting or class opens its own page
 * (./meeting/new/), with the day shown on the calendar as its first day
 * when that is today or later. Reminder opens a small form over the
 * calendar: what to be reminded of, the day, the time (8:00 am unless
 * changed, as a reminder Rahat sets) and how often; Set reminder adds it
 * (app/actions/reminders.ts) and opens the calendar on its day, so it shows
 * at once even in another week (#656).
 */

import { Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { setReminder, type ReminderField } from "@/app/actions/reminders";
import { MY_CALENDAR_WORDS, REMINDER_FORM_WORDS as R } from "@/lib/my-calendar/words";
import { PrimaryButton, SecondaryButton } from "../admin/ui/buttons";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "../admin/ui/fields";

const W = MY_CALENDAR_WORDS.add;
const FOCUS = "focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function NewButton({ school, day, today, view }: { school: string; day: string; today: string; view: "week" | "month" }) {
  const [menu, setMenu] = useState(false);
  const [reminder, setReminderOpen] = useState(false);
  const ids = useId();
  const box = useRef<HTMLDivElement>(null);

  // The menu closes on a press elsewhere and on Escape, as a menu does.
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const first = day >= today ? day : today;
  const item = `flex min-h-[44px] w-full items-center px-4 text-left text-[15px] font-medium text-text hover:bg-text/[0.06] ${FOCUS}`;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={menu}
        aria-controls={`${ids}-menu`}
        onClick={() => setMenu((m) => !m)}
        className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-md bg-primary px-4 text-[15px] font-medium text-on-primary hover:bg-primary-hover ${FOCUS}`}
      >
        <Plus aria-hidden="true" className="size-5" />
        {W.button}
      </button>
      {menu ? (
        <ul id={`${ids}-menu`} aria-label={W.label} className="absolute left-0 z-20 mt-1 min-w-[14rem] overflow-hidden rounded-md border border-border bg-bg py-1 shadow-[0_8px_24px_rgba(42,21,24,0.12)]">
          <li>
            <a href={`/${school}/calendar/meeting/new?on=${first}`} className={item}>
              {W.meeting}
            </a>
          </li>
          <li>
            <button
              type="button"
              className={`${item} cursor-pointer`}
              onClick={() => {
                setMenu(false);
                setReminderOpen(true);
              }}
            >
              {W.reminder}
            </button>
          </li>
        </ul>
      ) : null}
      {reminder ? <ReminderDialog school={school} day={first} today={today} view={view} onClose={() => setReminderOpen(false)} /> : null}
    </div>
  );
}

function ReminderDialog({ school, day, today, view, onClose }: { school: string; day: string; today: string; view: "week" | "month"; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ids = useId();
  const [requestKey] = useState(() => crypto.randomUUID());
  const [words, setWords] = useState("");
  const [on, setOn] = useState(day);
  const [at, setAt] = useState("08:00");
  const [repeats, setRepeats] = useState<"" | "daily" | "weekly" | "monthly">("");
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<ReminderField | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function submit() {
    startTransition(async () => {
      const result = await setReminder(school, requestKey, { words, on, at, repeats });
      if (result.ok) {
        // Open the calendar on the reminder's day, so it is on screen even when that is another week (#656).
        window.location.assign(`/${school}/calendar?${view === "month" ? "view=month&" : ""}on=${on}`);
        return;
      }
      setError(result.error);
      setField(result.field ?? null);
      if (result.field) requestAnimationFrame(() => document.getElementById(`${ids}-${result.field}`)?.focus());
    });
  }

  const errorFor = (f: ReminderField) => (field === f ? error : null);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${ids}-title`}
      onClose={onClose}
      className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-md bg-bg p-6 text-text shadow-[0_12px_32px_rgba(42,21,24,0.14)] backdrop:bg-text/40"
    >
      <h2 id={`${ids}-title`} className="text-[22px] font-medium leading-[1.3]">
        {R.title}
      </h2>
      <form
        noValidate
        className="mt-5 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TextField
          id={`${ids}-words`}
          label={R.words}
          hint={R.wordsHint}
          error={errorFor("words")}
          value={words}
          maxLength={500}
          onChange={(e) => setWords(e.target.value)}
          readOnly={pending}
          width={WIDTH.wide}
          autoComplete="off"
          autoFocus
        />
        <div className="flex flex-wrap gap-x-8 gap-y-5">
          <TextField id={`${ids}-on`} type="date" label={R.on} error={errorFor("on")} value={on} min={today} onChange={(e) => setOn(e.target.value)} readOnly={pending} width={WIDTH.date} />
          <TextField id={`${ids}-at`} type="time" label={R.at} hint={R.atHint} error={errorFor("at")} value={at} onChange={(e) => setAt(e.target.value)} readOnly={pending} width={WIDTH.short} />
        </div>
        <ChoiceGroup
          name={`${ids}-often`}
          legend={R.often}
          options={[
            { value: "", label: R.once },
            { value: "daily", label: R.daily },
            { value: "weekly", label: R.weekly },
            { value: "monthly", label: R.monthly },
          ]}
          value={repeats}
          onChange={(v) => setRepeats(v as typeof repeats)}
          readOnly={pending}
          layout="row"
        />
        <FormMessage error={field ? null : error} />
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" busy={pending}>
            {pending ? R.setting : R.set}
          </PrimaryButton>
          <SecondaryButton type="button" busy={pending} onClick={() => dialog.current?.close()}>
            {R.cancel}
          </SecondaryButton>
        </div>
      </form>
    </dialog>
  );
}
