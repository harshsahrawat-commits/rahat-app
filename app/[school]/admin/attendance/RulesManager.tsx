"use client";

/**
 * School set-up › Attendance rules, the list (docs/attendance-rules.md): one
 * row for each Class in the school year shown, with its board's rule and its
 * school's own rule side by side. Each can be set, changed or removed here;
 * a proposal (CBSE's rule for Classes 10 and 12 at a CBSE school, or last
 * school year's rule) only fills the form, and nothing changes until the
 * admin presses Save (F4 of docs/school-configuration-model.md).
 *
 * One form is open at a time, under its Class's row. The form checks what it
 * can in the browser through the same rules the action uses
 * (lib/attendance-rules/setup.ts); the database checks them all again.
 */

import { useId, useState, type ChangeEvent } from "react";
import { removeAttendanceRule, saveAttendanceRule } from "@/app/actions/setup-attendance-rules";
import { type BoardGap, EMPTY_DRAFT, type RuleDraft } from "@/lib/attendance-rules/setup";
import { dayInWords } from "@/lib/school/dates";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import { FormMessage, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { attendanceRulesCopy } from "./copy";

type Kind = "board" | "school";

export type RuleView = {
  id: string;
  minPercent: number;
  countedUntil: string | null;
  /** The day in words, or null for the school year's last day. */
  untilWords: string | null;
  closeDays: number;
  source: string | null;
  /** Where this line is below its board's, said beside it (audit F-158); null when it is not. */
  belowBoard: BoardGap | null;
};

export type ClassRules = {
  classLevelId: string;
  name: string;
  board: RuleView | null;
  school: RuleView | null;
  proposals: Record<Kind, { kind: "cbse" | "carried"; draft: RuleDraft } | null>;
};

type SessionView = { id: string; name: string; startsOn: string; endsOn: string; fromWords: string; toWords: string };

type Editing = { classLevelId: string; kind: Kind; draft: RuleDraft };

const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.25] tracking-tight";

function draftOf(rule: RuleView): RuleDraft {
  return {
    minPercent: String(rule.minPercent),
    countedUntil: rule.countedUntil ?? "",
    closeDays: String(rule.closeDays),
    source: rule.source ?? "",
  };
}

export default function RulesManager({
  school,
  terms,
  session,
  rows,
}: {
  school: string;
  /** The school's words for Class and Section. The copy is made here, in the browser: its small functions can't cross from the server page. */
  terms: Terms;
  session: SessionView;
  rows: ClassRules[];
}) {
  const c = attendanceRulesCopy(terms);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const removal = useSetupAction();

  function open(classLevelId: string, kind: Kind, draft: RuleDraft) {
    setNotice(null);
    setEditing({ classLevelId, kind, draft });
  }

  return (
    <section aria-label={c.listLabel(session.name)} className="mt-10">
      <p role="status" className={notice ? "mb-4 text-[15px] text-muted" : "sr-only"}>
        {notice ?? ""}
      </p>
      <ul className="divide-y divide-border rounded-md border border-border bg-bg">
        {rows.map((row) => (
          <li key={row.classLevelId} className="px-4 py-5 sm:px-6">
            <div className="grid gap-x-8 gap-y-4 @min-[40rem]:grid-cols-[8rem_1fr_1fr]">
              <h2 className={H2}>{row.name}</h2>
              {(["board", "school"] as const).map((kind) => {
                const rule = row[kind];
                const proposal = row.proposals[kind];
                const isOpen = editing?.classLevelId === row.classLevelId && editing.kind === kind;
                return (
                  <div key={kind} className="min-w-0">
                    <p className="text-[13px] font-medium uppercase tracking-wide text-muted">{c.kinds[kind]}</p>
                    {rule ? (
                      <>
                        <p className="mt-1 text-[16px] leading-[1.5] text-text">
                          {c.rule(rule.minPercent, rule.untilWords ?? c.yearEnd)}
                        </p>
                        <p className="text-[15px] leading-[1.5] text-muted">
                          {c.close(rule.closeDays)}
                          {rule.source ? ` · ${c.source(rule.source)}` : ""}
                        </p>
                        {rule.belowBoard ? (
                          <p className="mt-1 text-[15px] leading-[1.5] text-text">{c.belowBoard(rule.belowBoard)}</p>
                        ) : null}
                      </>
                    ) : (
                      <p className="mt-1 text-[16px] leading-[1.5] text-muted">{c.none}</p>
                    )}
                    {!rule && proposal && !isOpen ? (
                      <p className="mt-1 text-[15px] leading-[1.5] text-text">
                        {proposal.kind === "cbse"
                          ? c.proposals.cbse(dayInWords(proposal.draft.countedUntil) ?? c.yearEnd)
                          : c.proposals.carried(Number(proposal.draft.minPercent))}{" "}
                        <span className="text-muted">{c.proposals.note}</span>
                      </p>
                    ) : null}
                    {isOpen ? null : (
                      <div className="mt-1 flex flex-wrap items-center gap-x-4">
                        {rule ? (
                          <>
                            <TextButton
                              type="button"
                              aria-label={c.changeLabel(kind, row.name)}
                              onClick={() => open(row.classLevelId, kind, draftOf(rule))}
                            >
                              {c.change}
                            </TextButton>
                            <ConfirmRemove
                              label={c.remove.label}
                              ariaLabel={c.remove.ariaLabel(kind, row.name)}
                              question={c.remove.question(kind, row.name)}
                              confirmLabel={c.remove.confirm}
                              pendingLabel={c.remove.removing}
                              cancelLabel={c.remove.cancel}
                              pending={removal.pending && removing === rule.id}
                              error={removing === rule.id ? removal.error : null}
                              onConfirm={() => {
                                setRemoving(rule.id);
                                setNotice(null);
                                removal.run(() => removeAttendanceRule(school, rule.id), {
                                  onDone: () => setNotice(c.remove.removed(row.name)),
                                });
                              }}
                            />
                          </>
                        ) : proposal ? (
                          <>
                            <TextButton
                              type="button"
                              aria-label={
                                proposal.kind === "cbse"
                                  ? c.proposals.cbseUseLabel(row.name)
                                  : c.proposals.carriedUseLabel(kind, row.name)
                              }
                              onClick={() => open(row.classLevelId, kind, proposal.draft)}
                            >
                              {proposal.kind === "cbse" ? c.proposals.cbseUse : c.proposals.carriedUse}
                            </TextButton>
                            <TextButton
                              type="button"
                              aria-label={c.setLabel(kind, row.name)}
                              onClick={() => open(row.classLevelId, kind, EMPTY_DRAFT)}
                            >
                              {c.set[kind]}
                            </TextButton>
                          </>
                        ) : (
                          <TextButton
                            type="button"
                            aria-label={c.setLabel(kind, row.name)}
                            onClick={() => open(row.classLevelId, kind, EMPTY_DRAFT)}
                          >
                            {c.set[kind]}
                          </TextButton>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {editing?.classLevelId === row.classLevelId ? (
              <RuleForm
                key={`${editing.classLevelId}-${editing.kind}`}
                school={school}
                terms={terms}
                session={session}
                className={row.name}
                classLevelId={row.classLevelId}
                kind={editing.kind}
                start={editing.draft}
                onCancel={() => setEditing(null)}
                onSaved={() => {
                  setEditing(null);
                  setNotice(c.form.saved(row.name));
                }}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RuleForm({
  school,
  terms,
  session,
  className,
  classLevelId,
  kind,
  start,
  onCancel,
  onSaved,
}: {
  school: string;
  terms: Terms;
  session: SessionView;
  className: string;
  classLevelId: string;
  kind: Kind;
  start: RuleDraft;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const f = attendanceRulesCopy(terms).form;
  const [draft, setDraft] = useState<RuleDraft>(start);
  const [field, setField] = useState<SetupField | null>(null);
  const action = useSetupAction();
  const idBase = useId();
  const headingId = `${idBase}-heading`;
  const errorFor = (name: SetupField) => (field === name ? action.error : null);
  const set = (key: keyof RuleDraft) => (e: ChangeEvent<HTMLInputElement>) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <form
      aria-labelledby={headingId}
      className="mt-5 flex max-w-[56rem] flex-col gap-5 rounded-md border border-edge bg-surface p-4 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (action.pending) return;
        setField(null);
        action.run(
          async () => {
            const result = await saveAttendanceRule(school, { sessionId: session.id, classLevelId, setBy: kind, draft });
            if (!result.ok) setField(result.field ?? null);
            return result;
          },
          { onDone: onSaved },
        );
      }}
    >
      <h3 id={headingId} className="font-heading font-semibold text-text text-[20px] leading-[1.25]">
        {f.heading(kind, className)}
      </h3>
      <div className="grid gap-5 @min-[44rem]:grid-cols-2">
        <TextField
          id={`${idBase}-percent`}
          label={f.percent}
          hint={f.percentHint}
          error={errorFor("value")}
          inputMode="numeric"
          autoFocus
          value={draft.minPercent}
          onChange={set("minPercent")}
          readOnly={action.pending}
          suffix={f.percentSuffix}
          width={WIDTH.number}
        />
        <TextField
          id={`${idBase}-until`}
          type="date"
          label={f.until}
          optional={f.optional}
          hint={f.untilHint(session.fromWords, session.toWords)}
          error={errorFor("endsOn")}
          min={session.startsOn}
          max={session.endsOn}
          value={draft.countedUntil}
          onChange={set("countedUntil")}
          readOnly={action.pending}
          width={WIDTH.date}
        />
        <TextField
          id={`${idBase}-close`}
          label={f.close}
          hint={f.closeHint}
          error={errorFor("capacity")}
          inputMode="numeric"
          value={draft.closeDays}
          onChange={set("closeDays")}
          readOnly={action.pending}
          suffix={f.closeSuffix}
          width={WIDTH.number}
        />
        <TextField
          id={`${idBase}-source`}
          label={f.source}
          optional={f.optional}
          hint={f.sourceHint}
          error={errorFor("description")}
          value={draft.source}
          onChange={set("source")}
          readOnly={action.pending}
          width={WIDTH.wide}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? f.saving : f.save}
        </PrimaryButton>
        <SecondaryButton type="button" busy={action.pending} onClick={onCancel}>
          {f.cancel}
        </SecondaryButton>
        <FormMessage error={field === null ? action.error : null} done={action.done} />
      </div>
    </form>
  );
}
