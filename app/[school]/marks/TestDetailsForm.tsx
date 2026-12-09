"use client";

/**
 * A test's details: its name, what it is out of, the day it was held, the day
 * its marks are due, and optionally its term and part of assessment. The same
 * form adds a test to a group (with "Also add it for" the teacher's other
 * groups in the subject and Class) and changes one that is not published.
 *
 * "Marks due by" is the date the principal or another authority gave the
 * teacher (the owner, 29 October 2026). It starts a week after the day held,
 * and follows that day until the teacher writes a date of her own.
 *
 * While saving, the fields stay as they are and the button ignores presses
 * (busy) instead of being disabled, so the keyboard keeps its place (#121).
 *
 * A new test's page opens by a plain page load: Next.js 15.5 can stall an
 * in-app move after a save (#252), and in a user journey run on 9 December
 * 2026 a new test was added and listed but its page never opened. The form
 * stays busy until the page has gone, so a second press cannot add the test
 * twice. Go back to an in-app move with Next.js 16 (#252).
 */

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addTest, changeTest, type TestDetails } from "@/app/actions/marks";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { DEFAULT_DUE_DAYS } from "@/lib/marks/sheet";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import type { Choice } from "./read";
import { MARKS_COPY } from "./copy";

const COPY = MARKS_COPY.form;

type Common = {
  slug: string;
  terms: Choice[];
  parts: Choice[];
};

type AddProps = Common & {
  mode: "add";
  groupId: string;
  /** The teacher's other groups in the same subject and Class. */
  others: Choice[];
  /** What the new test's address keeps of the group's ("?section=…", a way back to a Section's results). */
  keep?: string;
};

type ChangeProps = Common & {
  mode: "change";
  testId: string;
  initial: TestDetails;
  onDone: () => void;
};

export default function TestDetailsForm(props: AddProps | ChangeProps) {
  const router = useRouter();
  const id = useId();
  const today = todayInIndia();
  const start: TestDetails =
    props.mode === "change"
      ? props.initial
      : { name: "", outOf: "", conductedOn: today, marksDueOn: addDays(today, DEFAULT_DUE_DAYS), termId: "", component: "" };
  const [details, setDetails] = useState<TestDetails>(start);
  // Whether the teacher wrote a due date of her own; until then it follows the day held.
  const [ownDue, setOwnDue] = useState(props.mode === "change");
  const [also, setAlso] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // A new test was added and its page is loading: the form stays busy until it has gone.
  const [leaving, setLeaving] = useState(false);
  const busy = pending || leaving;

  function set<K extends keyof TestDetails>(key: K, value: TestDetails[K]) {
    setDetails((d) => {
      const next = { ...d, [key]: value };
      if (key === "conductedOn" && !ownDue && typeof value === "string" && value !== "") {
        next.marksDueOn = addDays(value, DEFAULT_DUE_DAYS);
      }
      return next;
    });
  }

  function submit() {
    if (busy) return;
    setError(null);
    startTransition(async () => {
      if (props.mode === "add") {
        const result = await addTest(props.slug, { ...details, groupId: props.groupId, alsoGroupIds: also });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        // A plain move: Next.js 15.5 stalls an in-app move from a long page (#252).
        setLeaving(true);
        window.location.assign(`/${props.slug}/marks/tests/${result.testId}${props.keep ?? ""}`);
      } else {
        const result = await changeTest(props.slug, { ...details, testId: props.testId });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        props.onDone();
        router.refresh();
      }
    });
  }

  return (
    <form
      className="mt-4 flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap gap-x-6 gap-y-5">
        <TextField
          id={`${id}-name`}
          label={COPY.name}
          hint={COPY.nameHint}
          placeholder={COPY.namePlaceholder}
          value={details.name}
          maxLength={80}
          readOnly={busy}
          onChange={(e) => set("name", e.target.value)}
          required
        />
        <TextField
          id={`${id}-out-of`}
          label={COPY.outOf}
          inputMode="decimal"
          value={details.outOf}
          width={WIDTH.number}
          readOnly={busy}
          onChange={(e) => set("outOf", e.target.value)}
          required
        />
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-5">
        <TextField
          id={`${id}-held`}
          type="date"
          label={COPY.heldOn}
          value={details.conductedOn}
          width={WIDTH.date}
          readOnly={busy}
          onChange={(e) => set("conductedOn", e.target.value)}
          required
        />
        <TextField
          id={`${id}-due`}
          type="date"
          label={COPY.dueBy}
          hint={COPY.dueByHint}
          value={details.marksDueOn}
          min={details.conductedOn || undefined}
          width={WIDTH.date}
          readOnly={busy}
          onChange={(e) => {
            setOwnDue(true);
            set("marksDueOn", e.target.value);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-5">
        {props.terms.length > 0 ? (
          <SelectField
            id={`${id}-term`}
            label={
              <>
                {COPY.term}
                <span className="ml-2 font-normal text-muted">{COPY.optional}</span>
              </>
            }
            value={details.termId}
            onChange={(e) => set("termId", e.target.value)}
            width={WIDTH.short}
          >
            <option value="">{COPY.noTerm}</option>
            {props.terms.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </SelectField>
        ) : null}
        {props.parts.length > 0 ? (
          <SelectField
            id={`${id}-part`}
            label={
              <>
                {COPY.part}
                <span className="ml-2 font-normal text-muted">{COPY.optional}</span>
              </>
            }
            value={details.component}
            onChange={(e) => set("component", e.target.value)}
          >
            <option value="">{COPY.noPart}</option>
            {props.parts.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </SelectField>
        ) : null}
      </div>

      {props.mode === "add" && props.others.length > 0 ? (
        <fieldset>
          <legend className="text-[15px] font-medium text-text">{COPY.also}</legend>
          <p className="mt-1 text-[15px] text-muted">{COPY.alsoHint}</p>
          <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
            {props.others.map((o) => {
              const box = `${id}-also-${o.value}`;
              const on = also.includes(o.value);
              return (
                <li key={o.value}>
                  <label htmlFor={box} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-[18px] text-text">
                    <input
                      id={box}
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={on}
                      onChange={() => setAlso((a) => (on ? a.filter((x) => x !== o.value) : [...a, o.value]))}
                    />
                    {o.label}
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {props.mode === "add" ? (busy ? COPY.adding : COPY.add) : busy ? COPY.saving : COPY.save}
        </PrimaryButton>
        {props.mode === "change" ? (
          <TextButton type="button" onClick={props.onDone}>
            {COPY.cancel}
          </TextButton>
        ) : null}
      </div>
      <FormMessage error={error} />
    </form>
  );
}
