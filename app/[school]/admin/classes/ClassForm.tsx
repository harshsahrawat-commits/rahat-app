"use client";

/**
 * The form for one Class, used to add a Class by hand (on the Classes and
 * Sections page) and to change one (on its own page): its name, its short
 * name, which starts each of its Sections' labels, and which year of school
 * it is. When adding, it also asks where the Class goes in the school's order.
 *
 * Helping without deciding. The short name is filled in from the name as the
 * admin types ("Class IV" gives "IV"), until the admin changes it. The year
 * is an explicit choice, "None of these" included, so it is never left blank
 * by accident (issue #79). "Put it" starts at the place the chosen year
 * suggests, until the admin changes it.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): a refused field is marked
 * and focused, so its reason is read; after an add the form empties and the
 * focus stays in its first field, so Classes can be added in a run.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { addClass, updateClass } from "@/app/actions/setup-classes";
import type { SetupField } from "@/lib/school/setup-result";
import { classNumeral, levelOptions, type Numerals } from "@/lib/school/usual-classes";
import type { ClassWord } from "@/lib/settings/registry";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { PrimaryButton, TextButton } from "../ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { classesCopy } from "./copy";
import { checkClassFields, placementValue, shortNameFrom, suggestedPlacement } from "./helpers";

export type ClassView = { id: string; name: string; shortName: string; level: number | null };

/** The year select's value: "" until chosen, "none" for None of these, else the level. */
function levelFrom(value: string): number | null | undefined {
  if (value === "") return undefined;
  if (value === "none") return null;
  return Number(value);
}
function levelValue(level: number | null): string {
  return level === null ? "none" : String(level);
}

type Mode = { kind: "add"; classes: readonly ClassView[] } | { kind: "edit"; klass: ClassView };

export default function ClassForm({
  idPrefix,
  school,
  terms,
  classWord,
  numerals,
  mode,
  autoFocus,
  onDone,
  onCancel,
}: {
  /** Unique on the page: the base of the fields' ids. */
  idPrefix: string;
  school: string;
  terms: Terms;
  classWord: ClassWord;
  /** How the school writes Class numbers, for the year choices. */
  numerals: Numerals;
  /** Adding (with the school's Classes, in order, for "Put it"), or changing one Class. */
  mode: Mode;
  autoFocus?: boolean;
  onDone?: (result: { id?: string; name: string }) => void;
  onCancel?: () => void;
}) {
  const copy = classesCopy(terms);
  const initial = mode.kind === "edit" ? mode.klass : null;
  const [name, setName] = useState(initial?.name ?? "");
  const [shortName, setShortName] = useState(initial?.shortName ?? "");
  // A short name that is not the one the name suggests was chosen by the
  // admin: leave it alone when the name changes.
  const [shortTouched, setShortTouched] = useState(initial ? initial.shortName !== shortNameFrom(initial.name) : false);
  const [level, setLevel] = useState(initial ? levelValue(initial.level) : "");
  const [placement, setPlacement] = useState<string | null>(null);
  const [field, setField] = useState<SetupField | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const shortRef = useRef<HTMLInputElement>(null);
  const levelRef = useRef<HTMLSelectElement>(null);
  const action = useSetupAction();

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus();
  }, [autoFocus]);

  const classes = mode.kind === "add" ? mode.classes : [];
  const suggested = placementValue(suggestedPlacement(classes, levelFrom(level) ?? null));
  const placeValue = placement ?? suggested;
  const first = `${classWord} ${classNumeral(1, numerals)}`;

  function focusField(at: SetupField | null | undefined) {
    const target =
      at === "name" ? nameRef.current : at === "shortName" ? shortRef.current : at === "level" ? levelRef.current : null;
    if (target) setTimeout(() => target.focus(), 0);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const input = { name, shortName, level: levelFrom(level) };
    const check = checkClassFields(input);
    if (!check.ok) {
      setField(check.field);
      action.setError(copy.refusal.classFields(check.reason));
      focusField(check.field);
      return;
    }
    setField(null);
    action.run(
      async () => {
        const result =
          mode.kind === "add"
            ? await addClass(school, { ...input, after: placeValue })
            : await updateClass(school, mode.klass.id, input);
        if (!result.ok) {
          setField(result.field ?? null);
          focusField(result.field);
        }
        return result;
      },
      {
        doneMessage: mode.kind === "add" ? copy.add.added(check.name) : ADMIN_COPY.common.saved,
        onDone: (result) => {
          if (mode.kind === "add") {
            setName("");
            setShortName("");
            setShortTouched(false);
            setLevel("");
            setPlacement(null);
            nameRef.current?.focus();
          }
          onDone?.({ id: result.id, name: check.name });
        },
      },
    );
  }

  const errorFor = (at: SetupField) => (field === at ? action.error : null);

  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-5">
      {/* items-end: the short name has a hint above its box, so the two boxes line up by their bottoms. */}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-4">
        <TextField
          ref={nameRef}
          id={`${idPrefix}-name`}
          label={copy.fields.name}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!shortTouched) setShortName(shortNameFrom(e.target.value));
          }}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("name")}
          frameClassName="w-full sm:w-auto"
        />
        <TextField
          ref={shortRef}
          id={`${idPrefix}-short`}
          label={copy.fields.shortName}
          hint={copy.fields.shortNameHint}
          value={shortName}
          onChange={(e) => {
            setShortName(e.target.value);
            setShortTouched(true);
          }}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("shortName")}
          width={WIDTH.short}
          frameClassName="w-full sm:w-auto sm:max-w-[16rem]"
        />
      </div>
      <SelectField
        ref={levelRef}
        id={`${idPrefix}-level`}
        label={copy.fields.level}
        hint={copy.fields.levelHint(first)}
        value={level}
        onChange={(e) => {
          if (!action.pending) setLevel(e.target.value);
        }}
        aria-readonly={action.pending || undefined}
        error={errorFor("level")}
        width={WIDTH.wide}
      >
        <option value="">{copy.fields.levelChoose}</option>
        {levelOptions(classWord, numerals).map((o) => (
          <option key={o.level ?? "none"} value={o.level === null ? "none" : String(o.level)}>
            {o.label}
          </option>
        ))}
      </SelectField>
      {mode.kind === "add" && classes.length > 0 ? (
        <SelectField
          id={`${idPrefix}-place`}
          label={copy.fields.placement}
          value={placeValue}
          onChange={(e) => {
            if (!action.pending) setPlacement(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
        >
          <option value="start">{copy.fields.atStart}</option>
          {classes.slice(0, -1).map((c) => (
            <option key={c.id} value={c.id}>
              {copy.fields.after(c.name)}
            </option>
          ))}
          <option value="end">{copy.fields.atEnd}</option>
        </SelectField>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending
            ? mode.kind === "add"
              ? copy.add.adding
              : ADMIN_COPY.common.saving
            : mode.kind === "add"
              ? copy.add.submit
              : ADMIN_COPY.common.save}
        </PrimaryButton>
        {onCancel ? (
          <TextButton type="button" onClick={onCancel}>
            {ADMIN_COPY.common.cancel}
          </TextButton>
        ) : null}
      </div>
      <FormMessage error={field ? null : action.error} done={action.done} />
    </form>
  );
}
