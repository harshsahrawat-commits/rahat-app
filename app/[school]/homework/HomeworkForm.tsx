"use client";

/**
 * The form a teacher sets homework with, and the same one to change a piece
 * (the owner, 22 December 2026): the classes, the words, any worksheets and
 * photos (HomeworkFiles.tsx), and the day it is due. It starts with her only class ticked, when she has one, and the first
 * school day after today.
 *
 * A day that will not do (a Sunday, a day the calendar closes for that
 * Class) is said under the box as soon as it is picked, for the class it
 * will not do for; the database refuses it too (lib/homework/due-days.ts).
 *
 * Saving opens the Homework page by a full page load, not an in-app move: in
 * Next.js 15.5 a move made right after a save can stall on the old page
 * (#252). The form stays busy until the page has gone, and carries a key of
 * its own, so a second press cannot set the same homework twice. While
 * saving, the fields and the button stay as they are and ignore presses
 * (busy) instead of being disabled, so the keyboard keeps its place (#121).
 */

import { useId, useState, useTransition } from "react";
import { changeHomework, deleteHomework, setHomework, type HomeworkResult } from "@/app/actions/homework";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { FormMessage, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { dueDayProblem, firstDueDay } from "@/lib/homework/due-days";
import { HOMEWORK_MAX } from "@/lib/homework/rules";
import { dayNamed } from "@/lib/recheck/copy";
import HomeworkFiles, { type FormFile } from "./HomeworkFiles";
import { HOMEWORK_COPY } from "./copy";
import type { HomeworkClass } from "./read";

const COPY = HOMEWORK_COPY.form;
const ONE = HOMEWORK_COPY.one;

type Props = {
  slug: string;
  /** Where a save leads back to. */
  back: string;
} & (
  | { mode: "set"; classes: HomeworkClass[] }
  /** One piece, in the class it was set for. */
  | { mode: "change"; of: HomeworkClass; piece: { id: string; body: string; dueOn: string; files: FormFile[] } }
);

export default function HomeworkForm(props: Props) {
  const { slug, back } = props;
  const id = useId();
  const [key] = useState(() => crypto.randomUUID());
  const classes = props.mode === "set" ? props.classes : [props.of];
  const [chosen, setChosen] = useState<string[]>(classes.length === 1 ? [classes[0]!.id] : []);
  const [body, setBody] = useState(props.mode === "change" ? props.piece.body : "");
  const [files, setFiles] = useState<FormFile[]>(props.mode === "change" ? props.piece.files.map((f) => ({ fileId: f.fileId, name: f.name })) : []);
  const [adding, setAdding] = useState(false);
  const [dueOn, setDueOn] = useState(props.mode === "change" ? props.piece.dueOn : (firstDueDay(classes.map((c) => c.days)) ?? ""));
  const [pending, startTransition] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Why a delete was refused, said in its own box and never beside Save. */
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const busy = pending || leaving;

  /** Why the day picked will not do, for the first class it will not do for; the day a piece already has always stands. */
  function dayProblem(): string | null {
    if (dueOn === "" || (props.mode === "change" && dueOn === props.piece.dueOn)) return null;
    for (const c of classes) {
      if (!chosen.includes(c.id)) continue;
      const problem = dueDayProblem(c.days, dueOn);
      if (problem) return HOMEWORK_COPY.dueDay(problem, dueOn, c.label);
    }
    return null;
  }
  const dueError = dayProblem();

  function run(save: () => Promise<HomeworkResult>, refused = setError) {
    if (busy) return;
    refused(null);
    startTransition(async () => {
      const result = await save();
      if (!result.ok) {
        refused(result.error);
        return;
      }
      setLeaving(true);
      window.location.assign(back);
    });
  }

  function submit() {
    if (busy || adding || dueError) return;
    if (chosen.length === 0) return setError(HOMEWORK_COPY.refusals.noClasses);
    if (body.trim() === "") return setError(HOMEWORK_COPY.refusals.empty);
    if (dueOn === "") return setError(HOMEWORK_COPY.refusals.noDueDay);
    const piece = { body, dueOn, fileIds: files.map((f) => f.fileId) };
    run(() =>
      props.mode === "set" ? setHomework(slug, { key, classIds: chosen, ...piece }) : changeHomework(slug, { homeworkId: props.piece.id, ...piece }),
    );
  }

  const days = classes.map((c) => c.days);
  return (
    <form
      className="mt-4 flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {props.mode === "set" ? (
        <fieldset>
          <legend className="text-[15px] font-medium text-text">{COPY.classes}</legend>
          {classes.length > 1 ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{COPY.classesHint}</p> : null}
          <ul className="mt-2 flex flex-wrap gap-2">
            {classes.map((c) => {
              const on = chosen.includes(c.id);
              return (
                <li key={c.id}>
                  <CheckChip checked={on} readOnly={busy} onChange={() => setChosen((all) => (on ? all.filter((x) => x !== c.id) : [...all, c.id]))}>
                    {c.label}
                  </CheckChip>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}
      <div>
        <TextAreaField
          id={`${id}-body`}
          label={COPY.body}
          hint={COPY.bodyHint}
          value={body}
          maxLength={HOMEWORK_MAX}
          rows={6}
          width="w-full"
          readOnly={busy}
          onChange={(e) => setBody(e.target.value)}
          className="min-h-[9rem] resize-y"
        />
        <p className="mt-1.5 text-[15px] text-muted tabular-nums">{COPY.characters(body.length)}</p>
      </div>
      <HomeworkFiles
        slug={slug}
        files={files}
        onChange={setFiles}
        adding={adding}
        onAdding={setAdding}
        saved={props.mode === "change" ? props.piece.files.map((f) => f.fileId) : []}
        readOnly={busy}
      />
      <TextField
        id={`${id}-due`}
        type="date"
        label={COPY.due}
        value={dueOn}
        min={days.map((d) => d.first).sort()[0]}
        max={days.map((d) => d.last).sort().at(-1)}
        width={WIDTH.date}
        readOnly={busy}
        error={dueError}
        after={dueOn && !dueError ? dayNamed(dueOn) : undefined}
        onChange={(e) => setDueOn(e.target.value)}
      />
      {props.mode === "change" ? <p className="text-[15px] leading-[1.5] text-muted">{ONE.keep}</p> : null}
      <div className="flex flex-wrap items-center gap-4">
        <PrimaryButton type="submit" busy={busy || adding}>
          {props.mode === "set" ? (busy ? COPY.setting : COPY.set) : busy ? COPY.saving : COPY.save}
        </PrimaryButton>
        {props.mode === "change" ? (
          <ConfirmDelete
            label={ONE.remove}
            ariaLabel={ONE.removeAria}
            what={ONE.removeWhat(props.of.label)}
            note={ONE.removeNote(props.of.label)}
            pending={busy}
            error={deleteError}
            onConfirm={() => run(() => deleteHomework(slug, props.piece.id), setDeleteError)}
            onCancel={() => setDeleteError(null)}
          />
        ) : null}
      </div>
      <FormMessage error={error} />
    </form>
  );
}
