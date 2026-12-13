"use client";

/**
 * The school's post titles (docs/staff-kinds.md, parts 2 and 8): TGT,
 * Laboratory Assistant, Bus Conductor, on their own page under Staff (Harsh,
 * 13 December 2026), grouped under the kind each belongs to. Every school starts
 * with Rahat's usual titles for each kind (#225); a teacher's title shows
 * the Classes it usually teaches. A title says what the post is; the kind of account says
 * what the person can do. The admin adds one, renames it, stops using it
 * (it stays on the people who hold it and is no longer offered), uses it
 * again, and removes one nobody holds. Every change goes through
 * app/actions/setup-staff.ts, which the database checks again.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): adding empties the box
 * and keeps the focus in it; renaming returns the focus to Rename. A
 * designation that leaves the list (removed or stopped) sends the focus to
 * the section's heading; one used again takes the focus in the list. Each of
 * these is also said in the section's status line.
 */

import { useEffect, useId, useRef, useState } from "react";
import {
  addDesignation,
  archiveDesignation,
  removeDesignation,
  renameDesignation,
  restoreDesignation,
} from "@/app/actions/setup-staff";
import type { Terms } from "@/lib/terms";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { staffCopy, type StaffCopy } from "./copy";

export type DesignationView = {
  id: string;
  name: string;
  archived: boolean;
  /** The kind of account this title belongs to; null for a title tied to none. */
  kindName: string | null;
  /** The Classes it usually teaches, in the school's words ("Class VI to Class X"); null for any. */
  usual: string | null;
  /** One of the titles every school starts with (#225): stopped rather than removed. */
  preset: boolean;
};

/** Each part has a page of its own under Staff (Harsh, 13 December 2026), so its heading is the page's. */
const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight focus:outline-none";

/** The titles under their kind, in the order they come (the page sorts by kind); untied ones last. */
function groupByKind(titles: DesignationView[], untied: string): [string, DesignationView[]][] {
  const groups = new Map<string, DesignationView[]>();
  for (const t of titles) {
    const key = t.kindName ?? untied;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const untiedGroup = groups.get(untied);
  groups.delete(untied);
  return [...groups.entries(), ...(untiedGroup ? ([[untied, untiedGroup]] as [string, DesignationView[]][]) : [])];
}

function typedName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export default function DesignationsManager({
  school,
  terms,
  designations,
}: {
  school: string;
  terms: Terms;
  /** Every designation, in the school's order. */
  designations: DesignationView[];
}) {
  const copy = staffCopy(terms);
  const heading = useRef<HTMLHeadingElement>(null);
  const [announce, setAnnounce] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const active = designations.filter((d) => !d.archived);
  const archived = designations.filter((d) => d.archived);

  function left(message: string) {
    setAnnounce(message);
    heading.current?.focus();
  }

  return (
    <section aria-labelledby="your-designations" className="min-w-0">
      <h1 id="your-designations" ref={heading} tabIndex={-1} className={H1}>
        {copy.designations.heading}
      </h1>
      <p className="mt-3 text-[15px] leading-[1.55] text-muted">{copy.designations.intro}</p>

      <AddDesignationForm school={school} copy={copy} onAdded={() => setAnnounce(null)} />

      <div className="mt-6">
        <FormMessage done={announce} />
      </div>
      {active.length === 0 ? (
        <p className="mt-2 text-[15px] leading-[1.55] text-muted">{copy.designations.empty}</p>
      ) : (
        <div className="mt-2 flex flex-col gap-5">
          {groupByKind(active, copy.designations.untied).map(([kindName, titles]) => (
            <div key={kindName}>
              <h3 className="font-heading font-semibold text-[18px] leading-[1.3] text-text">{kindName}</h3>
              <ul className="mt-1 divide-y divide-border rounded-md border border-border bg-surface">
                {titles.map((d) => (
                  <li key={d.id} className="px-4 py-2 sm:px-5">
                    <DesignationRow
                      school={school}
                      designation={d}
                      copy={copy}
                      focusMe={focusId === d.id}
                      onFocused={() => setFocusId(null)}
                      onLeft={left}
                      onSaid={setAnnounce}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {archived.length > 0 ? (
        <div className="mt-8">
          <h3 className="text-[18px] font-medium leading-[1.4] text-text">{copy.designations.archivedHeading}</h3>
          <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-bg">
            {archived.map((d) => (
              <li key={d.id} className="px-4 py-2 sm:px-5">
                <ArchivedRow
                  school={school}
                  designation={d}
                  copy={copy}
                  onRestored={(id, name) => {
                    setAnnounce(copy.designations.restored(name));
                    setFocusId(id);
                  }}
                  onLeft={left}
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

// ─── adding one ──────────────────────────────────────────────────────────────

function AddDesignationForm({ school, copy, onAdded }: { school: string; copy: StaffCopy; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [atField, setAtField] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = typedName(name);
    setAtField(false);
    setSummary(null);
    action.run(
      async () => {
        const result = await addDesignation(school, name);
        if (!result.ok) {
          if (result.field) {
            setAtField(true);
            setTimeout(() => box.current?.focus(), 0);
          }
          return result;
        }
        setSummary(copy.designations.added(typed));
        return result;
      },
      {
        onDone: () => {
          setName("");
          onAdded();
          box.current?.focus();
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
        <TextField
          ref={box}
          id={`${idBase}-name`}
          label={copy.designations.addLabel}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={atField ? action.error : null}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        />
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? copy.designations.adding : copy.designations.add}
        </PrimaryButton>
      </div>
      <FormMessage error={atField ? null : action.error} done={summary} />
    </form>
  );
}

// ─── one in use ──────────────────────────────────────────────────────────────

function DesignationRow({
  school,
  designation,
  copy,
  focusMe,
  onFocused,
  onLeft,
  onSaid,
}: {
  school: string;
  designation: DesignationView;
  copy: StaffCopy;
  focusMe: boolean;
  onFocused: () => void;
  /** The designation has left the list (removed or stopped): say so and move the focus. */
  onLeft: (message: string) => void;
  /** Renamed: the row stays, say so in the section's status line. */
  onSaid: (message: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  const [renaming, setRenaming] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  const archive = useSetupAction();
  const remove = useSetupAction();

  useEffect(() => {
    if (focusMe) {
      heading.current?.focus();
      onFocused();
    }
  }, [focusMe, onFocused]);

  useEffect(() => {
    if (!renaming && returnFocus) {
      renameButton.current?.focus();
      setReturnFocus(false);
    }
  }, [renaming, returnFocus]);

  function closeRename() {
    setRenaming(false);
    setReturnFocus(true);
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h4 ref={heading} tabIndex={-1} className="text-[15px] text-text focus:outline-none">
            {designation.name}
          </h4>
          {designation.usual ? <p className="text-[15px] text-muted">{copy.designations.usually(designation.usual)}</p> : null}
        </div>
        {!renaming ? (
          <div className="flex flex-wrap items-center gap-x-3">
            <TextButton
              ref={renameButton}
              type="button"
              aria-label={copy.designations.renameAria(designation.name)}
              onClick={() => setRenaming(true)}
            >
              {copy.designations.rename}
            </TextButton>
            <TextButton
              type="button"
              busy={archive.pending}
              aria-label={copy.designations.archiveAria(designation.name)}
              onClick={() =>
                archive.run(() => archiveDesignation(school, designation.id), {
                  onDone: () => onLeft(copy.designations.archived(designation.name)),
                })
              }
            >
              {archive.pending ? copy.designations.archiving : copy.designations.archive}
            </TextButton>
            {/* Rahat's usual titles are stopped, never removed (#225). */}
            {designation.preset ? null : (
            <ConfirmRemove
              label={copy.designations.remove}
              ariaLabel={copy.designations.removeAria(designation.name)}
              question={copy.designations.removeQuestion(designation.name)}
              confirmLabel={copy.designations.removeConfirm}
              pendingLabel={copy.designations.removing}
              cancelLabel={copy.list.cancel}
              pending={remove.pending}
              error={remove.error}
              onConfirm={() =>
                remove.run(() => removeDesignation(school, designation.id), {
                  onDone: () => onLeft(copy.designations.removed(designation.name)),
                })
              }
            />
            )}
          </div>
        ) : null}
      </div>
      {renaming ? (
        <div className="mt-2 pb-2">
          <h5 className="sr-only">{copy.designations.renameHeading(designation.name)}</h5>
          <RenameForm
            school={school}
            designation={designation}
            copy={copy}
            onDone={(saved) => {
              closeRename();
              onSaid(copy.designations.renamed(saved));
            }}
            onCancel={closeRename}
          />
        </div>
      ) : null}
      <FormMessage error={archive.error} />
    </div>
  );
}

function RenameForm({
  school,
  designation,
  copy,
  onDone,
  onCancel,
}: {
  school: string;
  designation: DesignationView;
  copy: StaffCopy;
  onDone: (savedName: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(designation.name);
  const [atField, setAtField] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  useEffect(() => {
    box.current?.focus();
  }, []);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = typedName(name);
    setAtField(false);
    action.run(
      async () => {
        const result = await renameDesignation(school, designation.id, name);
        if (!result.ok && result.field) {
          setAtField(true);
          setTimeout(() => box.current?.focus(), 0);
        }
        return result;
      },
      { onDone: () => onDone(typed) },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
        <TextField
          ref={box}
          id={`${idBase}-name`}
          label={copy.designations.addLabel}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={atField ? action.error : null}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        />
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? copy.list.saving : copy.list.save}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel}>
          {copy.list.cancel}
        </TextButton>
      </div>
      <FormMessage error={atField ? null : action.error} />
    </form>
  );
}

// ─── one no longer used ──────────────────────────────────────────────────────

function ArchivedRow({
  school,
  designation,
  copy,
  onRestored,
  onLeft,
}: {
  school: string;
  designation: DesignationView;
  copy: StaffCopy;
  onRestored: (id: string, name: string) => void;
  onLeft: (message: string) => void;
}) {
  const restore = useSetupAction();
  const remove = useSetupAction();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h4 className="text-[15px] text-text">{designation.name}</h4>
      <div className="flex flex-wrap items-center gap-x-3">
        <SecondaryButton
          type="button"
          busy={restore.pending}
          aria-label={copy.designations.restoreAria(designation.name)}
          onClick={() =>
            restore.run(() => restoreDesignation(school, designation.id), {
              onDone: () => onRestored(designation.id, designation.name),
            })
          }
        >
          {restore.pending ? copy.designations.restoring : copy.designations.restore}
        </SecondaryButton>
        {designation.preset ? null : (
          <ConfirmRemove
            label={copy.designations.remove}
            ariaLabel={copy.designations.removeAria(designation.name)}
            question={copy.designations.removeQuestion(designation.name)}
            confirmLabel={copy.designations.removeConfirm}
            pendingLabel={copy.designations.removing}
            cancelLabel={copy.list.cancel}
            pending={remove.pending}
            error={remove.error}
            onConfirm={() =>
              remove.run(() => removeDesignation(school, designation.id), {
                onDone: () => onLeft(copy.designations.removed(designation.name)),
              })
            }
          />
        )}
      </div>
      <div className="w-full">
        <FormMessage error={restore.error} />
      </div>
    </div>
  );
}
