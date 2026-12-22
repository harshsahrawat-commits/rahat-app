"use client";

/**
 * The left-hand side of the Subjects page: the school's own list of subjects.
 * The admin adds several at once, renames one, removes one added by mistake,
 * stops offering one the school no longer teaches, and offers one again.
 * Every change goes through app/actions/setup-subjects.ts, which the database
 * checks again.
 *
 * WHICH WAY OUT A SUBJECT HAS. A subject taught in no Class, in any session,
 * can be removed. One taught only in sessions that have ended can be stopped:
 * it stays in those sessions and is no longer offered. One still taught in a
 * session that has not ended can be neither, and the row says where it is
 * taught, so the admin knows what to change first.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): opening an edit form
 * focuses its first field, and saving or cancelling returns to Edit. Adding
 * empties the box and keeps the focus in it. A subject that leaves the list
 * (removed or stopped) sends the focus to the list's heading; one offered
 * again takes the focus in the list. Each of these is also said in the list's
 * status line.
 */

import { useEffect, useId, useRef, useState } from "react";
import type { Terms } from "@/lib/terms";
import {
  addSubjects,
  archiveSubject,
  removeSubject,
  restoreSubject,
  updateSubject,
} from "@/app/actions/setup-subjects";
import { ADMIN_COPY } from "../copy";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { FormMessage, TextAreaField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { subjectsCopy, type SubjectsCopy } from "./copy";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { focusAfterDelete } from "@/components/app/focus-after-delete";

export type SubjectView = {
  id: string;
  name: string;
  shortName: string | null;
  /** The Classes it is taught in, in the session the page shows; null when there is no session. */
  shownCount: number | null;
  /** Whether any Class, in any session, has it: then it cannot be removed. */
  taughtAnywhere: boolean;
  /** The sessions not yet ended that teach it, oldest first: while there are any, it cannot be stopped. */
  stillTaught: { sessionId: string; session: string; count: number }[];
};

export type ArchivedSubjectView = { id: string; name: string };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const COMMON = ADMIN_COPY.common;

export default function SubjectsManager({
  school,
  terms,
  subjects,
  archived,
  shownSession,
}: {
  school: string;
  terms: Terms;
  /** The subjects the school offers, by name. */
  subjects: SubjectView[];
  /** The ones it no longer offers, by name. */
  archived: ArchivedSubjectView[];
  /** The session the page shows (for "Taught in 3 Classes in 2026-27"), or null. */
  shownSession: { id: string; name: string } | null;
}) {
  const copy = subjectsCopy(terms);
  const heading = useRef<HTMLHeadingElement>(null);
  const [announce, setAnnounce] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  function left(message: string) {
    setAnnounce(message);
    focusAfterDelete(heading.current);
  }

  return (
    <section aria-labelledby="your-subjects" className="min-w-0">
      <h2 id="your-subjects" ref={heading} tabIndex={-1} className={H2}>
        {copy.list.heading}
      </h2>

      <AddSubjectsForm school={school} copy={copy} onAdded={() => setAnnounce(null)} />

      <div className="mt-6">
        <FormMessage done={announce} />
      </div>
      {subjects.length === 0 ? (
        <p className="mt-2 text-[15px] leading-[1.55] text-muted">{copy.list.empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-surface">
          {subjects.map((s) => (
            <li key={s.id} className="px-4 py-3 sm:px-5">
              <SubjectRow
                school={school}
                subject={s}
                copy={copy}
                shownSession={shownSession}
                focusMe={focusId === s.id}
                onFocused={() => setFocusId(null)}
                onLeft={left}
              />
            </li>
          ))}
        </ul>
      )}

      {archived.length > 0 ? (
        <ArchivedSubjects
          school={school}
          subjects={archived}
          copy={copy}
          onRestored={(id, name) => {
            setAnnounce(copy.list.restored(name));
            setFocusId(id);
          }}
        />
      ) : null}
    </section>
  );
}

// ─── adding subjects ─────────────────────────────────────────────────────────

function AddSubjectsForm({ school, copy, onAdded }: { school: string; copy: SubjectsCopy; onAdded: () => void }) {
  const [text, setText] = useState("");
  const [atField, setAtField] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const action = useSetupAction();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = text;
    setAtField(false);
    setSummary(null);
    action.run(
      async () => {
        const result = await addSubjects(school, typed);
        if (!result.ok) {
          if (result.field) {
            setAtField(true);
            setTimeout(() => box.current?.focus(), 0);
          }
          return result;
        }
        setSummary(copy.list.addResult(result));
        return result;
      },
      {
        onDone: () => {
          setText("");
          onAdded();
          box.current?.focus();
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-3">
      <TextAreaField
        ref={box}
        id="add-subjects"
        label={copy.list.addLabel}
        hint={copy.list.addHint}
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={action.pending}
        error={atField ? action.error : null}
        width="w-full"
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? copy.list.adding : copy.list.add}
        </PrimaryButton>
      </div>
      <FormMessage error={atField ? null : action.error} done={summary} />
    </form>
  );
}

// ─── one subject ─────────────────────────────────────────────────────────────

function SubjectRow({
  school,
  subject,
  copy,
  shownSession,
  focusMe,
  onFocused,
  onLeft,
}: {
  school: string;
  subject: SubjectView;
  copy: SubjectsCopy;
  shownSession: { id: string; name: string } | null;
  focusMe: boolean;
  onFocused: () => void;
  /** The subject has left the list (removed or stopped): say so and move the focus. */
  onLeft: (message: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const remove = useSetupAction();
  const archive = useSetupAction();

  useEffect(() => {
    if (focusMe) {
      heading.current?.focus();
      onFocused();
    }
  }, [focusMe, onFocused]);

  useEffect(() => {
    if (!editing && returnFocus) {
      editButton.current?.focus();
      setReturnFocus(false);
    }
  }, [editing, returnFocus]);

  const blocked = subject.stillTaught;
  // The count for the shown session, unless the "still taught" line already says it.
  const countLine =
    shownSession && subject.shownCount !== null && !blocked.some((b) => b.sessionId === shownSession.id)
      ? copy.list.taughtIn(subject.shownCount, shownSession.name)
      : null;

  function closeEdit() {
    setEditing(false);
    setReturnFocus(true);
  }

  return (
    <div className="min-w-0">
      <h3
        ref={heading}
        tabIndex={-1}
        className="text-[18px] font-medium leading-[1.4] text-text focus:outline-none"
      >
        {subject.name}
      </h3>
      {subject.shortName ? <p className="text-[15px] text-muted">{copy.list.shortName(subject.shortName)}</p> : null}
      {countLine ? <p className="text-[15px] text-muted">{countLine}</p> : null}
      {blocked.length > 0 ? (
        <p className="mt-0.5 text-[15px] leading-[1.5] text-muted">
          {copy.list.stillTaught(blocked.map((b) => ({ count: b.count, session: b.session })))}
        </p>
      ) : null}

      {editing ? (
        <div className="mt-3">
          <h4 className="sr-only">{copy.list.editHeading(subject.name)}</h4>
          <SubjectForm
            school={school}
            subject={subject}
            copy={copy}
            onDone={closeEdit}
            onCancel={closeEdit}
          />
        </div>
      ) : (
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
          <TextButton
            ref={editButton}
            type="button"
            aria-label={copy.list.editAria(subject.name)}
            onClick={() => setEditing(true)}
          >
            {copy.list.edit}
          </TextButton>
          {!subject.taughtAnywhere ? (
            <ConfirmDelete
              label={copy.list.remove}
              ariaLabel={copy.list.removeAria(subject.name)}
              what={subject.name}
              note={copy.list.removeNote}
              pending={remove.pending}
              error={remove.error}
              onConfirm={() =>
                remove.run(() => removeSubject(school, subject.id), {
                  onDone: () => onLeft(copy.list.removed(subject.name)),
                })
              }
            />
          ) : blocked.length === 0 ? (
            <ConfirmRemove
              label={copy.list.archive}
              ariaLabel={copy.list.archiveAria(subject.name)}
              question={copy.list.archiveQuestion(subject.name)}
              confirmLabel={copy.list.archive}
              pendingLabel={copy.list.archiving}
              cancelLabel={COMMON.cancel}
              pending={archive.pending}
              error={archive.error}
              onConfirm={() =>
                archive.run(() => archiveSubject(school, subject.id), {
                  onDone: () => onLeft(copy.list.archived(subject.name)),
                })
              }
            />
          ) : null}
        </div>
      )}
    </div>
  );
}

function SubjectForm({
  school,
  subject,
  copy,
  onDone,
  onCancel,
}: {
  school: string;
  subject: SubjectView;
  copy: SubjectsCopy;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(subject.name);
  const [shortName, setShortName] = useState(subject.shortName ?? "");
  const [field, setField] = useState<"name" | "shortName" | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const shortRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setField(null);
    action.run(
      async () => {
        const result = await updateSubject(school, subject.id, { name, shortName: shortName || null });
        if (!result.ok) {
          const at = result.field === "name" || result.field === "shortName" ? result.field : null;
          setField(at);
          if (at) setTimeout(() => (at === "name" ? nameRef.current : shortRef.current)?.focus(), 0);
        }
        return result;
      },
      { onDone },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <TextField
          ref={nameRef}
          id={`${idBase}-name`}
          label={copy.list.fields.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={field === "name" ? action.error : null}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        />
        <TextField
          ref={shortRef}
          id={`${idBase}-short`}
          label={copy.list.fields.shortName}
          hint={copy.list.fields.shortNameHint}
          value={shortName}
          onChange={(e) => setShortName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={field === "shortName" ? action.error : null}
          width={WIDTH.short}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? COMMON.saving : COMMON.save}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel}>
          {COMMON.cancel}
        </TextButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}

// ─── subjects no longer offered ──────────────────────────────────────────────

function ArchivedSubjects({
  school,
  subjects,
  copy,
  onRestored,
}: {
  school: string;
  subjects: ArchivedSubjectView[];
  copy: SubjectsCopy;
  onRestored: (id: string, name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div className="mt-8">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded text-[18px] font-medium text-text hover:underline underline-offset-4 cursor-pointer"
        >
          <span aria-hidden="true" className="inline-block w-3 text-muted">
            {open ? "▾" : "▸"}
          </span>
          {copy.list.archivedToggle(subjects.length)}
        </button>
      </h3>
      <div id={panelId} hidden={!open}>
        <p className="mt-1 text-[15px] leading-[1.5] text-muted">{copy.list.archivedNote}</p>
        <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-bg">
          {subjects.map((s) => (
            <li key={s.id} className="px-4 py-2 sm:px-5">
              <ArchivedRow school={school} subject={s} copy={copy} onRestored={onRestored} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ArchivedRow({
  school,
  subject,
  copy,
  onRestored,
}: {
  school: string;
  subject: ArchivedSubjectView;
  copy: SubjectsCopy;
  onRestored: (id: string, name: string) => void;
}) {
  const restore = useSetupAction();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h4 className="text-[15px] text-text">{subject.name}</h4>
      <SecondaryButton
        type="button"
        busy={restore.pending}
        aria-label={copy.list.restoreAria(subject.name)}
        onClick={() =>
          restore.run(() => restoreSubject(school, subject.id), {
            onDone: () => onRestored(subject.id, subject.name),
          })
        }
      >
        {restore.pending ? copy.list.restoring : copy.list.restore}
      </SecondaryButton>
      <div className="w-full">
        <FormMessage error={restore.error} />
      </div>
    </div>
  );
}
