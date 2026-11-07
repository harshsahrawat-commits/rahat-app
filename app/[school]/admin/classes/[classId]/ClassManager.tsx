"use client";

/**
 * One Class's page: what the Class is (its names and year of school), and its
 * Sections in the session shown. The admin changes the Class, removes it
 * when it has no Sections in any session, and adds, renames and removes its
 * Sections one at a time. Every change goes through
 * app/actions/setup-classes.ts, which the database checks again.
 *
 * A Class's one Section may have no name; it is then shown by the Class's
 * name ("Class IV"). Adding a second, named Section asks for the first one's
 * name in the same form, because an unnamed Section beside IV-B would be
 * ambiguous (the database refuses it too).
 *
 * Keyboard and screen readers (see ui/buttons.tsx): opening a form focuses
 * its first field; saving or cancelling returns to its Edit button; adding a
 * Section keeps the focus in the emptied form; removing one moves the focus
 * to the Sections heading, and the status line says what happened.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { addSection, removeClass, removeSection, updateSection } from "@/app/actions/setup-classes";
import { PROSE } from "@/lib/page-frame";
import { sectionLabel } from "@/lib/school/labels";
import { levelOptions, type Numerals } from "@/lib/school/usual-classes";
import { cleanOptionalName, sameName } from "@/lib/school/validate";
import type { ClassWord } from "@/lib/settings/registry";
import type { Terms } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";
import { ADMIN_COPY } from "../../copy";
import { ConfirmRemove, PrimaryButton, TextButton } from "../../ui/buttons";
import { FormMessage, TextField, WIDTH } from "../../ui/fields";
import { useSetupAction } from "../../ui/useSetupAction";
import ClassForm, { type ClassView } from "../ClassForm";
import { classesCopy, type ClassesCopy } from "../copy";
import { checkSectionFields, parseCapacity } from "../helpers";
import SessionSwitcher, { type SessionPill } from "../../ui/SessionSwitcher";

export type SectionView = { id: string; name: string | null; capacity: number | null };

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";
const CARD = "rounded-md border border-border bg-surface p-5 sm:p-6";
const LINK =
  "text-text underline underline-offset-4 decoration-1 decoration-muted/40 hover:decoration-text rounded focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const COMMON = ADMIN_COPY.common;

export default function ClassManager({
  school,
  terms,
  classWord,
  numerals,
  klass,
  sessions,
  currentId,
  session,
  sections,
  sectionCounts,
}: {
  school: string;
  terms: Terms;
  classWord: ClassWord;
  numerals: Numerals;
  klass: ClassView;
  /** The school's sessions, newest first, for the session switcher. */
  sessions: SessionPill[];
  currentId: string | null;
  /** The session shown, or null when the school has none. */
  session: { id: string; name: string } | null;
  /** The Class's Sections in the session shown, in order. */
  sections: SectionView[];
  /** The sessions in which the Class has Sections, newest first: while any, it cannot be removed. */
  sectionCounts: { session: string; count: number }[];
}) {
  const copy = classesCopy(terms);

  return (
    <div className="mt-8 @min-[44rem]:grid @min-[44rem]:grid-cols-2 @min-[44rem]:items-start @min-[44rem]:gap-12">
      <AboutClass
        school={school}
        copy={copy}
        terms={terms}
        classWord={classWord}
        numerals={numerals}
        klass={klass}
        sectionCounts={sectionCounts}
      />
      <section aria-labelledby="class-sections" className={`mt-8 @min-[44rem]:mt-0 ${CARD}`}>
        {session ? (
          <SectionsPanel
            // A new session is a new set of Sections: start its panel fresh,
            // so a half-typed name or a status line does not carry over.
            key={session.id}
            school={school}
            copy={copy}
            klass={klass}
            sessions={sessions}
            currentId={currentId}
            session={session}
            sections={sections}
          />
        ) : (
          <>
            <h2 id="class-sections" className={H2}>
              {copy.sections.heading}
            </h2>
            <p className={`mt-3 text-[15px] leading-[1.55] text-muted ${PROSE}`}>
              {copy.noSession.before}
              <Link href={`/${school}/admin/session`} className={LINK}>
                {copy.noSession.link}
              </Link>
            </p>
          </>
        )}
      </section>
    </div>
  );
}

// ─── about this Class ────────────────────────────────────────────────────────

function AboutClass({
  school,
  copy,
  terms,
  classWord,
  numerals,
  klass,
  sectionCounts,
}: {
  school: string;
  copy: ClassesCopy;
  terms: Terms;
  classWord: ClassWord;
  numerals: Numerals;
  klass: ClassView;
  sectionCounts: { session: string; count: number }[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const remove = useSetupAction();

  useEffect(() => {
    if (!editing && returnFocus) {
      editButton.current?.focus();
      setReturnFocus(false);
    }
  }, [editing, returnFocus]);

  const levelLabel =
    klass.level === null
      ? copy.detail.noLevel
      : (levelOptions(classWord, numerals).find((o) => o.level === klass.level)?.label ?? copy.detail.noLevel);

  function close(message: string | null) {
    setEditing(false);
    setReturnFocus(true);
    setSaved(message);
  }

  return (
    <section aria-labelledby="about-class" className={CARD}>
      <h2 id="about-class" className={H2}>
        {copy.detail.about}
      </h2>
      {editing ? (
        <div>
          <h3 className="sr-only">{copy.detail.editHeading(klass.name)}</h3>
          <ClassForm
            idPrefix="edit-class"
            school={school}
            terms={terms}
            classWord={classWord}
            numerals={numerals}
            mode={{ kind: "edit", klass }}
            autoFocus
            onDone={() => close(COMMON.saved)}
            onCancel={() => close(null)}
          />
        </div>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-[15px] leading-[1.45]">
            <dt className="text-muted">{copy.detail.name}</dt>
            <dd className="text-text">{klass.name}</dd>
            <dt className="text-muted">{copy.detail.shortName}</dt>
            <dd className="text-text">{klass.shortName}</dd>
            <dt className="text-muted">{copy.detail.level}</dt>
            <dd className="text-text">{levelLabel}</dd>
          </dl>
          <div className="mt-3">
            <TextButton
              ref={editButton}
              type="button"
              aria-label={copy.detail.editAria(klass.name)}
              onClick={() => {
                setSaved(null);
                setEditing(true);
              }}
            >
              {copy.detail.edit}
            </TextButton>
          </div>
        </>
      )}
      <FormMessage done={saved} />

      {editing ? null : (
        <div className="mt-6 border-t border-border pt-4">
          {sectionCounts.length > 0 ? (
            <p className={`text-[15px] leading-[1.5] text-muted ${PROSE}`}>
              {copy.detail.cannotRemove(
                sectionCounts.map((c) => copy.detail.sectionCount(c.session, c.count)).join(", "),
              )}
            </p>
          ) : (
            <ConfirmRemove
              label={COMMON.remove}
              ariaLabel={copy.detail.removeAria(klass.name)}
              question={copy.detail.removeQuestion(klass.name)}
              confirmLabel={COMMON.remove}
              pendingLabel={COMMON.removing}
              cancelLabel={COMMON.cancel}
              pending={remove.pending}
              error={remove.error}
              onConfirm={() =>
                remove.run(() => removeClass(school, klass.id), {
                  // This page no longer has a Class to show: back to the list.
                  onDone: () => router.push(`/${school}/admin/classes`),
                })
              }
            />
          )}
        </div>
      )}
    </section>
  );
}

// ─── its Sections ────────────────────────────────────────────────────────────

function SectionsPanel({
  school,
  copy,
  klass,
  sessions,
  currentId,
  session,
  sections,
}: {
  school: string;
  copy: ClassesCopy;
  klass: ClassView;
  sessions: SessionPill[];
  currentId: string | null;
  session: { id: string; name: string };
  sections: SectionView[];
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [status, setStatus] = useState<string | null>(null);

  return (
    <>
      <h2 id="class-sections" ref={heading} tabIndex={-1} className={H2}>
        {copy.sections.headingIn(session.name)}
      </h2>
      <SessionSwitcher
        sessions={sessions}
        shownId={session.id}
        currentId={currentId}
        basePath={`/${school}/admin/classes/${klass.id}`}
        label={copy.switcher.label}
        currentMark={copy.switcher.current}
        className="mt-4"
      />
      <div className="mt-3">
        <FormMessage done={status} />
      </div>
      {sections.length === 0 ? (
        <p className="mt-4 text-[15px] text-muted">{copy.sections.none(klass.name, session.name)}</p>
      ) : (
        <ul className="mt-4 divide-y divide-border rounded-md border border-border bg-bg">
          {sections.map((s) => (
            <li key={s.id} className="px-4 py-3">
              <SectionRow
                school={school}
                copy={copy}
                klass={klass}
                session={session}
                section={s}
                siblings={sections}
                onSaved={(message) => setStatus(message)}
                onRemoved={(message) => {
                  setStatus(message);
                  heading.current?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8">
        <h3 className="text-[18px] font-semibold text-text">
          <span aria-hidden="true">{copy.sections.add.heading}</span>
          <span className="sr-only">{copy.sections.add.headingTo(klass.name, session.name)}</span>
        </h3>
        <SectionForm
          idPrefix="add-section"
          school={school}
          copy={copy}
          klass={klass}
          session={session}
          siblings={sections}
          onSaved={() => setStatus(null)}
        />
      </div>
    </>
  );
}

function SectionRow({
  school,
  copy,
  klass,
  session,
  section,
  siblings,
  onSaved,
  onRemoved,
}: {
  school: string;
  copy: ClassesCopy;
  klass: ClassView;
  session: { id: string; name: string };
  section: SectionView;
  siblings: SectionView[];
  onSaved: (message: string) => void;
  onRemoved: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const remove = useSetupAction();
  const unnamed = section.name === null;
  const label = sectionLabel(klass, section.name);

  useEffect(() => {
    if (!editing && returnFocus) {
      editButton.current?.focus();
      setReturnFocus(false);
    }
  }, [editing, returnFocus]);

  if (editing) {
    return (
      <SectionForm
        idPrefix={`edit-${section.id}`}
        school={school}
        copy={copy}
        klass={klass}
        session={session}
        siblings={siblings}
        editing={section}
        onSaved={(newLabel) => {
          setEditing(false);
          setReturnFocus(true);
          onSaved(copy.sections.saved(newLabel));
        }}
        onCancel={() => {
          setEditing(false);
          setReturnFocus(true);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6">
      <div className="min-w-0">
        <h3 className="text-[18px] font-semibold leading-[1.3] text-text">{label}</h3>
        <p className="mt-0.5 text-[15px] text-muted">
          {section.capacity === null ? copy.sections.noCapacity : copy.sections.capacity(section.capacity)}
          {unnamed ? ` · ${copy.sections.unnamedNote}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4">
        <TextButton
          ref={editButton}
          type="button"
          aria-label={unnamed ? copy.sections.editUnnamedAria(klass.name) : copy.sections.editAria(label)}
          onClick={() => setEditing(true)}
        >
          {copy.sections.edit}
        </TextButton>
        <ConfirmRemove
          label={COMMON.remove}
          ariaLabel={unnamed ? copy.sections.removeUnnamedAria(klass.name) : copy.sections.removeAria(label)}
          question={
            unnamed
              ? copy.sections.removeUnnamedQuestion(klass.name, session.name)
              : copy.sections.removeQuestion(label, session.name)
          }
          confirmLabel={COMMON.remove}
          pendingLabel={COMMON.removing}
          cancelLabel={COMMON.cancel}
          pending={remove.pending}
          error={remove.error}
          onConfirm={() =>
            remove.run(() => removeSection(school, section.id), {
              onDone: () =>
                onRemoved(unnamed ? copy.sections.removedUnnamed(klass.name) : copy.sections.removed(label)),
            })
          }
        />
      </div>
    </div>
  );
}

// ─── the form for a Section ──────────────────────────────────────────────────

type SectionFormField = "name" | "capacity" | "existing";

function SectionForm({
  idPrefix,
  school,
  copy,
  klass,
  session,
  siblings,
  editing,
  onSaved,
  onCancel,
}: {
  idPrefix: string;
  school: string;
  copy: ClassesCopy;
  klass: ClassView;
  session: { id: string; name: string };
  /** The Class's Sections in the session, for the checks made before sending. */
  siblings: SectionView[];
  /** The Section being changed; absent when adding one. */
  editing?: SectionView;
  /** Called with the saved Section's label. */
  onSaved: (label: string) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(editing?.name ?? "");
  const [capacity, setCapacity] = useState(editing?.capacity === null || !editing ? "" : String(editing.capacity));
  const [existing, setExisting] = useState("");
  const [field, setField] = useState<SectionFormField | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const capacityRef = useRef<HTMLInputElement>(null);
  const existingRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();

  // Opening a Section's edit form focuses its name. A boolean, so a redraw
  // that hands the form a fresh Section object does not move the focus again.
  const isEdit = editing !== undefined;
  useEffect(() => {
    if (isEdit) nameRef.current?.focus();
  }, [isEdit]);

  const others = siblings.filter((s) => s.id !== editing?.id);
  const onlyUnnamed = !editing && siblings.length === 1 && siblings[0]!.name === null ? siblings[0]! : null;
  // Adding a named Section beside the unnamed one: that one needs a name first.
  const askExisting = onlyUnnamed !== null && name.trim() !== "";

  function refuse(at: SectionFormField | null, message: string) {
    setField(at);
    action.setError(message);
    const target = at === "name" ? nameRef : at === "capacity" ? capacityRef : at === "existing" ? existingRef : null;
    if (target) setTimeout(() => target.current?.focus(), 0);
  }

  /**
   * What the database would refuse, said first and in the school's words.
   * Returns the values to send, or null after marking the field at fault.
   */
  function check(): { name: string | null; capacity: number | null; forUnnamed: string | null } | null {
    const cap = parseCapacity(capacity);
    if (!cap.ok) {
      refuse("capacity", copy.errors.capacityInvalid);
      return null;
    }
    const fields = checkSectionFields({ name, capacity: cap.value });
    if (!fields.ok) {
      refuse(fields.field, copy.refusal.sectionFields(fields.reason));
      return null;
    }
    const newName = fields.name;
    const problem = sectionProblem(newName);
    if (problem) {
      refuse(problem.at, problem.message);
      return null;
    }
    const forUnnamed = askExisting ? cleanOptionalName(existing) : null;
    return { name: newName, capacity: cap.value, forUnnamed };
  }

  /** A clash with the Class's other Sections, or with the name asked for the unnamed one. */
  function sectionProblem(newName: string | null): { at: SectionFormField; message: string } | null {
    if (newName === null) {
      if (others.some((s) => s.name === null)) {
        return { at: "name", message: copy.errors.unnamedTwice(klass.name, session.name) };
      }
      if (others.length > 0) return { at: "name", message: copy.errors.unnamedBesideNamed(klass.name) };
      return null;
    }
    const twin = others.find((s) => s.name !== null && sameName(s.name, newName));
    if (twin) return { at: "name", message: copy.errors.sectionTaken(sectionLabel(klass, twin.name), session.name) };
    if (askExisting) {
      const forUnnamed = cleanOptionalName(existing);
      if (forUnnamed === null) return { at: "existing", message: copy.errors.nameUnnamedFirst(klass.name) };
      if (tooLong(forUnnamed, FIELD_LIMITS.sectionName)) return { at: "existing", message: copy.errors.sectionNameTooLongOne };
      if (sameName(forUnnamed, newName)) return { at: "existing", message: copy.errors.sameTwoNames };
    }
    return null;
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const input = check();
    if (!input) return;
    setField(null);
    const label = sectionLabel(klass, input.name);
    action.run(
      async () => {
        const result = editing
          ? await updateSection(school, editing.id, { name: input.name, capacity: input.capacity })
          : await addSection(school, session.id, klass.id, {
              name: input.name,
              capacity: input.capacity,
              nameForUnnamed: input.forUnnamed,
            });
        if (!result.ok && (result.field === "name" || result.field === "capacity")) {
          refuse(result.field, result.error);
        }
        return result;
      },
      {
        doneMessage: editing ? undefined : copy.sections.add.added(label),
        onDone: () => {
          if (!editing) {
            setName("");
            setCapacity("");
            setExisting("");
            nameRef.current?.focus();
          }
          onSaved(label);
        },
      },
    );
  }

  const errorFor = (at: SectionFormField) => (field === at ? action.error : null);

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-col gap-4">
      {/* items-end: each field has its hint above its box, so the boxes line up by their bottoms. */}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <TextField
          ref={nameRef}
          id={`${idPrefix}-name`}
          label={copy.sections.add.name}
          optional={siblings.length === 0 ? COMMON.optional : undefined}
          hint={copy.sections.add.nameHint(siblings.length === 0)}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("name")}
          width={WIDTH.short}
          frameClassName="w-full sm:w-[17rem]"
        />
        <TextField
          ref={capacityRef}
          id={`${idPrefix}-capacity`}
          label={copy.sections.add.capacity}
          hint={copy.sections.add.capacityHint}
          type="text"
          inputMode="numeric"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("capacity")}
          width={WIDTH.number}
          frameClassName="w-full sm:w-[17rem]"
        />
      </div>
      {askExisting ? (
        <TextField
          ref={existingRef}
          id={`${idPrefix}-existing`}
          label={copy.sections.add.existingName}
          hint={copy.sections.add.existingHint(klass.name)}
          value={existing}
          onChange={(e) => setExisting(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("existing")}
          width={WIDTH.short}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending
            ? editing
              ? COMMON.saving
              : copy.sections.add.adding
            : editing
              ? COMMON.save
              : copy.sections.add.submit}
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
