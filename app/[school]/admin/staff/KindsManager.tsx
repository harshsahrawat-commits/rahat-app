"use client";

/**
 * The school's own kinds of account (docs/staff-kinds.md, parts 4 and 5), on
 * the right of the Staff page. Each kind is a card: its name, its marks (one
 * of Rahat's defaults, no sign-in, retired), its version and who is on it,
 * what the person does, and what is ticked for it, with who refuses each
 * thing today (the catalogue's honest "enforced by").
 *
 * THE TICKS ARE NOT IN FORCE YET (#186). No page or action checks a kind's
 * ticks until step 5b; what a person can do follows the role word their kind
 * carries. So the screen says so once under the intro and beside every tick,
 * and the ticks of Rahat's default kinds cannot be edited for now (the
 * owner's decision of 1 October 2026): the edit form shows them read-only and
 * updateKind refuses a change. The school's own kinds keep their tick boxes.
 *
 * The admin renames a kind, describes it, retires it and brings it back; the
 * Admin kind is fixed. A new kind starts from a name and a plain description:
 * Rahat proposes what it should be able to do, the admin ticks or unticks,
 * and approves. Every change goes through app/actions/setup-kinds.ts, which
 * the database checks again.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): opening an edit form
 * focuses its first field, and saving or cancelling returns to Edit. A
 * proposal moves the focus to the first tick box. Retiring or restoring a
 * kind keeps its card and moves the focus to its name. Each of these is also
 * said in the section's status line.
 */

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { approveKind, proposeKind, restoreKind, retireKind, updateKind } from "@/app/actions/setup-kinds";
import { ORIGINAL_KIND_KEYS, PERMISSIONS, type EnforcedBy, permissionSentence } from "@/lib/permissions/catalogue";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { FormMessage, TextAreaField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { staffCopy, type StaffCopy } from "./copy";

export type KindView = {
  id: string;
  name: string;
  description: string;
  codes: readonly string[];
  /** Rahat's key for one of its defaults; null for the school's own. */
  builtInKey: string | null;
  /** The one kind the database knows by name: read-only here. */
  isAdmin: boolean;
  noSignIn: boolean;
  active: boolean;
  retired: boolean;
  version: number;
  /** How many people are on it, including those who have left. */
  holders: number;
};

type KindField = Extract<SetupField, "name" | "description" | "codes">;
const KIND_FIELDS: readonly SetupField[] = ["name", "description", "codes"];

function kindField(field: SetupField | undefined): KindField | null {
  return field && KIND_FIELDS.includes(field) ? (field as KindField) : null;
}

function typedName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** What a kind other than Admin may hold: never the two admin-only codes. */
const GRANTABLE = PERMISSIONS.filter((p) => !("adminOnly" in p));

function enforcedBy(copy: StaffCopy, by: EnforcedBy): string {
  switch (by) {
    case "database":
      return copy.kinds.enforcedDatabase;
    case "both":
      return copy.kinds.enforcedBoth;
    default:
      return copy.kinds.enforcedNothing;
  }
}

const H2 = "font-heading font-semibold text-text text-[22px] sm:text-[24px] leading-[1.2] tracking-tight focus:outline-none";
const H4 = "text-[13px] font-medium uppercase tracking-[0.06em] text-muted";

function Parts({ parts }: { parts: readonly string[] }) {
  return (
    <>
      {parts.map((part, j) => (
        <span key={j}>
          {j > 0 ? (
            <>
              <span aria-hidden="true" className="text-muted">
                {" · "}
              </span>
              <span className="sr-only">, </span>
            </>
          ) : null}
          {part}
        </span>
      ))}
    </>
  );
}

export default function KindsManager({
  school,
  terms,
  kinds,
}: {
  school: string;
  terms: Terms;
  /** Every kind, Rahat's defaults first. */
  kinds: KindView[];
}) {
  const copy = staffCopy(terms);
  const [announce, setAnnounce] = useState<string | null>(null);
  // The school's names for the five original kinds, which a school may rename.
  const originals = kinds.filter((k) => k.builtInKey !== null && ORIGINAL_KIND_KEYS.includes(k.builtInKey)).map((k) => k.name);

  return (
    <section aria-labelledby="your-kinds" className="min-w-0">
      <h2 id="your-kinds" className={H2}>
        {copy.kinds.heading}
      </h2>
      <p className="mt-3 text-[15px] leading-[1.55] text-muted">{copy.kinds.intro}</p>
      <p className="mt-3 rounded-md border border-border border-l-4 border-l-accent bg-surface px-4 py-3 text-[14px] leading-[1.55] text-text">
        {copy.kinds.ticksNotice(originals)}
      </p>

      <AddKindForm school={school} copy={copy} onApproved={() => setAnnounce(null)} />

      <div className="mt-6">
        <FormMessage done={announce} />
      </div>
      <ul className="mt-2 flex flex-col gap-3">
        {kinds.map((kind) => (
          <li key={kind.id} className="rounded-md border border-border bg-surface px-4 py-4 sm:px-5">
            <KindCard school={school} kind={kind} copy={copy} onSaid={setAnnounce} />
          </li>
        ))}
      </ul>
    </section>
  );
}

// ─── the tick boxes ──────────────────────────────────────────────────────────

/**
 * One tick box per thing a kind may be allowed to do, in the catalogue's
 * order, with who checks it today and, after a proposal, Rahat's reason.
 */
function CodeChecklist({
  copy,
  idBase,
  listRef,
  chosen,
  reasons,
  readOnly,
  error,
  onToggle,
}: {
  copy: StaffCopy;
  idBase: string;
  listRef: RefObject<HTMLFieldSetElement | null>;
  chosen: ReadonlySet<string>;
  reasons?: Record<string, string>;
  readOnly: boolean;
  error: string | null;
  onToggle: (code: string, on: boolean) => void;
}) {
  return (
    <fieldset ref={listRef} aria-describedby={error ? `${idBase}-codes-error` : undefined} className="min-w-0">
      <legend className="text-[15px] font-medium text-text">{copy.kinds.canDo}</legend>
      <ul className="mt-1 flex flex-col">
        {GRANTABLE.map((p) => {
          const reason = reasons?.[p.code];
          return (
            <li key={p.code}>
              <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1.5 text-[15px] text-text">
                <input
                  type="checkbox"
                  checked={chosen.has(p.code)}
                  onChange={(e) => {
                    if (!readOnly) onToggle(p.code, e.target.checked);
                  }}
                  aria-readonly={readOnly || undefined}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                />
                <span className="min-w-0">
                  <span className="block leading-[1.45]">{permissionSentence(p, copy.terms)}</span>
                  <span className="block text-[13px] leading-[1.45] text-muted">{enforcedBy(copy, p.enforcedBy)}</span>
                  {reason ? (
                    <span className="mt-0.5 block text-[13px] leading-[1.45] text-text">
                      <span className="sr-only">{copy.kinds.reasonFor(p.code)}: </span>
                      {reason}
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[13px] leading-[1.5] text-muted">{copy.kinds.neverProposed}</p>
      {error ? (
        <p id={`${idBase}-codes-error`} className="mt-1 text-[14px] text-primary-hover">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * What is ticked for a kind, each with who refuses it today. On the card, and
 * read-only in the edit form of one of Rahat's default kinds.
 */
function TickedList({ copy, kind }: { copy: StaffCopy; kind: KindView }) {
  const ticked = PERMISSIONS.filter((p) => kind.codes.includes(p.code));
  return (
    <>
      <h4 className={`mt-3 ${H4}`}>{copy.kinds.ticked}</h4>
      {ticked.length === 0 ? (
        <p className="mt-1 text-[14px] leading-[1.5] text-muted">{kind.noSignIn ? copy.kinds.nothing : copy.kinds.noneTicked}</p>
      ) : (
        <ul className="mt-1 flex flex-col gap-1.5">
          {ticked.map((p) => (
            <li key={p.code} className="text-[14px] leading-[1.45]">
              <span className="text-text">{permissionSentence(p, copy.terms)}</span>{" "}
              <span className="text-muted">{enforcedBy(copy, p.enforcedBy)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// ─── adding a kind ───────────────────────────────────────────────────────────

type Proposal = { id: string; codes: Set<string>; reasons: Record<string, string> };

function AddKindForm({ school, copy, onApproved }: { school: string; copy: StaffCopy; onApproved: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [field, setField] = useState<KindField | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLFieldSetElement>(null);
  const propose = useSetupAction();
  const approve = useSetupAction();
  const idBase = useId();
  const pending = propose.pending || approve.pending;

  function markField(at: KindField | null) {
    setField(at);
    if (at === "name") setTimeout(() => nameRef.current?.focus(), 0);
    if (at === "description") setTimeout(() => descriptionRef.current?.focus(), 0);
    if (at === "codes") setTimeout(() => listRef.current?.querySelector("input")?.focus(), 0);
  }

  function suggest() {
    if (pending) return;
    setField(null);
    setSummary(null);
    approve.setError(null);
    propose.run(
      async () => {
        const result = await proposeKind(school, { name, description });
        if (!result.ok) {
          markField(kindField(result.field));
          return result;
        }
        setProposal({ id: result.proposalId, codes: new Set(result.codes), reasons: result.reasons });
        setSummary(result.aiUsed ? copy.kinds.suggested(result.codes.length) : copy.kinds.suggestUnavailable);
        return result;
      },
      { onDone: () => setTimeout(() => listRef.current?.querySelector("input")?.focus(), 0) },
    );
  }

  function approveNow(current: Proposal) {
    if (pending) return;
    const typed = typedName(name);
    setField(null);
    setSummary(null);
    propose.setError(null);
    approve.run(
      async () => {
        const result = await approveKind(school, {
          proposalId: current.id,
          name,
          description,
          codes: [...current.codes],
        });
        if (!result.ok) markField(kindField(result.field));
        return result;
      },
      {
        onDone: () => {
          setName("");
          setDescription("");
          setProposal(null);
          setSummary(copy.kinds.approved(typed));
          onApproved();
          nameRef.current?.focus();
        },
      },
    );
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (proposal) approveNow(proposal);
    else suggest();
  }

  function reset() {
    if (pending) return;
    setName("");
    setDescription("");
    setProposal(null);
    setField(null);
    setSummary(null);
    propose.setError(null);
    approve.setError(null);
    nameRef.current?.focus();
  }

  const error = approve.error ?? propose.error;

  return (
    <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-4">
      <div>
        <h3 className="text-[16px] font-medium leading-[1.4] text-text">{copy.kinds.addHeading}</h3>
        <p className="mt-1 text-[14px] leading-[1.5] text-muted">{copy.kinds.addIntro}</p>
      </div>
      <TextField
        ref={nameRef}
        id={`${idBase}-name`}
        label={copy.kinds.nameLabel}
        placeholder={copy.kinds.namePlaceholder}
        value={name}
        onChange={(e) => setName(e.target.value)}
        readOnly={pending}
        autoComplete="off"
        error={field === "name" ? error : null}
        width={WIDTH.name}
      />
      <TextAreaField
        ref={descriptionRef}
        id={`${idBase}-description`}
        label={copy.kinds.descriptionLabel}
        placeholder={copy.kinds.descriptionPlaceholder}
        rows={3}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        readOnly={pending}
        error={field === "description" ? error : null}
        width="w-full"
      />
      {proposal ? (
        <CodeChecklist
          copy={copy}
          idBase={idBase}
          listRef={listRef}
          chosen={proposal.codes}
          reasons={proposal.reasons}
          readOnly={pending}
          error={field === "codes" ? error : null}
          onToggle={(code, on) =>
            setProposal((p) => {
              if (!p) return p;
              const codes = new Set(p.codes);
              if (on) codes.add(code);
              else codes.delete(code);
              return { ...p, codes };
            })
          }
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {proposal ? (
          <>
            <PrimaryButton type="submit" busy={pending}>
              {approve.pending ? copy.kinds.approving : copy.kinds.approve}
            </PrimaryButton>
            <SecondaryButton type="button" busy={pending} onClick={suggest}>
              {propose.pending ? copy.kinds.suggesting : copy.kinds.suggest}
            </SecondaryButton>
            <TextButton type="button" busy={pending} onClick={reset}>
              {copy.kinds.cancel}
            </TextButton>
          </>
        ) : (
          <PrimaryButton type="submit" busy={pending}>
            {propose.pending ? copy.kinds.suggesting : copy.kinds.suggest}
          </PrimaryButton>
        )}
      </div>
      <FormMessage error={field ? null : error} done={summary} />
    </form>
  );
}

// ─── one kind ────────────────────────────────────────────────────────────────

function KindCard({
  school,
  kind,
  copy,
  onSaid,
}: {
  school: string;
  kind: KindView;
  copy: StaffCopy;
  /** Something changed and the card stays: say so in the section's status line. */
  onSaid: (message: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  // Retiring keeps the card, so the two-step is remounted to close it.
  const [retireKey, setRetireKey] = useState(0);
  const retire = useSetupAction();
  const restore = useSetupAction();

  useEffect(() => {
    if (!editing && returnFocus) {
      editButton.current?.focus();
      setReturnFocus(false);
    }
  }, [editing, returnFocus]);

  const marks = [
    kind.builtInKey !== null ? copy.kinds.builtIn : null,
    kind.noSignIn ? copy.kinds.noSignIn : null,
    kind.retired ? copy.kinds.retired : null,
    copy.kinds.version(kind.version),
    copy.kinds.holders(kind.holders),
  ].filter((p): p is string => Boolean(p));

  function closeEdit() {
    setEditing(false);
    setReturnFocus(true);
  }

  return (
    <div className="min-w-0">
      <h3
        ref={heading}
        tabIndex={-1}
        className="font-heading font-semibold text-[17px] leading-[1.3] text-text focus:outline-none"
      >
        {kind.name}
      </h3>
      <p className="mt-1 text-[13px] text-muted">
        <Parts parts={marks} />
      </p>

      {editing ? (
        <div className="mt-3">
          <h4 className="sr-only">{copy.kinds.editHeading(kind.name)}</h4>
          <KindEditForm
            school={school}
            kind={kind}
            copy={copy}
            onDone={(saved) => {
              closeEdit();
              onSaid(copy.kinds.saved(saved));
            }}
            onCancel={closeEdit}
          />
        </div>
      ) : (
        <>
          <p className="mt-2 text-[15px] leading-[1.5] text-text">{kind.description}</p>
          <TickedList copy={copy} kind={kind} />
          {kind.isAdmin ? (
            <p className="mt-3 text-[14px] leading-[1.5] text-muted">{copy.kinds.adminFixed}</p>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              {kind.retired ? (
                <SecondaryButton
                  type="button"
                  busy={restore.pending}
                  aria-label={copy.kinds.restoreAria(kind.name)}
                  onClick={() =>
                    restore.run(() => restoreKind(school, kind.id), {
                      onDone: () => {
                        onSaid(copy.kinds.restored(kind.name));
                        heading.current?.focus();
                      },
                    })
                  }
                >
                  {restore.pending ? copy.kinds.restoring : copy.kinds.restore}
                </SecondaryButton>
              ) : (
                <>
                  <TextButton
                    ref={editButton}
                    type="button"
                    aria-label={copy.kinds.editAria(kind.name)}
                    onClick={() => setEditing(true)}
                  >
                    {copy.kinds.edit}
                  </TextButton>
                  <ConfirmRemove
                    key={retireKey}
                    label={copy.kinds.retire}
                    ariaLabel={copy.kinds.retireAria(kind.name)}
                    question={copy.kinds.retireQuestion(kind.name)}
                    confirmLabel={copy.kinds.retireConfirm}
                    pendingLabel={copy.kinds.retiring}
                    cancelLabel={copy.kinds.cancel}
                    pending={retire.pending}
                    error={retire.error}
                    onConfirm={() =>
                      retire.run(() => retireKind(school, kind.id), {
                        onDone: () => {
                          setRetireKey((k) => k + 1);
                          onSaid(copy.kinds.retiredDone(kind.name));
                          heading.current?.focus();
                        },
                      })
                    }
                  />
                </>
              )}
              <div className="w-full">
                <FormMessage error={restore.error} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function KindEditForm({
  school,
  kind,
  copy,
  onDone,
  onCancel,
}: {
  school: string;
  kind: KindView;
  copy: StaffCopy;
  onDone: (savedName: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(kind.name);
  const [description, setDescription] = useState(kind.description);
  const [codes, setCodes] = useState<Set<string>>(() => new Set(kind.codes));
  // Rahat's default kinds keep their ticks for now (#186): only the name and
  // the description change, and the ticks go back exactly as they are.
  const ticksPaused = kind.builtInKey !== null;
  const [field, setField] = useState<KindField | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLFieldSetElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = typedName(name);
    setField(null);
    action.run(
      async () => {
        const result = await updateKind(school, kind.id, {
          name,
          description,
          codes: kind.noSignIn ? [] : ticksPaused ? [...kind.codes] : [...codes],
        });
        if (!result.ok) {
          const at = kindField(result.field);
          setField(at);
          if (at === "name") setTimeout(() => nameRef.current?.focus(), 0);
          if (at === "description") setTimeout(() => descriptionRef.current?.focus(), 0);
          if (at === "codes") setTimeout(() => listRef.current?.querySelector("input")?.focus(), 0);
        }
        return result;
      },
      { onDone: () => onDone(typed) },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        ref={nameRef}
        id={`${idBase}-name`}
        label={copy.kinds.nameLabel}
        value={name}
        onChange={(e) => setName(e.target.value)}
        readOnly={action.pending}
        autoComplete="off"
        error={field === "name" ? action.error : null}
        width={WIDTH.name}
      />
      <TextAreaField
        ref={descriptionRef}
        id={`${idBase}-description`}
        label={copy.kinds.descriptionLabel}
        rows={3}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        readOnly={action.pending}
        error={field === "description" ? action.error : null}
        width="w-full"
      />
      {kind.noSignIn ? (
        <p className="text-[14px] leading-[1.5] text-muted">{copy.kinds.nothing}</p>
      ) : ticksPaused ? (
        <div>
          <TickedList copy={copy} kind={kind} />
          <p className="mt-2 text-[14px] leading-[1.5] text-muted">{copy.kinds.codesPaused}</p>
        </div>
      ) : (
        <CodeChecklist
          copy={copy}
          idBase={idBase}
          listRef={listRef}
          chosen={codes}
          readOnly={action.pending}
          error={field === "codes" ? action.error : null}
          onToggle={(code, on) =>
            setCodes((prev) => {
              const next = new Set(prev);
              if (on) next.add(code);
              else next.delete(code);
              return next;
            })
          }
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? copy.kinds.saving : copy.kinds.save}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel}>
          {copy.kinds.cancel}
        </TextButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}
