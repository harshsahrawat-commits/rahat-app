"use client";

/**
 * The people chosen, on a school's case file (docs/adapting-plan.md, section
 * 5.1; the owner's decision 5): the people the owner and the school's heads
 * agreed Rahat may ask, each with their role and where Rahat may write to
 * them. A member of the Rahat team adds one, changes their details, records
 * that they said stop, and takes them off the list or puts them back. Nobody
 * is ever deleted: what a person already said stays in the case.
 */

import { useState } from "react";
import { markCasePerson, saveCasePerson } from "@/app/actions/case-file";
import CheckChip from "@/app/[school]/admin/ui/CheckChip";
import { ConfirmRemove, PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import Parts from "@/app/[school]/admin/ui/Parts";
import { PERSON_EMAIL_MAX, PERSON_NAME_MAX, PERSON_ROLE_MAX } from "@/lib/adapting/case-entry";
import { CASE_COPY, type PersonView } from "./case-view";
import { useCaseAction } from "./useCaseAction";

const words = CASE_COPY.people;

type Typed = { fullName: string; role: string; rolePlural: string; email: string; isHead: boolean };
const EMPTY: Typed = { fullName: "", role: "", rolePlural: "", email: "", isHead: false };

/** The fields of one person, for adding and for changing. */
function PersonForm({
  slug,
  idBase,
  person,
  onDone,
  onCancel,
}: {
  slug: string;
  idBase: string;
  /** The person being changed; none when adding. */
  person?: PersonView;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const start: Typed = person ? { fullName: person.name, role: person.role, rolePlural: person.rolePlural, email: person.email, isHead: person.isHead } : EMPTY;
  const [typed, setTyped] = useState<Typed>(start);
  const { pending, at, rest, done, run } = useCaseAction();
  const set = (change: Partial<Typed>) => setTyped((now) => ({ ...now, ...change }));

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        run(() => saveCasePerson(slug, person ? { ...typed, personId: person.id } : typed), {
          doneMessage: person ? undefined : words.added,
          onDone: () => {
            if (!person) setTyped(EMPTY);
            onDone?.();
          },
        });
      }}
      className="grid gap-x-6 gap-y-4 sm:grid-cols-2"
    >
      <TextField
        id={`${idBase}-name`}
        label={words.fields.name}
        value={typed.fullName}
        onChange={(e) => set({ fullName: e.target.value })}
        error={at("name")}
        maxLength={PERSON_NAME_MAX}
        readOnly={pending}
        autoComplete="off"
        width="w-full"
      />
      <TextField
        id={`${idBase}-email`}
        label={words.fields.email}
        optional={words.fields.optional}
        hint={words.fields.emailHint}
        type="email"
        inputMode="email"
        value={typed.email}
        onChange={(e) => set({ email: e.target.value })}
        error={at("email")}
        maxLength={PERSON_EMAIL_MAX}
        readOnly={pending}
        autoComplete="off"
        width="w-full"
      />
      <TextField
        id={`${idBase}-role`}
        label={words.fields.role}
        hint={words.fields.roleHint}
        value={typed.role}
        onChange={(e) => set({ role: e.target.value })}
        error={at("role")}
        maxLength={PERSON_ROLE_MAX}
        readOnly={pending}
        autoComplete="off"
        width="w-full"
      />
      <TextField
        id={`${idBase}-plural`}
        label={words.fields.plural}
        optional={words.fields.optional}
        hint={words.fields.pluralHint}
        value={typed.rolePlural}
        onChange={(e) => set({ rolePlural: e.target.value })}
        error={at("plural")}
        maxLength={PERSON_ROLE_MAX}
        readOnly={pending}
        autoComplete="off"
        width="w-full"
      />
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <CheckChip checked={typed.isHead} onChange={() => set({ isHead: !typed.isHead })} readOnly={pending}>
          {words.fields.head}
        </CheckChip>
        <PrimaryButton type="submit" busy={pending}>
          {person ? (pending ? words.saving : words.save) : pending ? words.adding : words.add}
        </PrimaryButton>
        {onCancel ? (
          <SecondaryButton type="button" busy={pending} onClick={onCancel}>
            {words.cancel}
          </SecondaryButton>
        ) : null}
        {done ? (
          <p role="status" className="text-[15px] text-muted">
            {done}
          </p>
        ) : null}
      </div>
      {rest ? (
        <p role="alert" className={`text-[15px] text-primary-hover sm:col-span-2 ${WIDTH.wide}`}>
          {rest}
        </p>
      ) : null}
    </form>
  );
}

/** One person on the list, with what a member may do about them. */
function PersonItem({ slug, person }: { slug: string; person: PersonView }) {
  const [editing, setEditing] = useState(false);
  // `any`: a button has no field to show a refusal beside, so whatever was refused is said here.
  const { pending, any: rest, run } = useCaseAction();
  const mark = (which: "stopped" | "removed", on: boolean) => run(() => markCasePerson(slug, { personId: person.id, mark: which, on }));

  if (editing) {
    return (
      <li className="border-b border-border py-5">
        <PersonForm slug={slug} idBase={`person-${person.id}`} person={person} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className="border-b border-border py-4">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[18px] leading-[1.45]">
        <span className="font-medium text-text">{person.name}</span>
        {person.isHead ? <span className="rounded-md border border-edge px-2 py-0.5 text-[15px] text-text">{words.head}</span> : null}
      </p>
      <p className="mt-1 text-[15px] leading-[1.5] text-muted [overflow-wrap:anywhere]">
        <Parts parts={[person.role, person.email || words.noEmail]} />
      </p>
      {person.stoppedWords ? <p className="mt-1 text-[15px] leading-[1.5] text-text">{person.stoppedWords}</p> : null}
      <div className="mt-1 flex flex-wrap items-start gap-x-5 gap-y-1">
        <TextButton type="button" aria-label={words.editAria(person.name)} onClick={() => setEditing(true)}>
          {words.edit}
        </TextButton>
        <TextButton
          type="button"
          busy={pending}
          aria-label={person.stopped ? words.unstopAria(person.name) : words.stopAria(person.name)}
          onClick={() => mark("stopped", !person.stopped)}
        >
          {person.stopped ? words.unstop : words.stop}
        </TextButton>
        {/* delete-confirm-allow: the person is kept on the page and put back with one press; it asks first. */}
        <ConfirmRemove
          label={words.remove}
          ariaLabel={words.removeAria(person.name)}
          question={words.removeQuestion(person.name)}
          confirmLabel={words.removeConfirm}
          pendingLabel={words.removing}
          cancelLabel={words.cancel}
          pending={pending}
          onConfirm={() => mark("removed", true)}
        />
      </div>
      {rest ? (
        <p role="alert" className="mt-1 text-[15px] text-primary-hover">
          {rest}
        </p>
      ) : null}
    </li>
  );
}

/** Someone taken off the list: kept, and put back with one press. */
function RemovedPerson({ slug, person }: { slug: string; person: PersonView }) {
  // `any`: putting back someone whose email address another person on the list now has is refused about that address.
  const { pending, any: rest, run } = useCaseAction();
  return (
    <li className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-1 text-[15px] leading-[1.5] text-muted">
      <span>
        <Parts parts={[person.name, person.role]} />
      </span>
      <TextButton
        type="button"
        busy={pending}
        aria-label={words.putBackAria(person.name)}
        onClick={() => run(() => markCasePerson(slug, { personId: person.id, mark: "removed", on: false }))}
      >
        {words.putBack}
      </TextButton>
      {rest ? (
        <span role="alert" className="text-primary-hover">
          {rest}
        </span>
      ) : null}
    </li>
  );
}

export default function PeopleChosen({ slug, chosen, removed }: { slug: string; chosen: PersonView[]; removed: PersonView[] }) {
  return (
    <>
      {chosen.length === 0 ? (
        <p className="mt-6 text-[18px] leading-[1.55] text-text">{words.empty}</p>
      ) : (
        <ul aria-label={words.tableLabel} className="mt-4 border-t border-border">
          {chosen.map((p) => (
            <PersonItem key={p.id} slug={slug} person={p} />
          ))}
        </ul>
      )}

      <h3 className="mt-8 text-[18px] font-semibold text-text">{words.addTitle}</h3>
      <div className="mt-4">
        <PersonForm slug={slug} idBase="person-new" />
      </div>

      {removed.length > 0 ? (
        <>
          <h3 className="mt-10 text-[15px] font-medium text-muted">{words.removedTitle}</h3>
          <ul className="mt-1">
            {removed.map((p) => (
              <RemovedPerson key={p.id} slug={slug} person={p} />
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
