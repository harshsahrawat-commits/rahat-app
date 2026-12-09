"use client";

/**
 * Setting up fifteen Classes one by one is slow when most of them study the
 * same subjects. Two shortcuts sit beside a Class's form: copy its saved
 * subjects to other Classes, or start it from another Class that already has
 * them. Both replace what the target Class has in this session, so both say
 * exactly which Classes change before anything is written. Rows for subjects
 * both Classes have are kept, not re-made (see copyClassSubjects).
 *
 * Keyboard and screen readers: the confirm step is the kit's ConfirmRemove,
 * which moves the focus to Cancel and back. After a copy, the panel's heading
 * takes the focus and its status line says what was copied.
 */

import { useId, useRef, useState } from "react";
import type { Terms } from "@/lib/terms";
import { copyClassSubjects } from "@/app/actions/setup-subjects";
import { ADMIN_COPY } from "../../copy";
import { ConfirmRemove, SecondaryButton, TextButton } from "../../ui/buttons";
import { FormMessage, SelectField, WIDTH } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";
import { subjectsCopy, type SubjectsCopy } from "../copy";

type Named = { id: string; name: string };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.25] focus:outline-none";
const CARD = "rounded-md border border-border bg-surface p-5 sm:p-6";

export default function CopySubjects({
  school,
  terms,
  session,
  klass,
  hasOwn,
  dirty,
  others,
  withSubjects,
  onCopiedHere,
}: {
  school: string;
  terms: Terms;
  session: Named;
  klass: Named;
  /** Whether this Class has subjects saved in this session (there is something to copy, or to replace). */
  hasOwn: boolean;
  /** Whether the form beside it has changes not yet saved. */
  dirty: boolean;
  others: Named[];
  withSubjects: string[];
  onCopiedHere: () => void;
}) {
  const copy = subjectsCopy(terms);
  const sources = others.filter((c) => withSubjects.includes(c.id));
  return (
    <div className="mt-12 grid gap-4 @min-[34rem]:grid-cols-2 @min-[44rem]:mt-0 @min-[44rem]:grid-cols-1">
      {hasOwn && others.length > 0 ? (
        <CopyToOthers school={school} copy={copy} session={session} klass={klass} dirty={dirty} others={others} />
      ) : null}
      {sources.length > 0 ? (
        <StartFrom
          school={school}
          copy={copy}
          session={session}
          klass={klass}
          hasOwn={hasOwn}
          sources={sources}
          onCopiedHere={onCopiedHere}
        />
      ) : null}
    </div>
  );
}

function CopyToOthers({
  school,
  copy,
  session,
  klass,
  dirty,
  others,
}: {
  school: string;
  copy: SubjectsCopy;
  session: Named;
  klass: Named;
  dirty: boolean;
  others: Named[];
}) {
  const words = copy.classPage.copyTo;
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [round, setRound] = useState(0);
  const [nothingChosen, setNothingChosen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const action = useSetupAction();
  const headingId = useId();
  const hintId = useId();

  const targets = others.filter((c) => chosen.has(c.id));
  const names = targets.map((c) => c.name);

  function toggle(id: string, on: boolean) {
    if (action.pending) return;
    setNothingChosen(false);
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function choose(all: boolean) {
    if (action.pending) return;
    setNothingChosen(false);
    setChosen(new Set(all ? others.map((c) => c.id) : []));
  }

  function confirm() {
    const copied = names;
    setDone(null);
    action.run(() => copyClassSubjects(school, session.id, klass.id, targets.map((c) => c.id)), {
      onDone: () => {
        setChosen(new Set());
        // A fresh ConfirmRemove: its question has been answered.
        setRound((r) => r + 1);
        setDone(words.done(copied));
        heading.current?.focus();
      },
    });
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} ref={heading} tabIndex={-1} className={H2}>
        {words.heading}
      </h2>
      <p id={hintId} className="mt-2 text-[15px] leading-[1.5] text-muted">
        {words.hint(klass.name)}
      </p>
      {dirty ? <p className="mt-2 text-[15px] leading-[1.5] text-text">{words.unsaved}</p> : null}

      <fieldset className="mt-4 min-w-0" aria-describedby={hintId}>
        <legend className="text-[15px] font-medium text-text">{words.legend}</legend>
        <div className="mt-1 flex flex-wrap gap-x-4">
          <TextButton type="button" onClick={() => choose(true)}>
            {words.selectAll}
          </TextButton>
          <TextButton type="button" onClick={() => choose(false)}>
            {words.selectNone}
          </TextButton>
        </div>
        <ul className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-6">
          {others.map((c) => (
            <li key={c.id}>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px] text-text">
                <input
                  type="checkbox"
                  checked={chosen.has(c.id)}
                  onChange={(e) => toggle(c.id, e.target.checked)}
                  aria-readonly={action.pending || undefined}
                  className="h-5 w-5 shrink-0 accent-primary"
                />
                {c.name}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="mt-4">
        {targets.length === 0 ? (
          // Looks like the confirm's first button, which it becomes once a
          // Class is ticked; pressed now, it says what is missing.
          <TextButton type="button" aria-label={words.buttonAria(names)} onClick={() => setNothingChosen(true)}>
            {words.button}
          </TextButton>
        ) : (
          <ConfirmRemove
            key={round}
            label={words.button}
            ariaLabel={words.buttonAria(names)}
            question={words.question(names, session.name)}
            confirmLabel={words.confirm}
            pendingLabel={words.copying}
            cancelLabel={ADMIN_COPY.common.cancel}
            pending={action.pending}
            error={action.error}
            onConfirm={confirm}
          />
        )}
      </div>
      <div className="mt-2">
        <FormMessage error={nothingChosen ? words.chooseOne : null} done={done} />
      </div>
    </section>
  );
}

function StartFrom({
  school,
  copy,
  session,
  klass,
  hasOwn,
  sources,
  onCopiedHere,
}: {
  school: string;
  copy: SubjectsCopy;
  session: Named;
  klass: Named;
  hasOwn: boolean;
  sources: Named[];
  onCopiedHere: () => void;
}) {
  const words = copy.classPage.startFrom;
  const [fromId, setFromId] = useState("");
  const [round, setRound] = useState(0);
  const [nothingChosen, setNothingChosen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const action = useSetupAction();
  const headingId = useId();
  const from = sources.find((c) => c.id === fromId) ?? null;

  function copyHere() {
    if (!from) return;
    const source = from;
    setDone(null);
    action.run(() => copyClassSubjects(school, session.id, source.id, [klass.id]), {
      onDone: () => {
        onCopiedHere();
        setFromId("");
        setRound((r) => r + 1);
        setDone(words.done(source.name));
        heading.current?.focus();
      },
    });
  }

  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} ref={heading} tabIndex={-1} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 text-[15px] leading-[1.5] text-muted">{words.hint}</p>
      <SelectField
        id={`${headingId}-from`}
        label={words.label}
        value={fromId}
        onChange={(e) => {
          if (action.pending) return;
          setNothingChosen(false);
          setFromId(e.target.value);
        }}
        error={nothingChosen ? words.chooseOne : null}
        width={WIDTH.name}
        frameClassName="mt-4"
      >
        <option value="">{words.choose}</option>
        {sources.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </SelectField>

      <div className="mt-4">
        {!from ? (
          hasOwn ? (
            <TextButton type="button" onClick={() => setNothingChosen(true)}>
              {words.button}
            </TextButton>
          ) : (
            <SecondaryButton type="button" onClick={() => setNothingChosen(true)}>
              {words.button}
            </SecondaryButton>
          )
        ) : hasOwn ? (
          <ConfirmRemove
            key={round}
            label={words.button}
            ariaLabel={words.button}
            question={words.question(klass.name, from.name, session.name)}
            confirmLabel={words.confirm}
            pendingLabel={words.copying}
            cancelLabel={ADMIN_COPY.common.cancel}
            pending={action.pending}
            error={action.error}
            onConfirm={copyHere}
          />
        ) : (
          // Nothing is set here yet, so nothing is replaced: no need to ask.
          <SecondaryButton type="button" busy={action.pending} onClick={copyHere}>
            {action.pending ? words.copying : words.button}
          </SecondaryButton>
        )}
      </div>
      <div className="mt-2">
        <FormMessage error={!hasOwn ? action.error : null} done={done} />
      </div>
    </section>
  );
}
