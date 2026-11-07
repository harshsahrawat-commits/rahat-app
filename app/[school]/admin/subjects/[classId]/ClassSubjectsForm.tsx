"use client";

/**
 * The subjects taught in one Class in one session: for each of the school's
 * subjects, Not taught, To the whole Section, or Chosen by each child under a
 * named choice ("Second language": Hindi, Sanskrit, French). One Save sends
 * the whole form to app/actions/setup-subjects.ts, which changes only what
 * differs, and keeps each row that is still taught (step 4 hangs teaching
 * groups on them).
 *
 * CHOICE NAMES. A choice name groups the subjects a child picks from, so the
 * spelling must match. The list offers the names this Class already uses in
 * this session, and any new name typed for another subject on the form, so
 * the second and third options of a new choice are picked, not retyped. The
 * action also matches names whatever their case.
 *
 * Keyboard and screen readers: each subject is a group of radios named by the
 * subject. Choosing "Chosen by each child" shows its choice name inside the
 * same group, without moving the focus. A refusal about one subject marks
 * that subject's field and moves the focus to it.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Terms } from "@/lib/terms";
import { saveClassSubjects } from "@/app/actions/setup-subjects";
import { cleanName, sameName } from "@/lib/school/validate";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";
import { PrimaryButton, SecondaryButton } from "../../ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextField, WIDTH } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";
import { subjectsCopy } from "../copy";
import type { TaughtTo } from "../logic";
import CopySubjects from "./CopySubjects";

export type FormSubject = { id: string; name: string; archived: boolean };
export type SavedEntry = { subjectId: string; taughtTo: TaughtTo; choiceBlock: string | null };

type Taught = "none" | TaughtTo;
/** One subject on the form. `choice` is a choice name, NEW_CHOICE, or "" (not yet chosen). */
type Row = { taught: Taught; choice: string; newName: string };

/** The select's value for "A new choice…". Stored names are trimmed, so none can start with a space. */
const NEW_CHOICE = " new";

const alpha = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

/** The form's rows for what is saved. */
function rowsFrom(saved: readonly SavedEntry[]): Record<string, Row> {
  const out: Record<string, Row> = {};
  for (const e of saved) {
    out[e.subjectId] = {
      taught: e.taughtTo,
      choice: e.taughtTo === "by_choice" && e.choiceBlock ? e.choiceBlock : "",
      newName: "",
    };
  }
  return out;
}

const EMPTY: Row = { taught: "none", choice: "", newName: "" };

export default function ClassSubjectsForm({
  school,
  terms,
  session,
  klass,
  subjects,
  saved,
  next,
  others,
  withSubjects,
}: {
  school: string;
  terms: Terms;
  session: { id: string; name: string };
  klass: { id: string; name: string };
  /** The subjects on the form: those offered, and any no longer offered that this Class still has. */
  subjects: FormSubject[];
  /** What is saved for this Class in this session. */
  saved: SavedEntry[];
  /** The next Class in the school's order, for "Save and go to Class V". */
  next: { id: string; name: string } | null;
  /** The school's other Classes, in order. */
  others: { id: string; name: string }[];
  /** The other Classes that have subjects in this session, to copy from. */
  withSubjects: string[];
}) {
  const copy = subjectsCopy(terms);
  const words = copy.classPage;
  const router = useRouter();
  // Only the subjects the admin has changed are kept here. Every other one
  // shows what is saved, read afresh each time the page redraws, so a subject
  // set in another tab meanwhile shows as set and is saved as it is.
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const action = useSetupAction();

  const savedRows = rowsFrom(saved);
  const rowOf = (id: string): Row => rows[id] ?? savedRows[id] ?? EMPTY;

  // The choice names this Class already has in this session, spelled as stored.
  const savedNames = uniqueNames(saved.map((e) => e.choiceBlock));

  /** The choice names offered to one subject: saved ones, new ones typed for other subjects, and its own. */
  function namesFor(id: string): string[] {
    const typed = subjects
      .filter((s) => s.id !== id && rowOf(s.id).taught === "by_choice" && rowOf(s.id).choice === NEW_CHOICE)
      .map((s) => rowOf(s.id).newName);
    const own = rowOf(id).choice;
    return uniqueNames([...savedNames, ...typed, own === NEW_CHOICE ? null : own]).sort(alpha);
  }

  /** Whether a subject's choice name comes from its own text box. */
  function typesNew(id: string, names: readonly string[]): boolean {
    return names.length === 0 || rowOf(id).choice === NEW_CHOICE;
  }

  function resolvedChoice(id: string): string {
    const row = rowOf(id);
    return typesNew(id, namesFor(id)) ? cleanName(row.newName) : cleanName(row.choice);
  }

  function update(id: string, change: Partial<Row>) {
    const from = rowOf(id);
    setRows((prev) => ({ ...prev, [id]: { ...(prev[id] ?? from), ...change } }));
    if (errors[id]) {
      setErrors((prev) => {
        const rest = { ...prev };
        delete rest[id];
        return rest;
      });
    }
  }

  function setTaught(id: string, value: string) {
    const taught = value as Taught;
    const row = rowOf(id);
    if (taught === "by_choice" && row.choice === "") {
      // With one name to hand, it is the likely one; with several, the admin
      // chooses; with none, a new name is typed.
      const names = namesFor(id);
      update(id, { taught, choice: names.length === 1 ? names[0] : names.length === 0 ? NEW_CHOICE : "" });
    } else {
      update(id, { taught });
    }
  }

  function fieldIdFor(id: string): string {
    return typesNew(id, namesFor(id)) ? `new-choice-${id}` : `choice-${id}`;
  }

  /** The subject's choice name field, or, when it has none, its chosen radio. */
  function focusField(id: string) {
    // After this render, so a field that has just appeared can take the
    // focus. A timer, not an animation frame: a tab the browser has put in
    // the background never runs animation frames.
    setTimeout(() => {
      const field =
        document.getElementById(fieldIdFor(id)) ??
        document.querySelector<HTMLInputElement>(`input[name="taught-${id}"]:checked`);
      field?.focus();
    }, 0);
  }

  // What the form would save, subject by subject.
  function entries() {
    return subjects.map((s) => {
      const row = rowOf(s.id);
      const taughtTo = row.taught === "none" ? null : row.taught;
      return { subjectId: s.id, taughtTo, choiceName: taughtTo === "by_choice" ? resolvedChoice(s.id) : null };
    });
  }

  const savedFor = new Map(saved.map((e) => [e.subjectId, e] as const));
  const dirty = entries().some((e) => {
    const was = savedFor.get(e.subjectId);
    if ((was?.taughtTo ?? null) !== e.taughtTo) return true;
    return e.taughtTo === "by_choice" && !sameName(was?.choiceBlock ?? null, e.choiceName);
  });

  function save(goNext: boolean) {
    if (action.pending) return;
    const list = entries();
    const problems: Record<string, string> = {};
    for (const e of list) {
      if (e.taughtTo !== "by_choice") continue;
      const typing = typesNew(e.subjectId, namesFor(e.subjectId));
      if (!e.choiceName) problems[e.subjectId] = typing ? copy.errors.choiceRequired : copy.errors.choiceNotChosen;
      else if (tooLong(e.choiceName, FIELD_LIMITS.choiceName)) problems[e.subjectId] = copy.errors.choiceTooLong;
    }
    const first = subjects.find((s) => problems[s.id]);
    setErrors(problems);
    if (first) {
      focusField(first.id);
      return;
    }
    action.run(
      async () => {
        const result = await saveClassSubjects(school, session.id, klass.id, list);
        if (!result.ok && result.subjectId) {
          setErrors({ [result.subjectId]: result.error });
          focusField(result.subjectId);
        }
        return result;
      },
      {
        doneMessage: goNext ? undefined : words.saved,
        onDone: () => {
          if (goNext && next) router.push(`/${school}/admin/subjects/${next.id}?session=${encodeURIComponent(session.id)}`);
        },
      },
    );
  }

  const options = [
    { value: "none", label: words.options.none },
    { value: "whole_section", label: words.options.whole },
    { value: "by_choice", label: words.options.choice },
  ];
  const fieldErrorShown = Object.keys(errors).length > 0;
  const hasCopyPanels = saved.length > 0 || withSubjects.length > 0;

  return (
    <div
      className={`mt-8 ${hasCopyPanels ? "@min-[44rem]:grid @min-[44rem]:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)] @min-[44rem]:items-start @min-[44rem]:gap-12 @min-[64rem]:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)] @min-[64rem]:gap-16" : ""}`}
    >
      <form
        noValidate
        aria-label={words.formLabel(klass.name, session.name)}
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
        className="min-w-0 max-w-[60rem]"
      >
        <ul className="divide-y divide-border border-y border-border">
          {subjects.map((s) => {
            const row = rowOf(s.id);
            const names = namesFor(s.id);
            const typing = typesNew(s.id, names);
            const selected = row.choice === NEW_CHOICE ? NEW_CHOICE : (names.find((n) => sameName(n, row.choice)) ?? "");
            const error = errors[s.id] ?? null;
            return (
              <li
                key={s.id}
                className="py-4 @min-[64rem]:grid @min-[64rem]:grid-cols-[minmax(10rem,15rem)_minmax(0,1fr)] @min-[64rem]:items-start @min-[64rem]:gap-6"
              >
                {/* The visible name; the group's own legend, hidden, is what a screen reader hears. */}
                <p aria-hidden="true" className="mb-2 flex flex-wrap items-center gap-2 @min-[64rem]:mb-0 @min-[64rem]:min-h-[44px]">
                  <span className="text-[18px] font-medium text-text">{s.name}</span>
                  {s.archived ? (
                    <span className="rounded border border-edge px-1.5 py-0.5 text-[15px] text-muted">
                      {words.archivedTag}
                    </span>
                  ) : null}
                </p>
                <div className="min-w-0 max-w-[34rem]">
                  <ChoiceGroup
                    name={`taught-${s.id}`}
                    legend={s.archived ? words.archivedLegend(s.name) : s.name}
                    legendHidden
                    layout="compact"
                    options={options}
                    value={row.taught}
                    onChange={(v) => setTaught(s.id, v)}
                    readOnly={action.pending}
                  >
                    {row.taught === "by_choice" ? (
                      <div className="mt-3 flex flex-col gap-3">
                        {names.length > 0 ? (
                          <SelectField
                            id={`choice-${s.id}`}
                            label={words.choiceName}
                            value={selected}
                            onChange={(e) => {
                              if (!action.pending) update(s.id, { choice: e.target.value });
                            }}
                            error={typing ? null : error}
                            width={WIDTH.name}
                          >
                            {selected === "" ? <option value="">{words.chooseChoice}</option> : null}
                            {names.map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                            <option value={NEW_CHOICE}>{words.newChoice}</option>
                          </SelectField>
                        ) : null}
                        {typing ? (
                          <TextField
                            id={`new-choice-${s.id}`}
                            label={names.length > 0 ? words.newChoiceName : words.choiceName}
                            hint={words.choiceHint}
                            value={row.newName}
                            onChange={(e) => update(s.id, { newName: e.target.value })}
                            readOnly={action.pending}
                            autoComplete="off"
                            error={error}
                            width={WIDTH.name}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </ChoiceGroup>
                  {row.taught !== "by_choice" && error ? (
                    // No field to tie it to, so it is announced as it appears.
                    <p role="alert" className="mt-2 text-[15px] text-primary-hover">
                      {error}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? words.saving : words.save}
          </PrimaryButton>
          {next ? (
            <SecondaryButton type="button" busy={action.pending} onClick={() => save(true)}>
              {words.saveAndNext(next.name)}
            </SecondaryButton>
          ) : null}
        </div>
        <div className="mt-3">
          <FormMessage error={fieldErrorShown ? null : action.error} done={fieldErrorShown ? null : action.done} />
        </div>
      </form>

      {hasCopyPanels ? (
        <CopySubjects
          school={school}
          terms={terms}
          session={session}
          klass={klass}
          hasOwn={saved.length > 0}
          dirty={dirty}
          others={others}
          withSubjects={withSubjects}
          onCopiedHere={() => {
            // The page redraws with the copied set. Forget every change made
            // on the form, so each subject shows what is now saved; otherwise
            // a later Save would put the old choices back.
            setRows({});
            setErrors({});
          }}
        />
      ) : null}
    </div>
  );
}

/** Names once each, ignoring case, in the first spelling given. */
function uniqueNames(names: readonly (string | null)[]): string[] {
  const out = new Map<string, string>();
  for (const raw of names) {
    const name = cleanName(raw);
    if (name && !out.has(name.toLowerCase())) out.set(name.toLowerCase(), name);
  }
  return [...out.values()];
}
