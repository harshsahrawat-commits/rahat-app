"use client";

/**
 * The Session and terms screen: add the school's academic sessions, change
 * their names and dates, choose the current one, remove one made by mistake,
 * and give each its terms. Every change goes through app/actions/setup-sessions.ts,
 * which the database checks again.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): the focus never falls to
 * the top of the page. Opening an edit form focuses its first field; saving or
 * cancelling returns to the Edit button; adding a term keeps the focus in the
 * form, emptied, so terms can be added in a run; removing something moves the
 * focus to the heading of the list it was in.
 */

import { useEffect, useId, useRef, useState } from "react";
import type { Terms } from "@/lib/terms";
import {
  addSession,
  addTerm,
  makeSessionCurrent,
  removeSession,
  removeTerm,
  updateSession,
  updateTerm,
  type SessionInput,
} from "@/app/actions/setup-sessions";
import { dayWithWeekday, rangeInWords } from "@/lib/school/dates";
import type { SetupResult } from "@/lib/school/setup-result";
import { ADMIN_COPY } from "../copy";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { sessionCopy, type SessionCopy } from "./copy";

export type TermView = { id: string; name: string; startsOn: string; endsOn: string };
export type SessionView = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  current: boolean;
  hasSections: boolean;
  /** Whether any Class has subjects set for it in this session: they go too. */
  hasSubjects: boolean;
  terms: TermView[];
};

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const COMMON = ADMIN_COPY.common;

export default function SessionsManager({
  school,
  sessions,
  terms,
}: {
  school: string;
  sessions: SessionView[];
  terms: Terms;
}) {
  const copy = sessionCopy(terms);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const [focusSession, setFocusSession] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  if (sessions.length === 0) {
    return (
      <section aria-labelledby="first-session" className="mt-10 max-w-[48rem] rounded-md border border-border bg-surface p-5 sm:p-7">
        <h2 id="first-session" className={H2}>
          {copy.first.heading}
        </h2>
        <p className="mt-2 text-[15px] text-muted">{copy.first.note}</p>
        <SessionForm
          idPrefix="first"
          copy={copy}
          submitLabel={copy.add}
          pendingLabel={copy.adding}
          onSubmit={(input) => addSession(school, input)}
          onDone={(r) => setFocusSession(r.id ?? null)}
        />
      </section>
    );
  }

  return (
    <div className="mt-10">
      <h2 ref={listHeading} tabIndex={-1} className={H2}>
        {copy.list.heading}
      </h2>
      <ul className="mt-5 flex flex-col gap-5">
        {sessions.map((s) => (
          <li key={s.id}>
            <SessionCard
              school={school}
              session={s}
              copy={copy}
              focusMe={focusSession === s.id}
              onFocused={() => setFocusSession(null)}
              onRemoved={() => listHeading.current?.focus()}
            />
          </li>
        ))}
      </ul>

      <div className="mt-8">
        {adding ? (
          <section aria-labelledby="another-session" className="max-w-[48rem] rounded-md border border-border bg-surface p-5 sm:p-7">
            <h2 id="another-session" className={H2}>
              {copy.another.heading}
            </h2>
            <p className="mt-2 text-[15px] text-muted">{copy.another.note}</p>
            <SessionForm
              idPrefix="another"
              copy={copy}
              submitLabel={copy.add}
              pendingLabel={copy.adding}
              autoFocus
              onSubmit={(input) => addSession(school, input)}
              onDone={(r) => {
                setAdding(false);
                setFocusSession(r.id ?? null);
              }}
              onCancel={() => setAdding(false)}
            />
          </section>
        ) : (
          <SecondaryButton type="button" onClick={() => setAdding(true)}>
            {copy.another.open}
          </SecondaryButton>
        )}
      </div>
    </div>
  );
}

// ─── one session ─────────────────────────────────────────────────────────────

function SessionCard({
  school,
  session,
  copy,
  focusMe,
  onFocused,
  onRemoved,
}: {
  school: string;
  session: SessionView;
  copy: SessionCopy;
  focusMe: boolean;
  onFocused: () => void;
  onRemoved: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const currentChip = useRef<HTMLSpanElement>(null);
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const makeCurrent = useSetupAction();
  const remove = useSetupAction();
  const headingId = useId();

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

  const isCurrent = session.current;
  useEffect(() => {
    if (isCurrent && makeCurrent.done) currentChip.current?.focus();
  }, [isCurrent, makeCurrent.done]);

  const range = rangeInWords(session.startsOn, session.endsOn);

  return (
    <article
      aria-labelledby={headingId}
      className="rounded-md border border-border bg-surface p-5 sm:p-6 @min-[44rem]:grid @min-[44rem]:grid-cols-[minmax(16rem,24rem)_minmax(0,1fr)] @min-[44rem]:gap-12"
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h3
            id={headingId}
            ref={heading}
            tabIndex={-1}
            className="font-heading font-semibold text-text text-[22px] leading-[1.2] focus:outline-none"
          >
            {session.name}
          </h3>
          {session.current ? (
            <span
              ref={currentChip}
              tabIndex={-1}
              className="rounded border border-text px-2 py-0.5 text-[15px] font-medium text-text focus:outline-none"
            >
              {copy.list.current}
            </span>
          ) : null}
        </div>
        <p className="mt-1 text-[15px] text-muted">{range}</p>

        {editing ? (
          <div className="mt-4">
            <h4 className="sr-only">{copy.list.editHeading(session.name)}</h4>
            <SessionForm
              idPrefix={`edit-${session.id}`}
              copy={copy}
              initial={session}
              submitLabel={COMMON.save}
              pendingLabel={COMMON.saving}
              autoFocus
              onSubmit={(input) => updateSession(school, session.id, input)}
              onDone={() => {
                setEditing(false);
                setReturnFocus(true);
              }}
              onCancel={() => {
                setEditing(false);
                setReturnFocus(true);
              }}
            />
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <TextButton
              ref={editButton}
              type="button"
              aria-label={copy.list.editAria(session.name)}
              onClick={() => setEditing(true)}
            >
              {COMMON.edit}
            </TextButton>
            {session.current ? null : (
              <SecondaryButton
                type="button"
                busy={makeCurrent.pending}
                aria-label={copy.list.makeCurrentAria(session.name)}
                onClick={() =>
                  makeCurrent.run(() => makeSessionCurrent(school, session.id), {
                    doneMessage: copy.list.madeCurrent(session.name),
                  })
                }
              >
                {makeCurrent.pending ? copy.list.makingCurrent : copy.list.makeCurrent}
              </SecondaryButton>
            )}
          </div>
        )}
        <div className="mt-2">
          <FormMessage error={makeCurrent.error} done={makeCurrent.done} />
        </div>

        {editing ? null : (
          <div className="mt-2">
            {session.current ? (
              <p className="text-[15px] text-muted">{copy.list.cannotRemoveCurrent}</p>
            ) : session.hasSections ? (
              <p className="text-[15px] text-muted">{copy.list.cannotRemoveSections}</p>
            ) : (
              <ConfirmRemove
                label={COMMON.remove}
                ariaLabel={copy.list.removeAria(session.name)}
                question={copy.list.removeQuestion(session.name, session.hasSubjects)}
                confirmLabel={COMMON.remove}
                pendingLabel={COMMON.removing}
                cancelLabel={COMMON.cancel}
                pending={remove.pending}
                error={remove.error}
                onConfirm={() => remove.run(() => removeSession(school, session.id), { onDone: onRemoved })}
              />
            )}
          </div>
        )}
      </div>

      <TermsBlock school={school} session={session} copy={copy} />
    </article>
  );
}

// ─── its terms ───────────────────────────────────────────────────────────────

function TermsBlock({ school, session, copy }: { school: string; session: SessionView; copy: SessionCopy }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  const range = rangeInWords(session.startsOn, session.endsOn);

  return (
    <section aria-labelledby={headingId} className="mt-6 min-w-0 border-t border-border pt-5 @min-[44rem]:mt-0 @min-[44rem]:border-t-0 @min-[44rem]:pt-0">
      <h4
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="font-heading font-semibold text-text text-[18px] leading-[1.25] focus:outline-none"
      >
        <span aria-hidden="true">{copy.terms.heading}</span>
        <span className="sr-only">{copy.terms.headingFor(session.name)}</span>
      </h4>
      {session.terms.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">{copy.terms.empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-bg">
          {session.terms.map((t) => (
            <li key={t.id} className="px-4 py-2">
              <TermRow school={school} session={session} term={t} copy={copy} onRemoved={() => heading.current?.focus()} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5">
        <h5 className="text-[15px] font-medium text-text">
          <span aria-hidden="true">{copy.terms.add}</span>
          <span className="sr-only">{copy.terms.addFor(session.name)}</span>
        </h5>
        <p className="mt-1 text-[15px] text-muted">{copy.terms.fitsInside(range)}</p>
        <SessionForm
          idPrefix={`term-${session.id}`}
          copy={copy}
          kind="term"
          session={session}
          submitLabel={copy.terms.submit}
          pendingLabel={copy.adding}
          clearOnDone
          onSubmit={(input) => addTerm(school, session.id, input)}
          doneMessage={(input) => copy.terms.added(input.name.trim())}
        />
      </div>
    </section>
  );
}

function TermRow({
  school,
  session,
  term,
  copy,
  onRemoved,
}: {
  school: string;
  session: SessionView;
  term: TermView;
  copy: SessionCopy;
  onRemoved: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const remove = useSetupAction();

  useEffect(() => {
    if (!editing && returnFocus) {
      editButton.current?.focus();
      setReturnFocus(false);
    }
  }, [editing, returnFocus]);

  if (editing) {
    return (
      <div className="py-2">
        <SessionForm
          idPrefix={`edit-term-${term.id}`}
          copy={copy}
          kind="term"
          session={session}
          initial={term}
          submitLabel={COMMON.save}
          pendingLabel={COMMON.saving}
          autoFocus
          onSubmit={(input) => updateTerm(school, term.id, input)}
          onDone={() => {
            setEditing(false);
            setReturnFocus(true);
          }}
          onCancel={() => {
            setEditing(false);
            setReturnFocus(true);
          }}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6">
      <p className="text-[15px] text-text">
        <span className="font-medium">{term.name}</span>
        <span className="text-muted"> · {rangeInWords(term.startsOn, term.endsOn)}</span>
      </p>
      <div className="flex flex-wrap items-center gap-x-4">
        <TextButton ref={editButton} type="button" aria-label={copy.terms.editAria(term.name)} onClick={() => setEditing(true)}>
          {COMMON.edit}
        </TextButton>
        <ConfirmRemove
          label={COMMON.remove}
          ariaLabel={copy.terms.removeAria(term.name)}
          question={copy.terms.removeQuestion(term.name, session.name)}
          confirmLabel={COMMON.remove}
          pendingLabel={COMMON.removing}
          cancelLabel={COMMON.cancel}
          pending={remove.pending}
          error={remove.error}
          onConfirm={() => remove.run(() => removeTerm(school, term.id), { onDone: onRemoved })}
        />
      </div>
    </div>
  );
}

// ─── the form for a session or a term ────────────────────────────────────────

function SessionForm({
  idPrefix,
  copy,
  kind = "session",
  session,
  initial,
  submitLabel,
  pendingLabel,
  autoFocus,
  clearOnDone,
  onSubmit,
  onDone,
  onCancel,
  doneMessage,
}: {
  idPrefix: string;
  copy: SessionCopy;
  kind?: "session" | "term";
  /** For a term: its session, whose dates bound the date boxes. */
  session?: SessionView;
  initial?: { name: string; startsOn: string; endsOn: string };
  submitLabel: string;
  pendingLabel: string;
  autoFocus?: boolean;
  /** Empty the form after a save and keep the focus in it (adding in a run). */
  clearOnDone?: boolean;
  onSubmit: (input: SessionInput) => Promise<SetupResult>;
  onDone?: (result: Extract<SetupResult, { ok: true }>) => void;
  onCancel?: () => void;
  doneMessage?: (input: SessionInput) => string;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [startsOn, setStartsOn] = useState(initial?.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(initial?.endsOn ?? "");
  const [field, setField] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();

  useEffect(() => {
    if (autoFocus) nameRef.current?.focus();
  }, [autoFocus]);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const input = { name, startsOn, endsOn };
    setField(null);
    action.run(
      async () => {
        const result = await onSubmit(input);
        if (!result.ok) {
          const at = result.field === "name" ? "name" : result.field ? "dates" : null;
          setField(at);
          // The field is already on the page, so move to it now: an animation
          // frame never comes in a tab the browser has put in the background.
          if (at) (at === "name" ? nameRef.current : startRef.current)?.focus();
        }
        return result;
      },
      {
        doneMessage: doneMessage ? doneMessage(input) : clearOnDone ? undefined : ADMIN_COPY.common.saved,
        onDone: (result) => {
          if (clearOnDone) {
            setName("");
            setStartsOn("");
            setEndsOn("");
            nameRef.current?.focus();
          }
          onDone?.(result);
        },
      },
    );
  }

  const isTerm = kind === "term";
  const nameError = field === "name" ? action.error : null;
  const datesError = field === "dates" ? action.error : null;

  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <TextField
          ref={nameRef}
          id={`${idPrefix}-name`}
          label={copy.fields.name}
          after={isTerm ? undefined : copy.fields.nameHint}
          placeholder={isTerm ? copy.terms.namePlaceholder : copy.fields.namePlaceholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={nameError}
          width="w-full sm:w-[12rem]"
          frameClassName="w-full sm:w-auto"
        />
        <TextField
          ref={startRef}
          id={`${idPrefix}-starts`}
          type="date"
          label={copy.fields.startsOn}
          value={startsOn}
          min={session?.startsOn}
          max={session?.endsOn}
          onChange={(e) => setStartsOn(e.target.value)}
          readOnly={action.pending}
          error={datesError}
          after={dayWithWeekday(startsOn)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
        <TextField
          id={`${idPrefix}-ends`}
          type="date"
          label={copy.fields.endsOn}
          value={endsOn}
          min={startsOn || session?.startsOn}
          max={session?.endsOn}
          onChange={(e) => setEndsOn(e.target.value)}
          readOnly={action.pending}
          after={dayWithWeekday(endsOn)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? pendingLabel : submitLabel}
        </PrimaryButton>
        {onCancel ? (
          <TextButton type="button" onClick={onCancel}>
            {COMMON.cancel}
          </TextButton>
        ) : null}
      </div>
      <FormMessage error={field ? null : action.error} done={action.done} />
    </form>
  );
}
