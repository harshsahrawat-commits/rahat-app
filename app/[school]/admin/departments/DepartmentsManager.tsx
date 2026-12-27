"use client";

/**
 * School set-up › Departments (docs/departments.md, "The Departments page"):
 * one card per work department, side by side on a wide screen. Each card
 * says whether the department is on, and while it is off where its work
 * goes; lists who is in it with their dates, the head and their named jobs;
 * puts someone in it; switches it on or off; renames it; and keeps its named
 * jobs. On Finance, Medical, Transport and Library it says what being in it lets a person see,
 * before the admin puts someone in, and lets the admin untick that for one
 * person (D5). Below the cards the admin adds a department of the school's
 * own.
 *
 * The database decides every rule (migrations 20261120220000 and
 * 20261121180000): a department that is on always has someone in it who can
 * sign in, the Office is never switched off, and
 * a department is switched off only by naming one that is on to take its
 * work. The cards only offer what it would let through: Switch on waits
 * until someone is in it for every day ahead (firstEmptyDay, the database's
 * own walk), and Remove is offered only for a place put in by mistake. Every
 * change goes through app/actions/setup-departments.ts.
 */

import { useId, useRef, useState } from "react";
import {
  addDepartment,
  addDepartmentJob,
  addDepartmentMember,
  changeDepartment,
  endDepartmentMember,
  giveDepartmentJob,
  removeDepartmentMember,
  renameDepartmentJob,
  retireDepartmentJob,
  setDepartmentAccess,
  setDepartmentHead,
  switchDepartmentOff,
  switchDepartmentOn,
  takeBackDepartmentJob,
} from "@/app/actions/setup-departments";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import { accessHasTick, keptOutByKind, OFFICE_KEY, otherOperationsPlace } from "@/lib/school/departments";
import type { SetupResult } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { todayInIndia } from "../subjects/logic";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "../ui/buttons";
import EndOnForm from "../ui/EndOnForm";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import Parts from "../ui/Parts";
import { useSetupAction } from "../ui/useSetupAction";
import { departmentsCopy, type DepartmentsCopy } from "./copy";
import type { DepartmentJobView, DepartmentMemberView, DepartmentView, StaffChoice } from "./read";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { focusAfterDelete } from "@/components/app/focus-after-delete";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const H3 = "font-heading font-semibold text-text text-[22px] leading-[1.25]";
const H4 = "text-[18px] font-medium leading-[1.4] text-text";
const day = (iso: string) => dayInWords(iso) ?? iso;

export default function DepartmentsManager({
  school,
  terms,
  departments,
  staff,
  today,
}: {
  school: string;
  terms: Terms;
  departments: readonly DepartmentView[];
  staff: readonly StaffChoice[];
  /** Today in India, read on the server, so the page and the browser split the places alike. */
  today: string;
}) {
  const copy = departmentsCopy(terms);
  const switchedOn = departments.filter((d) => d.isOn).map((d) => ({ id: d.id, name: d.name, office: d.builtInKey === OFFICE_KEY }));
  // The Office's name as the school keeps it: an off department's work goes there when it names no other.
  const officeName = departments.find((d) => d.builtInKey === OFFICE_KEY)?.name ?? "";

  return (
    <>
      <section aria-labelledby="work-departments" className="mt-10">
        <h2 id="work-departments" className={H2}>
          {copy.work.heading}
        </h2>
        <ul aria-label={copy.work.listLabel} className="mt-5 grid gap-5 @min-[60rem]:grid-cols-2 @min-[100rem]:grid-cols-3">
          {departments.map((d) => (
            <li key={d.id} id={`department-${d.id}`} className="min-w-0 scroll-mt-16">
              <DepartmentCard
                school={school}
                copy={copy}
                department={d}
                staff={staff}
                switchedOn={switchedOn.filter((o) => o.id !== d.id)}
                officeName={officeName}
                today={today}
              />
            </li>
          ))}
        </ul>
      </section>
      <AddDepartmentForm school={school} copy={copy} />
    </>
  );
}

// ─── one department ──────────────────────────────────────────────────────────

function DepartmentCard({
  school,
  copy,
  department: d,
  staff,
  switchedOn,
  officeName,
  today,
}: {
  school: string;
  copy: DepartmentsCopy;
  department: DepartmentView;
  staff: readonly StaffChoice[];
  /** The other departments that are on: where this one's work can go. */
  switchedOn: readonly { id: string; name: string; office: boolean }[];
  /** The Office's name as the school keeps it. */
  officeName: string;
  today: string;
}) {
  const [announce, setAnnounce] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const isOffice = d.builtInKey === OFFICE_KEY;
  // A head today or one still to begin: "Make head" waits until that headship is ended.
  const hasHead = d.members.some((m) => headAhead(m, today));
  const said = (message: string) => {
    setAnnounce(message);
    focusAfterDelete(heading.current);
  };

  return (
    <article aria-labelledby={`${d.id}-name`} className="flex h-full flex-col gap-4 rounded-md border border-border bg-surface px-5 py-4">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h3 ref={heading} id={`${d.id}-name`} tabIndex={-1} className={`${H3} focus:outline-none`}>
            {d.name}
          </h3>
          {d.purpose ? <p className="mt-1 text-[15px] leading-[1.5] text-muted">{d.purpose}</p> : null}
        </div>
        <span
          className={`shrink-0 rounded-full border px-3 py-0.5 text-[15px] ${
            d.isOn ? "border-edge bg-current-page text-text" : "border-border text-muted"
          }`}
        >
          {d.isOn ? copy.work.on : copy.work.off}
        </span>
      </header>
      {!d.isOn ? (
        <p className="text-[15px] text-text">
          {copy.work.workGoesTo(d.workGoesTo && !d.workGoesTo.office ? d.workGoesTo.name : copy.switching.office(d.workGoesTo?.name ?? officeName))}
        </p>
      ) : isOffice ? (
        <p className="text-[15px] text-muted">{copy.work.officeNote(d.name)}</p>
      ) : null}
      {d.isOn ? <p className="text-[15px] leading-[1.5] text-muted">{copy.work.reads(d.name, isOffice)}</p> : null}
      {d.access ? <p className="text-[15px] leading-[1.5] text-muted">{copy.work.access(d.name, d.access, d.isOn, d.accessWaits)}</p> : null}

      {renaming ? (
        <RenameForm
          school={school}
          copy={copy}
          department={d}
          onClose={(message) => {
            setRenaming(false);
            if (message) said(message);
          }}
        />
      ) : null}

      <div>
        <h4 className="sr-only">{copy.work.membersLabel(d.name)}</h4>
        {d.members.length === 0 ? (
          <p className="text-[15px] text-muted">{copy.work.noMembers}</p>
        ) : (
          <ul aria-label={copy.work.membersLabel(d.name)} className="divide-y divide-border rounded-md border border-border bg-bg">
            {d.members.map((m) => (
              <li key={m.id} className="px-4 py-2">
                <MemberRow
                  school={school}
                  copy={copy}
                  department={d}
                  member={m}
                  canBeHead={!hasHead}
                  today={today}
                  onDone={said}
                />
              </li>
            ))}
          </ul>
        )}
        {d.earlier.length > 0 ? (
          <details className="mt-2">
            <summary className="cursor-pointer py-1 text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
              {copy.work.earlier(d.earlier.length)}
            </summary>
            <ul className="mt-1 text-[15px] text-muted">
              {d.earlier.map((m) => (
                <li key={m.id} className="py-0.5">
                  <Parts parts={[m.name, copy.member.between(day(m.from), day(m.to!))]} />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      <AddMemberForm school={school} copy={copy} department={d} staff={staff} onDone={said} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {d.isOn ? (
          isOffice ? null : (
            <WorkGoesForm
              school={school}
              copy={copy}
              department={d}
              switchedOn={switchedOn}
              mode="off"
              onDone={said}
            />
          )
        ) : (
          <>
            <SwitchOnButton school={school} copy={copy} department={d} onDone={said} />
            <WorkGoesForm school={school} copy={copy} department={d} switchedOn={switchedOn} mode="move" onDone={said} />
          </>
        )}
        {renaming ? null : (
          <TextButton type="button" aria-label={copy.rename.buttonAria(d.name)} onClick={() => setRenaming(true)}>
            {copy.rename.button}
          </TextButton>
        )}
      </div>

      <JobsPanel school={school} copy={copy} department={d} onDone={said} />
      <FormMessage done={announce} />
    </article>
  );
}

// ─── who is in it ────────────────────────────────────────────────────────────

/** The member's facts in one line: head, their dates, a joining or last day ahead, no sign-in, their jobs. */
/** Head today, or a headship still to begin. */
function headAhead(m: DepartmentMemberView, today: string): boolean {
  return m.head !== null && (m.head.to === null || m.head.to >= today);
}

function memberParts(copy: DepartmentsCopy, d: DepartmentView, m: DepartmentMemberView, today: string): string[] {
  const words = copy.member;
  const ticked = d.access !== null && accessHasTick(d.access) ? d.access : null;
  const dates =
    m.to !== null ? words.until(day(m.from), day(m.to)) : m.from > today ? words.from(day(m.from)) : words.since(day(m.from));
  const head =
    m.head === null || !headAhead(m, today)
      ? []
      : m.head.from > today
        ? [words.headFrom(day(m.head.from))]
        : m.head.to !== null && m.head.to !== m.to
          ? [words.head, words.headUntil(day(m.head.to))]
          : [words.head];
  return [
    ...head,
    dates,
    ...(m.joinedOn !== null && m.joinedOn > today ? [words.joins(day(m.joinedOn))] : []),
    ...(m.leftOn !== null && m.leftOn >= today ? [words.leaves(day(m.leftOn))] : []),
    ...(m.signsIn ? [] : [m.ownBus ? words.ownBus : words.noSignIn]),
    // What the place lets them see (D5): only said when it is not what the card says for everyone.
    ...(ticked !== null && m.signsIn && !m.carriesAccess ? [words.noAccess(d.name, ticked)] : []),
    ...(ticked !== null && m.signsIn && m.accessTaken ? [words.accessTaken(ticked)] : []),
    ...m.jobs.map((j) => j.name),
  ];
}

function MemberRow({
  school,
  copy,
  department: d,
  member: m,
  canBeHead,
  today,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  department: DepartmentView;
  member: DepartmentMemberView;
  /** Nobody is head today or about to be: anyone may be made it. */
  canBeHead: boolean;
  today: string;
  onDone: (message: string) => void;
}) {
  const words = copy.member;
  const head = useSetupAction();
  const remove = useSetupAction();
  const access = useSetupAction();
  // The box shows what was asked for while the save and the page's redraw are on their way, so a tick or an untick
  // answers at once; a refusal puts it back to what the database holds, with the reason beneath.
  const [askedAccess, setAskedAccess] = useState(m.carriesAccess);
  const heads = headAhead(m, today);
  // Everyone in the Office does its work, so its rows have no box (accessHasTick).
  const ticked = d.access !== null && accessHasTick(d.access) ? d.access : null;
  const unheld = d.jobs.filter((j) => !m.jobs.some((held) => held.id === j.id));

  return (
    <div className="flex flex-col gap-1">
      <p className="text-[15px] leading-[1.5] text-text">
        <span className="font-medium">{m.name}</span>
        <span className="text-muted">
          {" · "}
          <Parts parts={memberParts(copy, d, m, today)} />
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-x-3">
        {ticked !== null && m.signsIn ? (
          <AccessBox
            label={words.access(ticked)}
            ariaLabel={words.accessAria(m.name, d.name, ticked)}
            checked={access.pending ? askedAccess : m.carriesAccess}
            pending={access.pending}
            onChange={() => {
              const carries = !m.carriesAccess;
              setAskedAccess(carries);
              access.run(() => setDepartmentAccess(school, m.id, carries), {
                onDone: () => onDone((carries ? words.accessOn : words.accessOff)(m.name, d.name, ticked, d.accessWaits)),
              });
            }}
          />
        ) : null}
        {heads || canBeHead ? (
          <TextButton
            type="button"
            busy={head.pending}
            aria-label={heads ? words.notHeadAria(m.name, d.name) : words.makeHeadAria(m.name, d.name)}
            onClick={() =>
              head.run(() => setDepartmentHead(school, m.id, !heads), {
                onDone: () => onDone(heads ? words.headCleared(m.name, d.name) : words.headSet(m.name, d.name)),
              })
            }
          >
            {heads ? words.notHead : words.makeHead}
          </TextButton>
        ) : null}
        <EndOnForm
          label={words.end}
          ariaLabel={words.endAria(m.name, d.name)}
          dateLabel={words.endsOn}
          confirmLabel={words.endConfirm}
          pendingLabel={words.ending}
          cancelLabel={ADMIN_COPY.common.cancel}
          min={m.from > today ? m.from : today}
          onEnd={(on) => endDepartmentMember(school, m.id, on)}
          onDone={(on) => onDone((on < todayInIndia() ? words.ended : words.ends)(m.name, d.name, day(on)))}
        />
        {m.from >= today ? (
          <ConfirmDelete
            verb="remove"
            label={words.remove}
            ariaLabel={words.removeAria(m.name, d.name)}
            what={words.removeWhat(m.name, d.name)}
            note={words.removeNote}
            pending={remove.pending}
            error={remove.error}
            onConfirm={() =>
              remove.run(() => removeDepartmentMember(school, m.id), { onDone: () => onDone(words.removed(m.name, d.name)) })
            }
          />
        ) : null}
        {unheld.length > 0 ? <GiveJobForm school={school} copy={copy} member={m} jobs={unheld} today={today} onDone={onDone} /> : null}
        {m.jobs.map((j) => (
          <TakeBackJob key={j.id} school={school} copy={copy} member={m} job={j} onDone={onDone} />
        ))}
      </div>
      <FormMessage error={head.error} />
      <FormMessage error={access.error} />
    </div>
  );
}

/**
 * The checkbox for the access a place carries (D5), saved as it is pressed:
 * ticked while being in the department lets the member see what it carries.
 * While it saves, it keeps its state and ignores presses.
 */
function AccessBox({
  label,
  ariaLabel,
  checked,
  pending,
  onChange,
}: {
  label: string;
  ariaLabel: string;
  checked: boolean;
  pending: boolean;
  onChange: () => void;
}) {
  return (
    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-[15px] text-text">
      <input
        type="checkbox"
        checked={checked}
        aria-label={ariaLabel}
        aria-readonly={pending || undefined}
        onChange={() => {
          if (!pending) onChange();
        }}
        className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      />
      {label}
    </label>
  );
}

function AddMemberForm({
  school,
  copy,
  department: d,
  staff,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  department: DepartmentView;
  staff: readonly StaffChoice[];
  onDone: (message: string) => void;
}) {
  const words = copy.add;
  // Someone already in it on a day ahead is not offered again.
  const free = staff.filter((s) => !d.members.some((m) => m.staffId === s.id));
  // Nor someone whose kind of account keeps them out of it: a teacher, and the admin outside the Office.
  const choices = free.filter((s) => keptOutByKind(s.role, d.builtInKey) === null);
  const keptOut = choices.length < free.length ? <p className="text-[15px] leading-[1.5] text-muted">{words.keptOut(d.name, d.builtInKey === OFFICE_KEY)}</p> : null;
  const [staffId, setStaffId] = useState(choices[0]?.id ?? "");
  const [from, setFrom] = useState(() => todayInIndia());
  const [field, setField] = useState<"staff" | "from" | null>(null);
  const person = useRef<HTMLSelectElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();
  const chosen = choices.some((s) => s.id === staffId) ? staffId : (choices[0]?.id ?? "");
  const chosenPerson = choices.find((s) => s.id === chosen);

  if (staff.length === 0) return <p className="text-[15px] text-muted">{words.noStaff}</p>;
  if (choices.length === 0) return keptOut;
  const inAnother = chosenPerson === undefined ? null : otherOperationsPlace(chosenPerson.operations, { id: d.id, key: d.builtInKey }, from);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const name = choices.find((s) => s.id === chosen)?.name ?? "";
    setField(null);
    action.run(
      async () => {
        const result = await addDepartmentMember(school, d.id, { staffId: chosen, from });
        if (!result.ok && (result.field === "staff" || result.field === "from")) {
          const at = result.field;
          setField(at);
          setTimeout(() => (at === "staff" ? person : date).current?.focus(), 0);
        }
        return result;
      },
      { onDone: () => onDone(words.added(name, d.name)) },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <h4 className={H4}>
        <span aria-hidden="true">{words.heading}</span>
        <span className="sr-only">{words.headingFor(d.name)}</span>
      </h4>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <SelectField
          ref={person}
          id={`${idBase}-staff`}
          label={words.person}
          value={chosen}
          onChange={(e) => {
            if (!action.pending) setStaffId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={field === "staff" ? action.error : null}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[14rem]"
        >
          {choices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.signsIn ? s.name : `${s.name} (${s.ownBus ? copy.member.ownBus : copy.member.noSignIn})`}
            </option>
          ))}
        </SelectField>
        <TextField
          ref={date}
          id={`${idBase}-from`}
          type="date"
          label={words.from}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          readOnly={action.pending}
          error={field === "from" ? action.error : null}
          after={dayWithWeekday(from)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      {keptOut}
      {/* The refusal under Person says the same words. */}
      {chosenPerson !== undefined && inAnother !== null && field !== "staff" ? (
        <p className="text-[15px] leading-[1.5] text-muted">{words.inAnother(chosenPerson.name, inAnother, todayInIndia())}</p>
      ) : null}
      {chosenPerson !== undefined && !chosenPerson.signsIn ? (
        <p className="text-[15px] leading-[1.5] text-muted">{words.noSignInNote(chosenPerson.name, d.name, chosenPerson.ownBus)}</p>
      ) : null}
      {chosenPerson !== undefined && chosenPerson.signsIn && inAnother === null && d.access !== null ? (
        <p className="text-[15px] leading-[1.5] text-muted">
          {accessHasTick(d.access) && chosenPerson.takenAway.includes(d.access)
            ? words.accessTakenNote(chosenPerson.name, d.name, d.access)
            : words.accessNote(chosenPerson.name, d.name, d.access, d.isOn, d.accessWaits)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <SecondaryButton type="submit" busy={action.pending}>
          {action.pending ? words.adding : words.button}
        </SecondaryButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}

// ─── on and off ──────────────────────────────────────────────────────────────

function SwitchOnButton({
  school,
  copy,
  department: d,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  department: DepartmentView;
  onDone: (message: string) => void;
}) {
  const words = copy.switching;
  const action = useSetupAction();
  if (d.firstEmptyDay !== null) {
    // The database would refuse it: say what is missing instead of offering a press.
    return (
      <p className="text-[15px] text-muted">
        {d.members.length === 0
          ? words.needsSomeone
          : !d.members.some((m) => m.signsIn)
            ? words.needsSignIn
            : d.members.some((m) => !m.signsIn)
              ? words.gapSignIn(day(d.firstEmptyDay))
              : words.gap(day(d.firstEmptyDay))}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <PrimaryButton
        type="button"
        busy={action.pending}
        aria-label={words.switchOnAria(d.name)}
        onClick={() => action.run(() => switchDepartmentOn(school, d.id), { onDone: () => onDone(words.switchedOn(d.name)) })}
      >
        {action.pending ? words.switchingOn : words.switchOn}
      </PrimaryButton>
      <FormMessage error={action.error} />
    </div>
  );
}

/**
 * "Switch off" for a department that is on, and "Change where its work goes"
 * for one that is off: both name a department that is on to take its work.
 */
function WorkGoesForm({
  school,
  copy,
  department: d,
  switchedOn,
  mode,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  department: DepartmentView;
  switchedOn: readonly { id: string; name: string; office: boolean }[];
  mode: "off" | "move";
  onDone: (message: string) => void;
}) {
  const words = copy.switching;
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(() => d.workGoesTo?.id ?? switchedOn[0]?.id ?? "");
  const action = useSetupAction();
  const idBase = useId();
  const chosen = switchedOn.some((o) => o.id === to) ? to : (switchedOn[0]?.id ?? "");

  if (!open) {
    return (
      <TextButton
        type="button"
        aria-label={mode === "off" ? words.switchOffAria(d.name) : words.sendElsewhereAria(d.name)}
        onClick={() => setOpen(true)}
      >
        {mode === "off" ? words.switchOff : words.sendElsewhere}
      </TextButton>
    );
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const target = switchedOn.find((o) => o.id === chosen);
    // "Its work goes to the Office", as the card says it, never "to Office";
    // a renamed Office by the name the school gave it.
    const name = target === undefined ? "" : target.office ? words.office(target.name) : target.name;
    action.run(() => switchDepartmentOff(school, d.id, chosen), {
      onDone: () => {
        setOpen(false);
        onDone(mode === "off" ? words.switchedOff(d.name, name) : words.sent(d.name, name));
      },
    });
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !action.pending) setOpen(false);
      }}
      className="flex w-full flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4"
    >
      {mode === "off" ? (
        <>
          <h4 className={H4}>{words.offHeading(d.name)}</h4>
          <p className="text-[15px] text-muted">{words.offIntro}</p>
        </>
      ) : null}
      {switchedOn.length === 0 ? (
        <p className="text-[15px] text-muted">{words.noneOn}</p>
      ) : (
        <SelectField
          id={`${idBase}-to`}
          label={words.workGoes}
          value={chosen}
          onChange={(e) => {
            if (!action.pending) setTo(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          width={WIDTH.name}
          autoFocus
        >
          {switchedOn.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </SelectField>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {switchedOn.length > 0 ? (
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? words.switchingOff : mode === "off" ? words.offConfirm : words.sendConfirm}
          </PrimaryButton>
        ) : null}
        <TextButton type="button" onClick={() => !action.pending && setOpen(false)}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
      <FormMessage error={action.error} />
    </form>
  );
}

// ─── its name ────────────────────────────────────────────────────────────────

function RenameForm({
  school,
  copy,
  department: d,
  onClose,
}: {
  school: string;
  copy: DepartmentsCopy;
  department: DepartmentView;
  onClose: (message: string | null) => void;
}) {
  const words = copy.rename;
  const [name, setName] = useState(d.name);
  const [purpose, setPurpose] = useState(d.purpose ?? "");
  const [field, setField] = useState<"name" | "description" | null>(null);
  const action = useSetupAction();
  const idBase = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = name.trim().replace(/\s+/g, " ");
    setField(null);
    action.run(
      async () => {
        const result = await changeDepartment(school, d.id, { name, purpose: purpose || null });
        if (!result.ok && (result.field === "name" || result.field === "description")) setField(result.field);
        return result;
      },
      { onDone: () => onClose(words.saved(typed)) },
    );
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !action.pending) onClose(null);
      }}
      className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-3 sm:p-4"
    >
      <TextField
        id={`${idBase}-name`}
        label={words.name}
        value={name}
        onChange={(e) => setName(e.target.value)}
        readOnly={action.pending}
        autoComplete="off"
        autoFocus
        error={field === "name" ? action.error : null}
        width={WIDTH.name}
      />
      <TextField
        id={`${idBase}-purpose`}
        label={words.purpose}
        optional={ADMIN_COPY.common.optional}
        value={purpose}
        onChange={(e) => setPurpose(e.target.value)}
        readOnly={action.pending}
        autoComplete="off"
        error={field === "description" ? action.error : null}
        width={WIDTH.wide}
      />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? words.saving : words.save}
        </PrimaryButton>
        <TextButton type="button" onClick={() => !action.pending && onClose(null)}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}

// ─── named jobs ──────────────────────────────────────────────────────────────

function GiveJobForm({
  school,
  copy,
  member: m,
  jobs,
  today,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  member: DepartmentMemberView;
  jobs: readonly DepartmentJobView[];
  today: string;
  onDone: (message: string) => void;
}) {
  const words = copy.jobs;
  // A place that begins later, or a person who joins the school later, holds
  // the job only from then (jobHoldersOn), so the words say when.
  const holdsFrom = m.joinedOn !== null && m.joinedOn > m.from ? m.joinedOn : m.from;
  const [jobId, setJobId] = useState("");
  const action = useSetupAction();
  const idBase = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending || !jobId) return;
    const job = jobs.find((j) => j.id === jobId)?.name ?? "";
    action.run(() => giveDepartmentJob(school, m.id, jobId), {
      onDone: () => {
        setJobId("");
        onDone(holdsFrom > today ? words.givenFrom(m.name, job, day(holdsFrom)) : words.given(m.name, job));
      },
    });
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <label htmlFor={`${idBase}-job`} className="sr-only">
        {words.giveAria(m.name)}
      </label>
      <select
        id={`${idBase}-job`}
        value={jobId}
        onChange={(e) => {
          if (!action.pending) setJobId(e.target.value);
        }}
        aria-readonly={action.pending || undefined}
        className="min-h-[44px] rounded-md border border-edge bg-bg px-2 py-1 text-[15px] text-text"
      >
        <option value="">{words.giveChoose}</option>
        {jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {j.name}
          </option>
        ))}
      </select>
      <TextButton type="submit" busy={action.pending} aria-label={words.giveAria(m.name)}>
        {words.give}
      </TextButton>
      <FormMessage error={action.error} />
    </form>
  );
}

function TakeBackJob({
  school,
  copy,
  member: m,
  job,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  member: DepartmentMemberView;
  job: { id: string; name: string };
  onDone: (message: string) => void;
}) {
  const words = copy.jobs;
  const action = useSetupAction();
  return (
    <span className="inline-flex flex-col">
      {/* Takes a job back without asking: the same press gives it again. Whether it should ask is the owner's to say. */}
      <TextButton
        type="button"
        busy={action.pending}
        aria-label={words.takeBackAria(m.name, job.name)}
        onClick={() => action.run(() => takeBackDepartmentJob(school, m.id, job.id), { onDone: () => onDone(words.takenBack(m.name, job.name)) })}
      >
        {`${words.takeBack}: ${job.name}`}
      </TextButton>
      <FormMessage error={action.error} />
    </span>
  );
}

function JobsPanel({
  school,
  copy,
  department: d,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  department: DepartmentView;
  onDone: (message: string) => void;
}) {
  const words = copy.jobs;
  return (
    <details className="border-t border-border pt-3">
      <summary className="cursor-pointer py-1 text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
        {words.summary(d.jobs.length)}
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        <p className="text-[15px] leading-[1.5] text-muted">{words.intro}</p>
        {d.jobs.length === 0 ? (
          <p className="text-[15px] text-muted">{words.none}</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border bg-bg">
            {d.jobs.map((j) => (
              <li key={j.id} className="px-4 py-2">
                <JobRow school={school} copy={copy} job={j} onDone={onDone} />
              </li>
            ))}
          </ul>
        )}
        <AddJobForm school={school} copy={copy} department={d} onDone={onDone} />
      </div>
    </details>
  );
}

function JobRow({
  school,
  copy,
  job: j,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  job: DepartmentJobView;
  onDone: (message: string) => void;
}) {
  const words = copy.jobs;
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(j.name);
  const rename = useSetupAction();
  const retire = useSetupAction();
  const idBase = useId();

  if (renaming) {
    return (
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (rename.pending) return;
          const typed = name.trim().replace(/\s+/g, " ");
          rename.run(() => renameDepartmentJob(school, j.id, { name }), {
            onDone: () => {
              setRenaming(false);
              onDone(words.renamed(typed));
            },
          });
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !rename.pending) setRenaming(false);
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <TextField
          id={`${idBase}-name`}
          label={words.rename}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={rename.pending}
          autoComplete="off"
          autoFocus
          error={rename.error}
          width={WIDTH.name}
        />
        <PrimaryButton type="submit" busy={rename.pending}>
          {rename.pending ? ADMIN_COPY.common.saving : ADMIN_COPY.common.save}
        </PrimaryButton>
        <TextButton type="button" onClick={() => !rename.pending && setRenaming(false)}>
          {ADMIN_COPY.common.cancel}
        </TextButton>
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <p className="text-[15px] text-text">
        <Parts parts={[j.name, ...(j.rahat ? [words.rahat] : []), j.holders.length > 0 ? j.holders.join(", ") : words.nobody]} />
      </p>
      <div className="flex flex-wrap items-center gap-x-3">
        <TextButton type="button" aria-label={words.renameAria(j.name)} onClick={() => setRenaming(true)}>
          {words.rename}
        </TextButton>
        {j.rahat ? null : (
          <ConfirmRemove
            label={words.retire}
            ariaLabel={words.retireAria(j.name)}
            question={words.retireQuestion(j.name)}
            confirmLabel={words.retireConfirm}
            pendingLabel={words.retiring}
            cancelLabel={ADMIN_COPY.common.cancel}
            pending={retire.pending}
            error={retire.error}
            onConfirm={() => retire.run(() => retireDepartmentJob(school, j.id), { onDone: () => onDone(words.retired(j.name)) })}
          />
        )}
      </div>
    </div>
  );
}

function AddJobForm({
  school,
  copy,
  department: d,
  onDone,
}: {
  school: string;
  copy: DepartmentsCopy;
  department: DepartmentView;
  onDone: (message: string) => void;
}) {
  const words = copy.jobs;
  const [name, setName] = useState("");
  const action = useSetupAction();
  const box = useRef<HTMLInputElement>(null);
  const idBase = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = name.trim().replace(/\s+/g, " ");
    action.run(() => addDepartmentJob(school, d.id, { name }), {
      onDone: () => {
        setName("");
        onDone(words.added(typed));
        box.current?.focus();
      },
    });
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <TextField
        ref={box}
        id={`${idBase}-job`}
        label={words.addLabel}
        value={name}
        onChange={(e) => setName(e.target.value)}
        readOnly={action.pending}
        autoComplete="off"
        error={action.error}
        width={WIDTH.name}
        frameClassName="w-full sm:w-auto sm:min-w-[14rem]"
      />
      <SecondaryButton type="submit" busy={action.pending}>
        {action.pending ? words.adding : words.add}
      </SecondaryButton>
    </form>
  );
}

// ─── a department of the school's own ────────────────────────────────────────

function AddDepartmentForm({ school, copy }: { school: string; copy: DepartmentsCopy }) {
  const words = copy.newDepartment;
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [field, setField] = useState<"name" | "description" | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = name.trim().replace(/\s+/g, " ");
    setField(null);
    setSummary(null);
    action.run(
      async (): Promise<SetupResult> => {
        const result = await addDepartment(school, { name, purpose: purpose || null });
        if (!result.ok && (result.field === "name" || result.field === "description")) {
          setField(result.field);
          setTimeout(() => box.current?.focus(), 0);
        }
        return result;
      },
      {
        onDone: () => {
          setSummary(words.added(typed));
          setName("");
          setPurpose("");
          box.current?.focus();
        },
      },
    );
  }

  return (
    <section aria-labelledby="new-department" className="mt-12">
      <h2 id="new-department" className={H2}>
        {words.heading}
      </h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-[1.55] text-muted">{words.intro}</p>
      <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <TextField
            ref={box}
            id={`${idBase}-name`}
            label={words.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            readOnly={action.pending}
            autoComplete="off"
            error={field === "name" ? action.error : null}
            width={WIDTH.name}
            frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
          />
          <TextField
            id={`${idBase}-purpose`}
            label={words.purpose}
            optional={ADMIN_COPY.common.optional}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            readOnly={action.pending}
            autoComplete="off"
            error={field === "description" ? action.error : null}
            width={WIDTH.wide}
            frameClassName="w-full sm:w-auto sm:min-w-[24rem]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? words.adding : words.button}
          </PrimaryButton>
        </div>
        <FormMessage error={field ? null : action.error} done={summary} />
      </form>
    </section>
  );
}
