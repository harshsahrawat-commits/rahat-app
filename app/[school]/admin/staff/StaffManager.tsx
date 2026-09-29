"use client";

/**
 * The left-hand side of the Staff page: everyone who works at the school.
 * The admin adds a person with a kind of account (Rahat readies their sign-in
 * and emails them, unless the kind has no sign-in), changes their name, kind,
 * designation and dates, signs them out of every device, and removes them.
 * Every change goes through app/actions/setup-staff.ts, which the database
 * checks again: the last admin, a retired kind, a kind with no sign-in given
 * to someone who has one.
 *
 * Keyboard and screen readers (see ui/buttons.tsx): opening an edit form
 * focuses its first field, and saving or cancelling returns to Edit. Adding
 * empties the form and keeps the focus in it. A person who leaves the list
 * sends the focus to the list's heading; signing someone out keeps their row
 * and moves the focus to their name. Each of these is also said in the list's
 * status line.
 */

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import {
  addStaffMember,
  removeStaffMember,
  signOutEverywhere,
  updateStaffMember,
} from "@/app/actions/setup-staff";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { ConfirmRemove, PrimaryButton, TextButton } from "../ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { staffCopy, type StaffCopy } from "./copy";

export type StaffView = {
  id: string;
  name: string;
  /** Whether they have a Rahat sign-in; a kind with no sign-in never does. */
  signIn: boolean;
  kindId: string | null;
  kindName: string | null;
  designationId: string | null;
  designationName: string | null;
  joinedOn: string | null;
  leftOn: string | null;
};

/** A kind as the add and edit forms offer it. */
export type KindOption = {
  id: string;
  name: string;
  /** Rahat's key for one of its defaults ("teacher"); null for the school's own. */
  builtInKey: string | null;
  noSignIn: boolean;
  /** A retired kind is offered only as the kind a person already has. */
  active: boolean;
};

export type DesignationOption = { id: string; name: string; archived: boolean };

type StaffField = Extract<SetupField, "name" | "email" | "kind" | "designation" | "joinedOn" | "leftOn">;
const STAFF_FIELDS: readonly SetupField[] = ["name", "email", "kind", "designation", "joinedOn", "leftOn"];
type FieldRefs = Partial<Record<StaffField, RefObject<HTMLInputElement | HTMLSelectElement | null>>>;

function staffField(field: SetupField | undefined): StaffField | null {
  return field && STAFF_FIELDS.includes(field) ? (field as StaffField) : null;
}

/** The name as the action stores it, for the confirmation sentence. */
function typedName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

const H2 = "font-heading font-semibold text-text text-[22px] sm:text-[24px] leading-[1.2] tracking-tight focus:outline-none";
const COMMON = ADMIN_COPY.common;

/** "TGT · Teacher · Sign-in ready": a dot for the eye, a comma for a screen reader. */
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

export default function StaffManager({
  school,
  terms,
  staff,
  kinds,
  designations,
}: {
  school: string;
  terms: Terms;
  /** Everyone on the staff, by name. */
  staff: StaffView[];
  /** Every kind, defaults first. */
  kinds: KindOption[];
  /** Every designation, in the school's order. */
  designations: DesignationOption[];
}) {
  const copy = staffCopy(terms);
  const heading = useRef<HTMLHeadingElement>(null);
  const [announce, setAnnounce] = useState<string | null>(null);

  function left(message: string) {
    setAnnounce(message);
    heading.current?.focus();
  }

  return (
    <section aria-labelledby="your-staff" className="min-w-0">
      <h2 id="your-staff" ref={heading} tabIndex={-1} className={H2}>
        {copy.list.heading}
      </h2>

      <AddStaffForm
        school={school}
        copy={copy}
        kinds={kinds}
        designations={designations}
        onAdded={() => setAnnounce(null)}
      />

      <div className="mt-6">
        <FormMessage done={announce} />
      </div>
      {staff.length === 0 ? (
        <p className="mt-2 text-[15px] leading-[1.55] text-muted">{copy.list.empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-surface">
          {staff.map((person) => (
            <li key={person.id} className="px-4 py-3 sm:px-5">
              <StaffRow
                school={school}
                person={person}
                copy={copy}
                kinds={kinds}
                designations={designations}
                onLeft={left}
                onSaid={setAnnounce}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ─── adding a person ─────────────────────────────────────────────────────────

function AddStaffForm({
  school,
  copy,
  kinds,
  designations,
  onAdded,
}: {
  school: string;
  copy: StaffCopy;
  kinds: KindOption[];
  designations: DesignationOption[];
  onAdded: () => void;
}) {
  const offered = kinds.filter((k) => k.active);
  // Most staff are teachers, so the Teacher kind is chosen to begin with. A
  // school that has retired it starts from its first kind that is not Admin.
  const firstKind =
    offered.find((k) => k.builtInKey === "teacher") ?? offered.find((k) => k.builtInKey !== "admin") ?? offered[0];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [kindId, setKindId] = useState(firstKind?.id ?? "");
  const [designationId, setDesignationId] = useState("");
  const [joinedOn, setJoinedOn] = useState("");
  const [field, setField] = useState<StaffField | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const kindRef = useRef<HTMLSelectElement>(null);
  const designationRef = useRef<HTMLSelectElement>(null);
  const joinedRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  const kind = offered.find((k) => k.id === kindId) ?? null;
  // A kind with no sign-in needs no email: the field goes, so it cannot be
  // filled by habit and refused.
  const needsEmail = !kind?.noSignIn;
  const refs: FieldRefs = { name: nameRef, email: emailRef, kind: kindRef, designation: designationRef, joinedOn: joinedRef };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = typedName(name);
    setField(null);
    setSummary(null);
    action.run(
      async () => {
        const result = await addStaffMember(school, {
          name,
          email: needsEmail ? email : "",
          kindId,
          designationId: designationId || null,
          joinedOn: joinedOn || null,
        });
        if (!result.ok) {
          const at = staffField(result.field);
          setField(at);
          if (at) setTimeout(() => refs[at]?.current?.focus(), 0);
          return result;
        }
        setSummary(copy.list.added(typed, result.signIn, result.emailed));
        return result;
      },
      {
        onDone: () => {
          setName("");
          setEmail("");
          setDesignationId("");
          setJoinedOn("");
          onAdded();
          nameRef.current?.focus();
        },
      },
    );
  }

  const errorFor = (at: StaffField) => (field === at ? action.error : null);

  return (
    <form noValidate onSubmit={submit} className="mt-5 flex flex-col gap-4">
      <h3 className="text-[16px] font-medium leading-[1.4] text-text">{copy.list.add}</h3>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <TextField
          ref={nameRef}
          id={`${idBase}-name`}
          label={copy.fields.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("name")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        />
        <SelectField
          ref={kindRef}
          id={`${idBase}-kind`}
          label={copy.fields.kind}
          hint={copy.fields.kindHint}
          value={kindId}
          onChange={(e) => {
            if (!action.pending) setKindId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={errorFor("kind")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        >
          {offered.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </SelectField>
      </div>
      {needsEmail ? (
        <TextField
          ref={emailRef}
          id={`${idBase}-email`}
          type="email"
          inputMode="email"
          label={copy.fields.email}
          hint={copy.fields.emailHint}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("email")}
          width={WIDTH.wide}
        />
      ) : null}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <SelectField
          ref={designationRef}
          id={`${idBase}-designation`}
          label={copy.fields.designation}
          hint={copy.fields.designationHint}
          value={designationId}
          onChange={(e) => {
            if (!action.pending) setDesignationId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={errorFor("designation")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        >
          <option value="">{copy.fields.noDesignation}</option>
          {designations
            .filter((d) => !d.archived)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
        </SelectField>
        <TextField
          ref={joinedRef}
          id={`${idBase}-joined`}
          type="date"
          label={copy.fields.joinedOn}
          optional={copy.fields.optional}
          value={joinedOn}
          onChange={(e) => setJoinedOn(e.target.value)}
          readOnly={action.pending}
          error={errorFor("joinedOn")}
          after={dayWithWeekday(joinedOn)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? copy.list.adding : copy.list.add}
        </PrimaryButton>
      </div>
      <FormMessage error={field ? null : action.error} done={summary} />
    </form>
  );
}

// ─── one person ──────────────────────────────────────────────────────────────

function StaffRow({
  school,
  person,
  copy,
  kinds,
  designations,
  onLeft,
  onSaid,
}: {
  school: string;
  person: StaffView;
  copy: StaffCopy;
  kinds: KindOption[];
  designations: DesignationOption[];
  /** The person has left the list: say so and move the focus. */
  onLeft: (message: string) => void;
  /** Something changed and the row stays: say so in the list's status line. */
  onSaid: (message: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState(false);
  const [returnFocus, setReturnFocus] = useState(false);
  // Signing out keeps the row, so the two-step is remounted to close it.
  const [signOutKey, setSignOutKey] = useState(0);
  const remove = useSetupAction();
  const signOut = useSetupAction();

  useEffect(() => {
    if (!editing && returnFocus) {
      editButton.current?.focus();
      setReturnFocus(false);
    }
  }, [editing, returnFocus]);

  const about = [
    person.designationName,
    person.kindName,
    person.signIn ? copy.list.signInReady : copy.list.noSignIn,
  ].filter((p): p is string => Boolean(p));
  const dates = [
    person.joinedOn ? copy.list.joined(dayInWords(person.joinedOn) ?? person.joinedOn) : null,
    person.leftOn ? copy.list.left(dayInWords(person.leftOn) ?? person.leftOn) : null,
  ].filter((p): p is string => Boolean(p));

  function closeEdit() {
    setEditing(false);
    setReturnFocus(true);
  }

  return (
    <div className="min-w-0">
      <h3 ref={heading} tabIndex={-1} className="text-[16px] font-medium leading-[1.4] text-text focus:outline-none">
        {person.name}
      </h3>
      <p className="text-[14px] text-muted">
        <Parts parts={about} />
      </p>
      {dates.length > 0 ? (
        <p className="text-[14px] text-muted">
          <Parts parts={dates} />
        </p>
      ) : null}

      {editing ? (
        <div className="mt-3">
          <h4 className="sr-only">{copy.list.editHeading(person.name)}</h4>
          <StaffEditForm
            school={school}
            person={person}
            copy={copy}
            kinds={kinds}
            designations={designations}
            onDone={(saved) => {
              closeEdit();
              onSaid(copy.list.saved(saved));
            }}
            onCancel={closeEdit}
          />
        </div>
      ) : (
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
          <TextButton
            ref={editButton}
            type="button"
            aria-label={copy.list.editAria(person.name)}
            onClick={() => setEditing(true)}
          >
            {copy.list.edit}
          </TextButton>
          {person.signIn ? (
            <ConfirmRemove
              key={signOutKey}
              label={copy.list.signOut}
              ariaLabel={copy.list.signOutAria(person.name)}
              question={copy.list.signOutQuestion(person.name)}
              confirmLabel={copy.list.signOutConfirm}
              pendingLabel={copy.list.signingOut}
              cancelLabel={copy.list.cancel}
              pending={signOut.pending}
              error={signOut.error}
              onConfirm={() =>
                signOut.run(() => signOutEverywhere(school, person.id), {
                  onDone: (result) => {
                    setSignOutKey((k) => k + 1);
                    onSaid(copy.list.signedOut(person.name, result.sessions));
                    heading.current?.focus();
                  },
                })
              }
            />
          ) : null}
          <ConfirmRemove
            label={copy.list.remove}
            ariaLabel={copy.list.removeAria(person.name)}
            question={copy.list.removeQuestion(person.name)}
            confirmLabel={copy.list.removeConfirm}
            pendingLabel={copy.list.removing}
            cancelLabel={copy.list.cancel}
            pending={remove.pending}
            error={remove.error}
            onConfirm={() =>
              remove.run(() => removeStaffMember(school, person.id), {
                onDone: () => onLeft(copy.list.removed(person.name)),
              })
            }
          />
        </div>
      )}
    </div>
  );
}

function StaffEditForm({
  school,
  person,
  copy,
  kinds,
  designations,
  onDone,
  onCancel,
}: {
  school: string;
  person: StaffView;
  copy: StaffCopy;
  kinds: KindOption[];
  designations: DesignationOption[];
  onDone: (savedName: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(person.name);
  const [kindId, setKindId] = useState(person.kindId ?? "");
  const [designationId, setDesignationId] = useState(person.designationId ?? "");
  const [joinedOn, setJoinedOn] = useState(person.joinedOn ?? "");
  const [leftOn, setLeftOn] = useState(person.leftOn ?? "");
  const [field, setField] = useState<StaffField | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const kindRef = useRef<HTMLSelectElement>(null);
  const designationRef = useRef<HTMLSelectElement>(null);
  const joinedRef = useRef<HTMLInputElement>(null);
  const leftRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const idBase = useId();

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  // The kinds on offer, plus the person's own if it has been retired: keeping
  // a retired kind is allowed, choosing it afresh is not. Likewise a
  // designation no longer used.
  const offeredKinds = kinds.filter((k) => k.active || k.id === person.kindId);
  const offeredDesignations = designations.filter((d) => !d.archived || d.id === person.designationId);
  const refs: FieldRefs = {
    name: nameRef,
    kind: kindRef,
    designation: designationRef,
    joinedOn: joinedRef,
    leftOn: leftRef,
  };

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    const typed = typedName(name);
    setField(null);
    action.run(
      async () => {
        const result = await updateStaffMember(school, person.id, {
          name,
          kindId,
          designationId: designationId || null,
          joinedOn: joinedOn || null,
          leftOn: leftOn || null,
        });
        if (!result.ok) {
          const at = staffField(result.field);
          setField(at);
          if (at) setTimeout(() => refs[at]?.current?.focus(), 0);
        }
        return result;
      },
      { onDone: () => onDone(typed) },
    );
  }

  const errorFor = (at: StaffField) => (field === at ? action.error : null);

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <TextField
          ref={nameRef}
          id={`${idBase}-name`}
          label={copy.fields.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={action.pending}
          autoComplete="off"
          error={errorFor("name")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        />
        <SelectField
          ref={kindRef}
          id={`${idBase}-kind`}
          label={copy.fields.kind}
          value={kindId}
          onChange={(e) => {
            if (!action.pending) setKindId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={errorFor("kind")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        >
          {offeredKinds.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-4">
        <SelectField
          ref={designationRef}
          id={`${idBase}-designation`}
          label={copy.fields.designation}
          value={designationId}
          onChange={(e) => {
            if (!action.pending) setDesignationId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={errorFor("designation")}
          width={WIDTH.name}
          frameClassName="w-full sm:w-auto sm:min-w-[16rem]"
        >
          <option value="">{copy.fields.noDesignation}</option>
          {offeredDesignations.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </SelectField>
        <TextField
          ref={joinedRef}
          id={`${idBase}-joined`}
          type="date"
          label={copy.fields.joinedOn}
          optional={copy.fields.optional}
          value={joinedOn}
          onChange={(e) => setJoinedOn(e.target.value)}
          readOnly={action.pending}
          error={errorFor("joinedOn")}
          after={dayWithWeekday(joinedOn)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
        <TextField
          ref={leftRef}
          id={`${idBase}-left`}
          type="date"
          label={copy.fields.leftOn}
          optional={copy.fields.optional}
          value={leftOn}
          min={joinedOn || undefined}
          onChange={(e) => setLeftOn(e.target.value)}
          readOnly={action.pending}
          error={errorFor("leftOn")}
          after={dayWithWeekday(leftOn)}
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={action.pending}>
          {action.pending ? copy.list.saving : copy.list.save}
        </PrimaryButton>
        <TextButton type="button" onClick={onCancel}>
          {COMMON.cancel}
        </TextButton>
      </div>
      <FormMessage error={field ? null : action.error} />
    </form>
  );
}
