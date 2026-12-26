"use client";

/**
 * The form a teacher sets homework with, and the same one to change a piece
 * (the owner, 22 December 2026): the classes, the words, any worksheets and
 * photos (HomeworkFiles.tsx), and the day it is due. It starts with her only
 * class ticked, when she has one, and the first school day after today for
 * the classes ticked, until she picks a day.
 *
 * A day that will not do (a Sunday, a day the calendar closes for that
 * Class) is said under the box as soon as it is picked, for the class it
 * will not do for; the database refuses it too (lib/homework/due-days.ts).
 *
 * Saving opens the Homework page by a full page load, not an in-app move: in
 * Next.js 15.5 a move made right after a save can stall on the old page
 * (#252). The form stays busy until the page has gone, and the browser's Back
 * loads it fresh. A page she presses meanwhile opens as soon as the save is
 * answered, and then the Homework page doesn't: it would take away what she
 * begins there (#1959). The page she opened may have been read before the save
 * was kept, so it is read once more. The same homework sent again keeps its key, so a
 * second press, or one after a lost connection, cannot set it twice. While
 * saving, the fields and the button stay as they are and ignore presses
 * (busy) instead of being disabled, so the keyboard keeps its place (#121).
 */

import { useRouter } from "next/navigation";
import { startTransition as holdPages, useEffect, useId, useRef, useState, useTransition } from "react";
import { changeHomework, deleteHomework, setHomework, type HomeworkResult } from "@/app/actions/homework";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import { PrimaryButton } from "@/app/[school]/admin/ui/buttons";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import type { AddedFile } from "@/components/documents/AddFiles";
import { FormMessage, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { dueDayProblem, startingDueDay } from "@/lib/homework/due-days";
import { HOMEWORK_CLASSES_MAX, HOMEWORK_MAX, changedFiles } from "@/lib/homework/rules";
import { dayNamed } from "@/lib/recheck/copy";
import HomeworkFiles from "./HomeworkFiles";
import { useFormAtWork } from "./OneAtATime";
import { HOMEWORK_COPY } from "./copy";
import { marksKept } from "./marks";
import type { HomeworkClass } from "./read";
import { holdUnsaved, readAgain } from "./read-again";

const COPY = HOMEWORK_COPY.form;
const ONE = HOMEWORK_COPY.one;

/** How long the next page may take before a page pressed meanwhile opens after all. */
const HELD_AT_MOST_MS = 30_000;

/**
 * Opens a page by a full page load. One pressed while it loads would open and
 * then be taken away again, so it is held back: React shows no other page
 * until this transition ends, and the loaded page ends it. So does stopping the
 * load or going Back: nothing would take a page away any more.
 */
function load(address: string) {
  window.location.assign(address);
  // Not every browser has it yet; there a stopped load waits the time out.
  const { navigation } = window as Window & { navigation?: EventTarget };
  holdPages(
    () =>
      new Promise<void>((done) => {
        setTimeout(done, HELD_AT_MOST_MS);
        navigation?.addEventListener("navigateerror", () => done(), { once: true });
        window.addEventListener("popstate", () => done(), { once: true });
      }),
  );
}

type Props = {
  slug: string;
  /** Where a save leads back to. */
  back: string;
} & (
  | { mode: "set"; classes: HomeworkClass[] }
  /** One piece, in the class it was set for, and how many families handed something in for it. */
  | { mode: "change"; of: HomeworkClass; piece: { id: string; body: string; dueOn: string; changedAt: string | null; files: AddedFile[] }; handedIn: number }
);

export default function HomeworkForm(props: Props) {
  const { slug, back } = props;
  const router = useRouter();
  const id = useId();
  // The key of the homework in hand: the same classes, words and day sent
  // again, when the first may have been saved and only its answer lost, keep
  // it; anything else is new homework with a new key.
  const attempt = useRef<{ key: string; what: string } | null>(null);
  const classes = props.mode === "set" ? props.classes : [props.of];
  // The piece as she opened it, kept while Rahat reads the page again under her: the words here
  // stay hers, so her save must still say which ones she changed, or it would pass over a colleague's.
  const [opened] = useState(props.mode === "change" ? props.piece : null);
  const [chosen, setChosen] = useState<string[]>(classes.length === 1 ? [classes[0]!.id] : []);
  const [body, setBody] = useState(opened?.body ?? "");
  const [files, setFiles] = useState<AddedFile[]>(opened?.files.map((f) => ({ fileId: f.fileId, name: f.name })) ?? []);
  const [adding, setAdding] = useState(false);
  /** The day she picked, or null while the form still offers one. */
  const [picked, setPicked] = useState<string | null>(opened?.dueOn ?? null);
  const ticked = classes.filter((c) => chosen.includes(c.id));
  const dueOn = picked ?? startingDueDay(ticked.map((c) => c.days), classes.map((c) => c.days)) ?? "";
  const [pending, startTransition] = useTransition();
  /** Saved or deleted, with this form still on the screen: the next page is loading. */
  const [leaving, setLeaving] = useState(false);
  /** The page a save or a delete was kept on, once it was. */
  const keptOn = useRef<string | null>(null);
  /** This form has left the screen. */
  const gone = useRef(false);
  const [error, setError] = useState<string | null>(null);
  /** Why a delete was refused, said in its own box and never beside Save. */
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const busy = pending || leaving;
  const formAtWork = useFormAtWork();
  const unsaved =
    adding ||
    body !== (opened?.body ?? "") ||
    picked !== (opened?.dueOn ?? null) ||
    changedFiles(opened?.files.map((f) => f.fileId) ?? [], files.map((f) => f.fileId)) !== null;

  useEffect(() => (unsaved ? holdUnsaved() : undefined), [unsaved]);

  // Runs once the end of a save is on the screen, and only then is it known
  // whether she pressed another page meanwhile: React shows both together, so
  // the address is that page's. The same address without this form is a delete,
  // whose answer can draw the page again without the piece.
  useEffect(
    () => () => {
      if (keptOn.current === null) return;
      const stayed = keptOn.current === window.location.pathname;
      keptOn.current = null;
      if (stayed) load(back);
      // Read while the save was on its way, the page she opened can still show the old words.
      else readAgain(() => router.refresh());
    },
    [leaving, back, router],
  );
  useEffect(() => {
    gone.current = false;
    return () => void (gone.current = true);
  }, []);

  // The browser's Back can show this page as it was left, frozen on "Saving…".
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  /** Why the day picked will not do, for the first class it will not do for; the day a piece already has always stands. */
  function dayProblem(): string | null {
    if (dueOn === "" || dueOn === opened?.dueOn) return null;
    for (const c of ticked) {
      const problem = dueDayProblem(c.days, dueOn);
      if (problem) return HOMEWORK_COPY.dueDay(problem, dueOn, c.label);
    }
    return null;
  }
  const dueError = dayProblem();

  function run(save: () => Promise<HomeworkResult>, refused = setError) {
    if (busy) return;
    refused(null);
    formAtWork.current = true;
    const page = window.location.pathname;
    startTransition(async () => {
      // A mark that could not be kept has its reason beside the child, which leaving the page would take away.
      if (opened && !(await marksKept(opened.id)) && refused === setError) {
        formAtWork.current = false;
        return;
      }
      let result: HomeworkResult;
      try {
        result = await save();
      } catch {
        // The request itself failed: said here, with the words still in the box, never as the app's error page (#1016).
        result = { ok: false, error: HOMEWORK_COPY.refusals.tryAgain };
      }
      if (!result.ok) {
        formAtWork.current = false;
        refused(result.error);
        return;
      }
      // A page she pressed before Save isn't held back by it: it can have taken this form away already, and shows the old words.
      if (gone.current) return readAgain(() => router.refresh());
      keptOn.current = page;
      startTransition(() => setLeaving(true));
    });
  }

  function submit() {
    if (busy || adding || dueError) return;
    if (chosen.length === 0) return setError(HOMEWORK_COPY.refusals.noClasses);
    if (chosen.length > HOMEWORK_CLASSES_MAX) return setError(HOMEWORK_COPY.refusals.tooManyClasses);
    if (body.trim() === "") return setError(HOMEWORK_COPY.refusals.empty);
    if (dueOn === "") return setError(HOMEWORK_COPY.refusals.noDueDay);
    const fileIds = files.map((f) => f.fileId);
    if (opened) {
      const { id: homeworkId, changedAt, files: saved } = opened;
      return run(() => changeHomework(slug, { homeworkId, changedAt, body, dueOn, fileIds: changedFiles(saved.map((f) => f.fileId), fileIds) }));
    }
    const piece = { body, dueOn, fileIds };
    const what = JSON.stringify([[...chosen].sort(), piece]);
    if (attempt.current?.what !== what) attempt.current = { key: crypto.randomUUID(), what };
    const { key } = attempt.current;
    run(() => setHomework(slug, { key, classIds: chosen, ...piece }));
  }

  const days = classes.map((c) => c.days);
  return (
    // The form says itself why a day will not do; the browser's own check
    // would also refuse the day a piece already has once it has come.
    <form
      noValidate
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
        onChange={(e) => setPicked(e.target.value)}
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
            note={ONE.removeNote(props.of.label, props.handedIn)}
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
