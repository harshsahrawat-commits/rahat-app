"use client";

/**
 * Your staff, its own page under Staff (Harsh, 13 December 2026): everyone
 * who works at the school, each linking to their own page (#225). Adding a
 * person is AddPersonForm, on the Add person page. From the list, or from the person's page (which shows the
 * same row), the admin changes their name, kind, post title and dates, signs
 * them out of every device, and removes them.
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

import Link from "next/link";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import {
  removeStaffMember,
  signOutEverywhere,
  updateStaffMember,
} from "@/app/actions/setup-staff";
import { isBusKind } from "@/lib/school/bus-kinds";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import { leavingEnds, leavingGivesBack } from "@/lib/school/still-running";
import { NOTICE_WORDS, noticeDaysFor, noticeShortWords, previewKindNote, typedDayShortWords } from "@/lib/leaving/notice";
import { confirmLeavingNotice } from "@/app/actions/leaving-notice";
import type { SetupField } from "@/lib/school/setup-result";
import type { Terms } from "@/lib/terms";
import { ADMIN_COPY } from "../copy";
import { ConfirmRemove, PrimaryButton, TextButton } from "../ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import { staffCopy, type StaffCopy } from "./copy";
import LeavingPreview from "./LeavingPreview";
import type { KindOption } from "./options";
import { ConfirmDelete } from "@/components/app/ConfirmDelete";
import { focusAfterDelete } from "@/components/app/focus-after-delete";

export type StaffView = {
  id: string;
  name: string;
  /** Whether they have a Rahat sign-in, a driver's or marshal's to their own bus included; any other kind with no sign-in never does. */
  signIn: boolean;
  /** The address a driver or a marshal signs in to their own bus with; null for anyone who holds no such sign-in. */
  busEmail: string | null;
  kindId: string | null;
  kindName: string | null;
  designationId: string | null;
  designationName: string | null;
  joinedOn: string | null;
  leftOn: string | null;
  /** What they do today, in one line: "Teaches Mathematics to 4-A · Class teacher of 4-A". */
  does: string | null;
  /** Their open notice of leaving, waiting for the admin to confirm it (docs/leaving-plan.md, Part 1). */
  notice?: StaffNoticeView | null;
  /** No name is saved for them, so `name` is their email: Confirm opens the edit form rather than save the email as their name. */
  noName?: boolean;
};

/** A member of staff's open notice, as their row shows it. */
export type StaffNoticeView = { id: string; lastDay: string; note: string | null; givenOn: string };

/**
 * The school's notice period for staff and today in India, for the words
 * beside a last day that comes with less notice (lib/leaving/notice.ts).
 */
/** The school's staff notice days, a kind's own where it has one (audit F-153), and today. */
export type NoticeRule = { days: number; byKind?: Readonly<Record<string, number>>; today: string };

/** A kind as the add and edit forms offer it (kept in ./options, which the Add person page reads). */
export type { KindOption } from "./options";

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

/** Each part has a page of its own under Staff (Harsh, 13 December 2026), so its heading is the page's. */
const H1 = "font-heading font-semibold text-text text-[32px] leading-[1.15] tracking-tight focus:outline-none";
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
  noticeRule,
  said = null,
}: {
  school: string;
  terms: Terms;
  noticeRule: NoticeRule;
  /** What the list says on arrival: a removal from the person's own page whose sign-out failed (left.ts, #900). */
  said?: string | null;
  /** Everyone on the staff, by name. */
  staff: StaffView[];
  /** Every kind, defaults first. */
  kinds: KindOption[];
  /** Every designation, in the school's order. */
  designations: DesignationOption[];
}) {
  const copy = staffCopy(terms);
  const heading = useRef<HTMLHeadingElement>(null);
  const [announce, setAnnounce] = useState<string | null>(said);

  function left(message: string) {
    setAnnounce(message);
    focusAfterDelete(heading.current);
  }

  return (
    <section aria-labelledby="your-staff" className="min-w-0">
      <h1 id="your-staff" ref={heading} tabIndex={-1} className={H1}>
        {copy.list.heading}
      </h1>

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
                noticeRule={noticeRule}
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

// ─── one person ──────────────────────────────────────────────────────────────

export function StaffRow({
  school,
  person,
  copy,
  kinds,
  designations,
  onLeft,
  onSaid,
  linked = true,
  noticeRule,
}: {
  school: string;
  person: StaffView;
  copy: StaffCopy;
  kinds: KindOption[];
  designations: DesignationOption[];
  noticeRule: NoticeRule;
  /** In the list the name opens the person's page; on that page it does not. */
  linked?: boolean;
  /** The person has left the list: say so and move the focus. `note` is the removal's, when their sign-out failed (#900). */
  onLeft: (message: string, note?: string) => void;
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
  const confirm = useSetupAction();
  // The day Confirm fills into the edit form, for someone with no name saved.
  const [confirmDay, setConfirmDay] = useState<string | null>(null);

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
    // A last day still ahead is not a day they left (#1385); both are India dates, "YYYY-MM-DD".
    person.leftOn
      ? (person.leftOn >= noticeRule.today ? copy.list.lastDay : copy.list.left)(dayInWords(person.leftOn) ?? person.leftOn)
      : null,
  ].filter((p): p is string => Boolean(p));

  function closeEdit() {
    setEditing(false);
    setConfirmDay(null);
    setReturnFocus(true);
  }

  return (
    <div className="min-w-0">
      {/* On the person's own page their name is already the page's heading, so
          here it is for screen readers only (and still takes the focus). */}
      <h3
        ref={heading}
        tabIndex={-1}
        className={`${linked ? "" : "sr-only "}text-[18px] font-medium leading-[1.4] text-text focus:outline-none`}
      >
        {linked ? (
          <Link
            href={`/${school}/admin/staff/${person.id}`}
            className="underline underline-offset-4 decoration-muted/40 hover:decoration-text"
          >
            {person.name}
          </Link>
        ) : (
          person.name
        )}
      </h3>
      <p className="text-[15px] text-muted">
        <Parts parts={about} />
      </p>
      {person.does ? <p className="text-[15px] text-text">{person.does}</p> : null}
      {dates.length > 0 ? (
        <p className="text-[15px] text-muted">
          <Parts parts={dates} />
        </p>
      ) : null}

      {person.notice && !person.leftOn && !editing ? (
        <NoticeBanner
          person={person}
          notice={person.notice}
          noticeRule={noticeRule}
          pending={confirm.pending}
          error={confirm.error}
          onConfirm={() => {
            // With no name or no kind saved, the edit form opens with the day filled in, so the admin sees the box to fill before saving.
            if (person.noName || !person.kindId) {
              setConfirmDay(person.notice!.lastDay);
              setEditing(true);
              return;
            }
            confirm.run(
              () =>
                // Confirming is the admin's own Save of the last day, read again from the notice as it stands now: the database settles the notice with it.
                confirmLeavingNotice(school, person.id, person.notice!.id, {
                  name: person.name,
                  kindId: person.kindId ?? "",
                  designationId: person.designationId,
                  joinedOn: person.joinedOn,
                }),
              {
                onDone: (result) => {
                  const day = ("lastDay" in result && result.lastDay) || person.notice!.lastDay;
                  const saved = NOTICE_WORDS.confirmedSaved(person.name, dayWithWeekday(day) ?? day);
                  onSaid(result.backWords ? `${saved} ${result.backWords}` : saved);
                },
              },
            );
          }}
        />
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
            noticeRule={noticeRule}
            leftOnToSave={confirmDay}
            onDone={(saved, back) => {
              closeEdit();
              // What the save did to a driver's or marshal's sign-in, and what a later or cleared last day gave back (#921).
              onSaid(back ? `${copy.list.saved(saved)} ${back}` : copy.list.saved(saved));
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
          <ConfirmDelete
            verb="remove"
            label={copy.list.remove}
            ariaLabel={copy.list.removeAria(person.name)}
            what={copy.list.removeWhat(person.name)}
            note={copy.list.removeNote}
            pending={remove.pending}
            error={remove.error}
            onConfirm={() =>
              remove.run(() => removeStaffMember(school, person.id), {
                onDone: (r) => onLeft(r.note ? `${copy.list.removed(person.name)} ${r.note}` : copy.list.removed(person.name), r.note),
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
  noticeRule,
  leftOnToSave = null,
  onDone,
  onCancel,
}: {
  school: string;
  person: StaffView;
  copy: StaffCopy;
  kinds: KindOption[];
  designations: DesignationOption[];
  noticeRule: NoticeRule;
  /** A last day to start from in place of the saved one: their notice's, from Confirm. */
  leftOnToSave?: string | null;
  onDone: (savedName: string, backWords: string | null) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(person.name);
  const [kindId, setKindId] = useState(person.kindId ?? "");
  const [designationId, setDesignationId] = useState(person.designationId ?? "");
  const [joinedOn, setJoinedOn] = useState(person.joinedOn ?? "");
  const [leftOn, setLeftOn] = useState(leftOnToSave ?? person.leftOn ?? "");
  // The address as the box opened: sent only once the admin changes it, so an old one is never put back over the one
  // a driver or a marshal has meanwhile changed themselves.
  const [emailAtOpen] = useState(person.busEmail ?? "");
  const [email, setEmail] = useState(emailAtOpen);
  const [field, setField] = useState<StaffField | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const kindRef = useRef<HTMLSelectElement>(null);
  const designationRef = useRef<HTMLSelectElement>(null);
  const joinedRef = useRef<HTMLInputElement>(null);
  const leftRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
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
  // A driver's or a marshal's own sign-in is given and taken away here. Someone who signs in to the school's
  // pages has no such box: the save refuses them either kind, in words.
  const asksEmail = isBusKind(kinds.find((k) => k.id === kindId)?.builtInKey) && (person.busEmail !== null || !person.signIn);
  const refs: FieldRefs = {
    name: nameRef,
    email: emailRef,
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
          ...(asksEmail && email !== emailAtOpen ? { email } : {}),
        });
        if (!result.ok) {
          const at = staffField(result.field);
          setField(at);
          if (at) setTimeout(() => refs[at]?.current?.focus(), 0);
        }
        return result;
      },
      {
        onDone: (result) => {
          const signIn = result.signIn ? copy.list.busSignIn(result.signIn, result.emailed ?? false) : null;
          onDone(typed, [signIn, result.backWords].filter(Boolean).join(" ") || null);
        },
      },
    );
  }

  const errorFor = (at: StaffField) => (field === at ? action.error : null);
  // A last day typed now, counted from the notice they gave or, with none, from today (check 8, Mr Khan):
  // said beside the day, never a refusal (the owner's question 4).
  // Counted from the kind chosen in the form, which is the one the day will be saved with.
  const short = typedDayShortWords({ typed: leftOn, saved: person.leftOn, givenOn: person.notice?.givenOn ?? null, today: noticeRule.today, days: noticeDaysFor(noticeRule, kindId || null) });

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
        {asksEmail ? (
          <TextField
            ref={emailRef}
            id={`${idBase}-email`}
            type="email"
            inputMode="email"
            label={copy.fields.email}
            optional={copy.fields.optional}
            hint={person.busEmail === null ? copy.fields.busEmailHint : copy.fields.busEmailHeldHint}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            readOnly={action.pending}
            autoComplete="off"
            error={errorFor("email")}
            width={WIDTH.wide}
          />
        ) : null}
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
          after={
            [
              leavingEnds(person.leftOn, leftOn || null)
                ? `${dayWithWeekday(leftOn) ?? leftOn}. ${copy.fields.leftEnds}`
                : leavingGivesBack(person.leftOn, leftOn || null)
                  ? `${dayWithWeekday(leftOn) ?? copy.fields.noLastDay}. ${copy.fields.leftBack}`
                  : dayWithWeekday(leftOn),
              short ? `${short}.` : null,
            ]
              .filter(Boolean)
              .join(" ") || null
          }
          width={WIDTH.date}
          frameClassName="w-full sm:w-auto"
        />
      </div>
      {/* The list before Save: what the typed last day would leave, and where each goes (L7b). */}
      {/* The list reads the kind still saved; a kind changed in the same edit is said beside it (#1575 review). */}
      <LeavingPreview school={school} staffId={person.id} day={leftOn} savedDay={person.leftOn} kindNote={previewKindNote(noticeRule, person.kindId, kindId || null)} />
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

// ─── a notice waiting for the admin ──────────────────────────────────────────

/**
 * A member of staff's open notice on their row (docs/leaving-plan.md, Part
 * 1): the day they named, their note, and "Confirm", which saves that day as
 * their last day through the same Save as the edit form. To save another
 * day, the admin presses Edit; any last day saved settles the notice.
 */
function NoticeBanner({
  person,
  notice,
  noticeRule,
  pending,
  error,
  onConfirm,
}: {
  person: StaffView;
  notice: StaffNoticeView;
  noticeRule: NoticeRule;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
}) {
  const short = noticeShortWords({ lastDay: notice.lastDay, from: notice.givenOn, noticeDays: noticeDaysFor(noticeRule, person.kindId) });
  return (
    <div className="mt-3 flex max-w-[60rem] flex-col gap-2 rounded-md border border-edge bg-bg p-4">
      <p className="text-[16px] font-medium leading-[1.5] text-text">
        {NOTICE_WORDS.banner(person.name, dayWithWeekday(notice.lastDay) ?? notice.lastDay, dayInWords(notice.givenOn) ?? notice.givenOn)}
      </p>
      {short ? <p className="text-[15px] leading-[1.5] text-text">{short}.</p> : null}
      {notice.note ? <p className="text-[15px] leading-[1.5] text-muted">{NOTICE_WORDS.theirNote(notice.note)}</p> : null}
      <p className="text-[15px] leading-[1.5] text-muted">{NOTICE_WORDS.confirmHint}</p>
      <div>
        <PrimaryButton type="button" busy={pending} onClick={onConfirm}>
          {pending ? NOTICE_WORDS.confirming : NOTICE_WORDS.confirm}
        </PrimaryButton>
      </div>
      <FormMessage error={error} />
    </div>
  );
}
