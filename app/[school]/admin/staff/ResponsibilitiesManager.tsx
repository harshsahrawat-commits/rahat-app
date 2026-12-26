"use client";

/**
 * The school's other responsibilities (docs/school-architecture.md, part 7):
 * head of department, coordinator, examination duty, each from the school's
 * own list, held by a person with dates and, where it applies, a Section, a
 * Class or a subject, on their own page under Staff (Harsh, 13 December
 * 2026). First who holds what, with "Assign" and "Ends
 * on": one is held through its last day, so one whose last day is today or
 * still ahead is current, "until" that day, and can still be ended earlier
 * (a school's own files can end every one on the session's last day, #647);
 * then the list itself: Rahat's presets (#225), which the school
 * stops using or uses again, and its own, added to and, while nobody has
 * ever held one, removed. Every change goes through
 * app/actions/setup-responsibilities.ts, which the database checks again.
 */

import { useId, useRef, useState } from "react";
import {
  addResponsibilityKind,
  assignResponsibility,
  endResponsibility,
  removeResponsibilityKind,
  setResponsibilityKindInUse,
} from "@/app/actions/setup-responsibilities";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import type { SectionWithLabel, StaffOption } from "../structure-reads";
import { todayInIndia } from "../subjects/logic";
import { PrimaryButton, TextButton } from "../ui/buttons";
import EndOnForm from "../ui/EndOnForm";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import Parts from "../ui/Parts";
import { useSetupAction } from "../ui/useSetupAction";
import type { ResponsibilityView } from "./ClassTeachersManager";
import { staffCopy, type StaffCopy } from "./copy";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { focusAfterDelete } from "@/components/app/focus-after-delete";

export type ResponsibilityKindView = {
  code: string;
  label: string;
  /** One of the responsibilities every school starts with: stopped, never removed. */
  preset: boolean;
  /** Stopped: no longer offered, still on every assignment made before. */
  archived: boolean;
};
export type NamedOption = { id: string; name: string };

/** Each part has a page of its own under Staff (Harsh, 13 December 2026), so its heading is the page's. */
const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight focus:outline-none";
const H3 = "text-[18px] font-medium leading-[1.4] text-text";

export default function ResponsibilitiesManager({
  school,
  terms,
  kinds,
  assignments,
  staff,
  sections,
  classes,
  subjects,
  today,
}: {
  school: string;
  terms: Terms;
  /** The school's own responsibilities, in its order. */
  kinds: readonly ResponsibilityKindView[];
  /** Every assignment of a school responsibility, newest first. */
  assignments: readonly ResponsibilityView[];
  staff: readonly StaffOption[];
  /** The shown session's Sections, for "where it applies". */
  sections: readonly SectionWithLabel[];
  classes: readonly NamedOption[];
  subjects: readonly NamedOption[];
  /** Today in India, read on the server, so the page and the browser split the rows alike. */
  today: string;
}) {
  const copy = staffCopy(terms);
  const words = copy.responsibilities;
  const [announce, setAnnounce] = useState<string | null>(null);
  const open = assignments.filter((a) => a.to === null || a.to >= today);
  const earlier = assignments.filter((a) => a.to !== null && a.to < today);
  const labelOf = new Map(kinds.map((k) => [k.code, k.label] as const));
  // A stopped responsibility is no longer given; it keeps its name on the
  // assignments made before.
  const offered = kinds.filter((k) => !k.archived);

  /** Where one applies: its Section, Class, subject, house, club or team, whichever it has. */
  const whereOf = (a: ResponsibilityView) => [a.sectionLabel, a.className, a.subjectName, a.studentGroupName].filter((p): p is string => Boolean(p));

  return (
    <section aria-labelledby="responsibilities" className="min-w-0">
      <h1 id="responsibilities" className={H1}>
        {words.heading}
      </h1>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>

      <div className="mt-6 @min-[44rem]:grid @min-[44rem]:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)] @min-[44rem]:gap-12 @min-[64rem]:gap-16">
        <div className="min-w-0">
          <h3 className={H3}>{words.list.heading}</h3>
          {offered.length === 0 ? (
            <p className="mt-2 text-[15px] text-muted">{words.list.noKinds}</p>
          ) : staff.length === 0 ? (
            <p className="mt-2 text-[15px] text-muted">{copy.classTeachers.noStaff}</p>
          ) : (
            <AssignResponsibilityForm
              school={school}
              copy={copy}
              kinds={offered}
              staff={staff}
              sections={sections}
              classes={classes}
              subjects={subjects}
              onDone={setAnnounce}
            />
          )}
          <div className="mt-4">
            <FormMessage done={announce} />
          </div>
          {open.length === 0 ? (
            <p className="mt-2 text-[15px] text-muted">{words.list.empty}</p>
          ) : (
            <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-surface">
              {open.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-5">
                  <p className="text-[15px] text-text">
                    <Parts
                      parts={[
                        a.staffName,
                        labelOf.get(a.code) ?? a.codeLabel,
                        ...whereOf(a),
                        a.to === null
                          ? words.list.since(dayInWords(a.from) ?? a.from)
                          : words.list.until(dayInWords(a.from) ?? a.from, dayInWords(a.to) ?? a.to),
                      ]}
                    />
                  </p>
                  <EndOnForm
                    label={words.list.end}
                    ariaLabel={words.list.endAria(a.staffName, [labelOf.get(a.code) ?? a.codeLabel, ...whereOf(a)].join(", "))}
                    dateLabel={words.list.fields.endsOn}
                    confirmLabel={words.list.endConfirm}
                    pendingLabel={words.list.ending}
                    cancelLabel={ADMIN_COPY.common.cancel}
                    min={a.from}
                    onEnd={(on) => endResponsibility(school, a.id, on)}
                    onDone={(on) => setAnnounce((on < todayInIndia() ? words.list.ended : words.list.ends)(a.staffName, dayInWords(on) ?? on))}
                  />
                </li>
              ))}
            </ul>
          )}
          {earlier.length > 0 ? (
            <details className="mt-3">
              <summary className="cursor-pointer py-1 text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
                {words.list.earlier(earlier.length)}
              </summary>
              <ul className="mt-1 text-[15px] text-muted">
                {earlier.map((a) => (
                  <li key={a.id} className="py-0.5">
                    <Parts
                      parts={[
                        a.staffName,
                        labelOf.get(a.code) ?? a.codeLabel,
                        ...whereOf(a),
                        words.list.between(dayInWords(a.from) ?? a.from, dayInWords(a.to!) ?? a.to!),
                      ]}
                    />
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>

        <KindsList school={school} copy={copy} kinds={kinds} />
      </div>
    </section>
  );
}

// ─── assigning one ───────────────────────────────────────────────────────────

type Field = Extract<SetupField, "staff" | "responsibility" | "section" | "classLevel" | "subject" | "from">;
const FIELDS: readonly SetupField[] = ["staff", "responsibility", "section", "classLevel", "subject", "from"];

function AssignResponsibilityForm({
  school,
  copy,
  kinds,
  staff,
  sections,
  classes,
  subjects,
  onDone,
}: {
  school: string;
  copy: StaffCopy;
  kinds: readonly ResponsibilityKindView[];
  staff: readonly StaffOption[];
  sections: readonly SectionWithLabel[];
  classes: readonly NamedOption[];
  subjects: readonly NamedOption[];
  onDone: (message: string) => void;
}) {
  const words = copy.responsibilities.list;
  const [staffId, setStaffId] = useState(staff[0]?.id ?? "");
  const [code, setCode] = useState(kinds[0]?.code ?? "");
  const [sectionId, setSectionId] = useState("");
  const [classLevelId, setClassLevelId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [from, setFrom] = useState(() => todayInIndia());
  const [field, setField] = useState<Field | null>(null);
  const refs = {
    staff: useRef<HTMLSelectElement>(null),
    responsibility: useRef<HTMLSelectElement>(null),
    section: useRef<HTMLSelectElement>(null),
    classLevel: useRef<HTMLSelectElement>(null),
    subject: useRef<HTMLSelectElement>(null),
    from: useRef<HTMLInputElement>(null),
  } as const;
  const action = useSetupAction();
  const idBase = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const person = staff.find((s) => s.id === staffId);
    const kind = kinds.find((k) => k.code === code);
    setField(null);
    action.run(
      async () => {
        const result = await assignResponsibility(school, {
          staffId,
          code,
          sectionId: sectionId || null,
          classLevelId: classLevelId || null,
          subjectId: subjectId || null,
          from,
        });
        if (!result.ok && result.field && FIELDS.includes(result.field)) {
          const at = result.field as Field;
          setField(at);
          setTimeout(() => refs[at].current?.focus(), 0);
        }
        return result;
      },
      {
        onDone: () => {
          onDone(words.assigned(person?.name ?? "", kind?.label ?? code));
          refs.staff.current?.focus();
        },
      },
    );
  }

  const errorFor = (at: Field) => (field === at ? action.error : null);
  const select = (
    at: Exclude<Field, "from">,
    label: string,
    value: string,
    set: (v: string) => void,
    options: readonly { value: string; label: string }[],
    none?: string,
  ) => (
    <SelectField
      ref={refs[at]}
      id={`${idBase}-${at}`}
      label={label}
      value={value}
      onChange={(e) => {
        if (!action.pending) set(e.target.value);
      }}
      aria-readonly={action.pending || undefined}
      error={errorFor(at)}
      width={WIDTH.name}
      frameClassName="w-full sm:w-auto sm:min-w-[12rem]"
    >
      {none !== undefined ? <option value="">{none}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </SelectField>
  );

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-col gap-3">
      <h4 className="sr-only">{words.assignHeading}</h4>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        {select("staff", words.fields.staff, staffId, setStaffId, staff.map((s) => ({ value: s.id, label: s.name })))}
        {select("responsibility", words.fields.kind, code, setCode, kinds.map((k) => ({ value: k.code, label: k.label })))}
        <TextField
          ref={refs.from}
          id={`${idBase}-from`}
          type="date"
          label={words.fields.from}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          readOnly={action.pending}
          error={errorFor("from")}
          after={dayWithWeekday(from)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      <p className="text-[15px] leading-[1.5] text-muted">{words.fields.whereHint}</p>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        {select("section", words.fields.section, sectionId, setSectionId, sections.map((s) => ({ value: s.id, label: s.label })), words.none)}
        {select("classLevel", words.fields.classLevel, classLevelId, setClassLevelId, classes.map((c) => ({ value: c.id, label: c.name })), words.none)}
        {select("subject", words.fields.subject, subjectId, setSubjectId, subjects.map((s) => ({ value: s.id, label: s.name })), words.none)}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? words.assigning : words.assign}
        </PrimaryButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}

// ─── the school's list ───────────────────────────────────────────────────────

function KindsList({ school, copy, kinds }: { school: string; copy: StaffCopy; kinds: readonly ResponsibilityKindView[] }) {
  const words = copy.responsibilities.kinds;
  const heading = useRef<HTMLHeadingElement>(null);
  const [announce, setAnnounce] = useState<string | null>(null);

  return (
    <div className="mt-10 min-w-0 @min-[44rem]:mt-0">
      <h3 ref={heading} tabIndex={-1} className={`${H3} focus:outline-none`}>
        {words.heading}
      </h3>
      <AddKindForm school={school} copy={copy} onAdded={() => setAnnounce(null)} />
      <div className="mt-4">
        <FormMessage done={announce} />
      </div>
      {kinds.length === 0 ? (
        <p className="mt-2 text-[15px] text-muted">{words.empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-surface">
          {kinds.map((k) => (
            <li key={k.code} className="px-4 py-2 sm:px-5">
              <KindRow
                school={school}
                copy={copy}
                kind={k}
                onLeft={(message) => {
                  setAnnounce(message);
                  focusAfterDelete(heading.current);
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AddKindForm({ school, copy, onAdded }: { school: string; copy: StaffCopy; onAdded: () => void }) {
  const words = copy.responsibilities.kinds;
  const [label, setLabel] = useState("");
  const [atField, setAtField] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = label.trim().replace(/\s+/g, " ");
    setAtField(false);
    setSummary(null);
    action.run(
      async () => {
        const result = await addResponsibilityKind(school, { label });
        if (!result.ok) {
          if (result.field) {
            setAtField(true);
            setTimeout(() => box.current?.focus(), 0);
          }
          return result;
        }
        setSummary(words.added(typed));
        return result;
      },
      {
        onDone: () => {
          setLabel("");
          onAdded();
          box.current?.focus();
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
        <TextField
          ref={box}
          id={`${idBase}-label`}
          label={words.addLabel}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={atField ? action.error : null}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        />
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? words.adding : words.add}
        </PrimaryButton>
      </div>
      <FormMessage error={atField ? null : action.error} done={summary} />
    </form>
  );
}

function KindRow({
  school,
  copy,
  kind,
  onLeft,
}: {
  school: string;
  copy: StaffCopy;
  kind: ResponsibilityKindView;
  onLeft: (message: string) => void;
}) {
  const words = copy.responsibilities.kinds;
  const remove = useSetupAction();
  const toggle = useSetupAction();
  if (kind.preset) {
    // Rahat's presets are stopped and used again, never removed (#225).
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h4 className={`text-[15px] ${kind.archived ? "text-muted" : "text-text"}`}>{kind.label}</h4>
          {kind.archived ? <p className="text-[15px] text-muted">{words.stoppedNote}</p> : null}
        </div>
        <div className="flex flex-col items-end gap-1">
          <TextButton
            type="button"
            busy={toggle.pending}
            aria-label={kind.archived ? words.useAgainAria(kind.label) : words.stopAria(kind.label)}
            onClick={() =>
              toggle.run(() => setResponsibilityKindInUse(school, kind.code, kind.archived), {
                onDone: () => onLeft(kind.archived ? words.usedAgain(kind.label) : words.stopped(kind.label)),
              })
            }
          >
            {toggle.pending ? words.saving : kind.archived ? words.useAgain : words.stop}
          </TextButton>
          <FormMessage error={toggle.error} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h4 className="text-[15px] text-text">{kind.label}</h4>
      <ConfirmDelete
        label={words.remove}
        ariaLabel={words.removeAria(kind.label)}
        what={words.removeWhat(kind.label)}
        note={words.removeNote}
        pending={remove.pending}
        error={remove.error}
        onConfirm={() =>
          remove.run(() => removeResponsibilityKind(school, kind.code), {
            onDone: () => onLeft(words.removed(kind.label)),
          })
        }
      />
    </div>
  );
}
