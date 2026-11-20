"use client";

/**
 * School set-up › Leave, "Kinds of leave" (docs/leave.md, "Leave types"):
 * every school starts with Rahat's usual list (Casual 12 a year, Medical 10,
 * Maternity 182 days each time, Paternity 15, Duty leave, Leave without
 * pay). The admin renames one, changes its days, adds the school's own, and
 * stops using one, which keeps the leave already taken; Leave without pay is
 * always there and stays unpaid. Every change goes through
 * app/actions/setup-leave.ts, which the database checks again.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): a saved edit returns
 * the focus to its Edit button; a kind that leaves the list sends the focus
 * to the section's heading. Each change is also said in the section's
 * status line.
 */

import { useEffect, useId, useRef, useState } from "react";
import { addLeaveType, restoreLeaveType, retireLeaveType, updateLeaveType } from "@/app/actions/setup-leave";
import { isWithoutPay, sickDayPlaces, type LeaveAllowance, type LeaveCounts, type LeaveType } from "@/lib/leave/types";
import type { Terms } from "@/lib/terms";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { ChoiceGroup, FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { leaveSetupCopy, type LeaveSetupCopy } from "./copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight focus:outline-none";

/**
 * "Paid · 12 days a year · school days counted · First for a sick day";
 * `sickPlace` is the kind's place as sickDayPlaces() counts it.
 */
export function typeSummary(t: LeaveType, c: LeaveSetupCopy["types"], sickPlace?: number): string {
  const parts = [t.paid ? c.paid : c.unpaid];
  if (t.allowance === "year" && t.days !== null) parts.push(c.perYear(t.days));
  else if (t.allowance === "each_time" && t.days !== null) parts.push(c.eachTime(t.days));
  else parts.push(c.none);
  parts.push(t.counts === "all_days" ? c.allDays : c.schoolDays);
  if (sickPlace !== undefined) parts.push(c.sickPlace(sickPlace));
  return parts.join(" · ");
}

export default function LeaveTypesManager({
  school,
  terms,
  types,
}: {
  school: string;
  /** The school's words for Class and Section. The copy is made here, in the browser: its small functions can't cross from the server page. */
  terms: Terms;
  /** Every kind of leave, in the school's order. */
  types: LeaveType[];
}) {
  const copy = leaveSetupCopy(terms);
  const c = copy.types;
  const heading = useRef<HTMLHeadingElement>(null);
  const [announce, setAnnounce] = useState<string | null>(null);
  const active = types.filter((t) => !t.retired);
  const retired = types.filter((t) => t.retired);
  const sickPlaces = sickDayPlaces(types);

  function left(message: string) {
    setAnnounce(message);
    heading.current?.focus();
  }

  return (
    <section aria-labelledby="leave-kinds" className="mt-14 min-w-0">
      <h2 id="leave-kinds" ref={heading} tabIndex={-1} className={H2}>
        {c.heading}
      </h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{c.intro}</p>

      <div className="mt-4">
        <FormMessage done={announce} />
      </div>
      <ul aria-label={c.listLabel} className="mt-2 divide-y divide-border rounded-md border border-border bg-surface">
        {active.map((t) => (
          <li key={t.id} className="px-4 py-3 sm:px-5">
            <TypeRow school={school} type={t} sickPlace={sickPlaces.get(t.id)} copy={copy} onSaid={setAnnounce} onLeft={left} />
          </li>
        ))}
      </ul>

      {retired.length > 0 ? (
        <div className="mt-8">
          <h3 className="text-[18px] font-medium leading-[1.4] text-text">{c.retiredHeading}</h3>
          <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-bg">
            {retired.map((t) => (
              <li key={t.id} className="px-4 py-2 sm:px-5">
                <RetiredRow school={school} type={t} copy={copy} onLeft={left} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <AddTypeForm school={school} copy={copy} onAdded={setAnnounce} />
    </section>
  );
}

// ─── one kind in use ─────────────────────────────────────────────────────────

function TypeRow({
  school,
  type,
  sickPlace,
  copy,
  onSaid,
  onLeft,
}: {
  school: string;
  type: LeaveType;
  /** Its place for a sick day (1 first), or undefined when a sick day never takes it. */
  sickPlace: number | undefined;
  copy: LeaveSetupCopy;
  onSaid: (message: string) => void;
  onLeft: (message: string) => void;
}) {
  const c = copy.types;
  const [editing, setEditing] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const retire = useSetupAction();

  useEffect(() => {
    if (!editing && wasEditing.current) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  if (editing) {
    return (
      <TypeForm
        school={school}
        copy={copy}
        type={type}
        onCancel={() => setEditing(false)}
        onSaved={(name) => {
          onSaid(c.saved(name));
          setEditing(false);
        }}
      />
    );
  }

  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        <p className="text-[18px] font-medium leading-[1.35] text-text">{type.name}</p>
        <p className="mt-0.5 text-[15px] leading-[1.5] text-muted">{typeSummary(type, c, sickPlace)}</p>
        {isWithoutPay(type) ? <p className="mt-0.5 text-[15px] leading-[1.5] text-muted">{c.alwaysThere}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-3">
        <TextButton ref={editButton} type="button" aria-label={c.editLabel(type.name)} onClick={() => setEditing(true)}>
          {c.edit}
        </TextButton>
        {isWithoutPay(type) ? null : (
          <ConfirmRemove
            label={c.retire.button}
            ariaLabel={c.retire.label(type.name)}
            question={c.retire.question(type.name)}
            confirmLabel={c.retire.confirm}
            pendingLabel={c.retire.pending}
            cancelLabel={c.cancel}
            pending={retire.pending}
            error={retire.error}
            onConfirm={() =>
              retire.run(() => retireLeaveType(school, type.id), { onDone: () => onLeft(c.retire.done(type.name)) })
            }
          />
        )}
      </div>
    </div>
  );
}

function RetiredRow({
  school,
  type,
  copy,
  onLeft,
}: {
  school: string;
  type: LeaveType;
  copy: LeaveSetupCopy;
  onLeft: (message: string) => void;
}) {
  const c = copy.types;
  const action = useSetupAction();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
      <div className="min-w-0">
        <p className="text-[15px] text-text">{type.name}</p>
        <p className="text-[15px] text-muted">{typeSummary(type, c)}</p>
      </div>
      <div className="flex flex-col items-end">
        <TextButton
          type="button"
          busy={action.pending}
          aria-label={c.restore.label(type.name)}
          onClick={() => action.run(() => restoreLeaveType(school, type.id), { onDone: () => onLeft(c.restore.done(type.name)) })}
        >
          {action.pending ? c.restore.pending : c.restore.button}
        </TextButton>
        <FormMessage error={action.error} />
      </div>
    </div>
  );
}

// ─── the form: adding one, or changing one ───────────────────────────────────

type Draft = { name: string; paid: boolean; allowance: LeaveAllowance; days: string; counts: LeaveCounts };

function draftOf(type: LeaveType | null): Draft {
  return type
    ? {
        name: type.name,
        paid: type.paid,
        allowance: type.allowance,
        days: type.days === null ? "" : String(type.days),
        counts: type.counts,
      }
    : { name: "", paid: true, allowance: "year", days: "", counts: "school_days" };
}

function TypeForm({
  school,
  copy,
  type,
  onCancel,
  onSaved,
}: {
  school: string;
  copy: LeaveSetupCopy;
  /** The kind being changed; null to add one. */
  type: LeaveType | null;
  onCancel?: () => void;
  onSaved: (name: string) => void;
}) {
  const c = copy.types;
  const f = c.fields;
  const [draft, setDraft] = useState<Draft>(() => draftOf(type));
  const action = useSetupAction();
  const idBase = useId();
  const nameBox = useRef<HTMLInputElement>(null);
  const daysBox = useRef<HTMLInputElement>(null);
  const [field, setField] = useState<"name" | "value" | null>(null);
  // Leave without pay keeps unpaid and counting against nothing: only its name and its days counted change.
  const fixed = type !== null && isWithoutPay(type);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setField(null);
    const name = draft.name.trim().replace(/\s+/g, " ");
    action.run(
      async () => {
        const result = type ? await updateLeaveType(school, type.id, draft) : await addLeaveType(school, draft);
        if (!result.ok && (result.field === "name" || result.field === "value")) {
          const at = result.field;
          setField(at);
          setTimeout(() => (at === "name" ? nameBox : daysBox).current?.focus(), 0);
        }
        return result;
      },
      {
        onDone: () => {
          if (!type) {
            setDraft(draftOf(null));
            nameBox.current?.focus();
          }
          onSaved(name);
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex max-w-[48rem] flex-col gap-5">
      <TextField
        ref={nameBox}
        id={`${idBase}-name`}
        label={f.name}
        value={draft.name}
        onChange={(e) => set({ name: e.target.value })}
        readOnly={action.pending}
        autoComplete="off"
        width={WIDTH.name}
        error={field === "name" ? action.error : null}
      />
      {fixed ? null : (
        <>
          <ChoiceGroup
            name={`${idBase}-paid`}
            legend={f.paid}
            value={draft.paid ? "paid" : "unpaid"}
            onChange={(v) => set({ paid: v === "paid" })}
            readOnly={action.pending}
            options={[
              { value: "paid", label: f.paidYes },
              { value: "unpaid", label: f.paidNo },
            ]}
          />
          <ChoiceGroup
            name={`${idBase}-allowance`}
            legend={f.allowance}
            hint={type ? f.changeHint : undefined}
            layout="column"
            value={draft.allowance}
            onChange={(v) => set({ allowance: v as LeaveAllowance })}
            readOnly={action.pending}
            options={[
              { value: "year", label: f.allowanceYear },
              { value: "each_time", label: f.allowanceEachTime },
              { value: "none", label: f.allowanceNone },
            ]}
          />
          {draft.allowance === "none" ? null : (
            <TextField
              ref={daysBox}
              id={`${idBase}-days`}
              label={f.days}
              hint={f.daysHint}
              inputMode="decimal"
              value={draft.days}
              onChange={(e) => set({ days: e.target.value })}
              readOnly={action.pending}
              autoComplete="off"
              width={WIDTH.number}
              error={field === "value" ? action.error : null}
            />
          )}
        </>
      )}
      <ChoiceGroup
        name={`${idBase}-counts`}
        legend={f.counts}
        layout="column"
        value={draft.counts}
        onChange={(v) => set({ counts: v as LeaveCounts })}
        readOnly={action.pending}
        options={[
          { value: "school_days", label: f.countsSchool },
          { value: "all_days", label: f.countsAll },
        ]}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PrimaryButton type="submit" busy={action.pending}>
          {type ? (action.pending ? c.saving : c.save) : action.pending ? c.add.adding : c.add.button}
        </PrimaryButton>
        {onCancel ? (
          <SecondaryButton type="button" busy={action.pending} onClick={onCancel}>
            {c.cancel}
          </SecondaryButton>
        ) : null}
        <FormMessage error={field ? null : action.error} />
      </div>
    </form>
  );
}

function AddTypeForm({ school, copy, onAdded }: { school: string; copy: LeaveSetupCopy; onAdded: (message: string) => void }) {
  const c = copy.types;
  return (
    <div className="mt-10">
      <h3 className="font-heading font-semibold text-[20px] leading-[1.3] text-text">{c.add.heading}</h3>
      <div className="mt-4">
        <TypeForm school={school} copy={copy} type={null} onSaved={(name) => onAdded(c.add.added(name))} />
      </div>
    </div>
  );
}
