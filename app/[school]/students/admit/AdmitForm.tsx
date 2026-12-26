"use client";

/**
 * The office's "Admit a child" form (docs/admissions.md, step 1): the child,
 * the admission (number, Class, Section, roll number, date) and the family.
 *
 * Rahat suggests the next admission number in the school's sequence, the
 * Section with the most free seats ("8-B · 32 of 35") and the next roll
 * number in it; the office can change any of them, or leave the child "not
 * placed in a Section yet". A full Section is said plainly and can still be
 * chosen: capacity is advisory.
 *
 * Saving asks admitChild, which first looks for the child among the school's
 * children: a child with the same name and date of birth is shown here, and
 * the office confirms this one is different before it is admitted. Then for
 * the family among the school's parents (step 9b): a parent with the same
 * email or mobile as one the school already has is shown under their name,
 * with "Existing record" ticked, as accepting does.
 *
 * "Rahat sign-in" picks whose email gets the parent's sign-in (the main
 * contact's by default, or no sign-in for now). On success the child's record
 * opens by a full page load (a router.push could stall, #252), saying what
 * happened to the sign-in (?signIn=).
 *
 * Keyboard and screen readers (see ../../admin/ui/fields.tsx): a refused
 * field is marked and receives the focus; the outcome is also said in the
 * status line.
 */

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { acceptCopy } from "@/app/[school]/admissions/[applicationId]/accept/copy";
import { admitChild, type AdmitField, type AdmitInput, type SameChild } from "@/app/actions/admit";
import { CATEGORIES, CATEGORY_WORDS, GENDERS, GENDER_WORDS } from "@/lib/admissions/gender-category";
import type { KnownParent } from "@/lib/admissions/known-parents";
import { signInArrival } from "@/lib/admissions/parent-sign-in-arrival";
import type { AdmitContext, AdmitSection } from "@/lib/admissions/read";
import { isFull, suggestSection } from "@/lib/admissions/sections";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { Terms } from "@/lib/terms";
import { PrimaryButton, SecondaryButton } from "../../admin/ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextField, WIDTH } from "../../admin/ui/fields";
import { admitCopy, type Relation } from "./copy";

const RELATIONS: readonly Relation[] = ["father", "mother", "guardian"];
const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const PANEL = "rounded-md border border-border bg-surface p-5 sm:p-6 flex flex-col gap-5 min-w-0";

type Person = { name: string; phone: string; email: string };
const EMPTY: Person = { name: "", phone: "", email: "" };

export default function AdmitForm({
  school,
  terms,
  context,
  today,
}: {
  school: string;
  terms: Terms;
  context: AdmitContext;
  today: string;
}) {
  const copy = admitCopy(terms);
  // The words accepting uses for a parent the school already has, so both pages say it alike.
  const knownWords = acceptCopy(terms).family;
  const [pending, startTransition] = useTransition();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState("");
  const [category, setCategory] = useState("");
  const [admissionNo, setAdmissionNo] = useState(context.suggestedAdmissionNo ?? "");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [rollNo, setRollNo] = useState("");
  const [rollTouched, setRollTouched] = useState(false);
  const [admittedOn, setAdmittedOn] = useState(today);
  const [people, setPeople] = useState<Record<Relation, Person>>({ father: EMPTY, mother: EMPTY, guardian: EMPTY });
  const [main, setMain] = useState<Relation | "">("");
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<AdmitField | null>(null);
  const [sameChildren, setSameChildren] = useState<SameChild[] | null>(null);
  const [signInChoice, setSignInChoice] = useState<Relation | "">("");
  const [signInTouched, setSignInTouched] = useState(false);
  const [known, setKnown] = useState<KnownParent[]>([]);
  const [linked, setLinked] = useState<Record<string, boolean>>({});
  const refs = useRef<Partial<Record<AdmitField, HTMLInputElement | HTMLSelectElement | null>>>({});
  const bind = (f: AdmitField) => (el: HTMLInputElement | HTMLSelectElement | null) => {
    refs.current[f] = el;
  };

  // The chosen Class's Sections, by session (this session first).
  const groups = useMemo(
    () =>
      context.sessions
        .map((session) => ({
          session,
          sections: context.sections.filter((s) => s.classLevelId === classId && s.sessionId === session.id),
        }))
        .filter((g) => g.sections.length > 0),
    [context, classId],
  );
  const suggestedFor = (id: string) => {
    const first = context.sessions
      .map((session) => context.sections.filter((s) => s.classLevelId === id && s.sessionId === session.id))
      .find((list) => list.length > 0);
    return first ? suggestSection(first) : null;
  };
  const suggested = classId ? suggestedFor(classId) : null;
  const section: AdmitSection | null = context.sections.find((s) => s.id === sectionId) ?? null;

  function chooseClass(id: string) {
    setClassId(id);
    const next = id ? suggestedFor(id) : null;
    setSectionId(next ?? "");
    if (!rollTouched) setRollNo(context.sections.find((s) => s.id === next)?.nextRoll ?? "");
  }

  function chooseSection(id: string) {
    setSectionId(id);
    if (!rollTouched) setRollNo(context.sections.find((s) => s.id === id)?.nextRoll ?? "");
  }

  function setPerson(relation: Relation, patch: Partial<Person>) {
    setPeople((all) => ({ ...all, [relation]: { ...all[relation], ...patch } }));
    // A main contact whose name is cleared is no longer one.
    if (patch.name !== undefined && !patch.name.trim() && main === relation) setMain("");
  }

  function submit(differentFrom: string[]) {
    const links = known
      .filter((k) => linked[k.guardianId] && people[k.personId as Relation]?.name.trim())
      .map((k) => ({ relation: k.personId as Relation, guardianId: k.guardianId }));
    const input: AdmitInput = {
      firstName,
      lastName,
      dateOfBirth,
      gender,
      category,
      admissionNo,
      classLevelId: classId,
      sectionId: sectionId || null,
      rollNo: sectionId ? rollNo : "",
      admittedOn,
      family: RELATIONS.map((relation) => ({ relation, ...people[relation] })),
      mainContact: main || null,
      differentFrom,
      signIn: signIn || null,
      links,
      knownSeen: known.map((k) => k.guardianId),
    };
    startTransition(async () => {
      setError(null);
      setField(null);
      const result = await admitChild(school, input);
      if (result.ok) {
        // A full page load, not router.push: in Next.js 15.5 a move made right
        // after a save can stall on the old page (#252), and this happens once
        // per child.
        // What admitting did to the sign-in and the Class teacher's email rides in the address.
        const told = new URLSearchParams();
        if (result.signIn) told.set("signIn", signInArrival(result.signIn));
        if (result.teacher) told.set("teacher", result.teacher);
        window.location.assign(`/${school}/students/${result.id}${told.size > 0 ? `?${told}` : ""}`);
        return;
      }
      if (result.sameChildren) {
        setSameChildren(result.sameChildren);
        return;
      }
      if (result.knownParents) {
        // A parent shown for the first time starts ticked: use the record the school has.
        setLinked((all) => ({
          ...Object.fromEntries(result.knownParents!.map((k) => [k.guardianId, all[k.guardianId] ?? true])),
        }));
        setKnown(result.knownParents);
        setSameChildren(null);
        setError(result.error);
        setField(null);
        return;
      }
      setSameChildren(null);
      setError(result.error);
      setField(result.field ?? null);
      if (result.field) refs.current[result.field]?.focus();
    });
  }

  const errorFor = (f: AdmitField) => (field === f ? error : null);
  const named = RELATIONS.filter((r) => people[r].name.trim());
  // Whose email gets the sign-in: the office's choice, or the main contact's,
  // or the first parent's with an email; never someone without one.
  const withEmail = named.filter((r) => people[r].email.trim());
  const signIn: Relation | "" = signInTouched
    ? withEmail.includes(signInChoice as Relation)
      ? signInChoice
      : ""
    : main && withEmail.includes(main)
      ? main
      : (withEmail[0] ?? "");
  const knownFor = (r: Relation) => known.find((k) => k.personId === r) ?? null;
  const signInKnown = signIn ? knownFor(signIn) : null;
  const ids = (suffix: string) => `admit-${suffix}`;

  return (
    <form
      noValidate
      className="mt-8 flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) submit([]);
      }}
    >
      <div className="grid gap-6 xl:grid-cols-2">
        <fieldset className={PANEL}>
          <legend className="sr-only">{copy.child.heading}</legend>
          <h2 className={H2}>{copy.child.heading}</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              id={ids("first-name")}
              ref={bind("firstName")}
              label={copy.child.firstName}
              hint={copy.child.firstNameHint}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              error={errorFor("firstName")}
              autoComplete="off"
              readOnly={pending}
              width="w-full"
            />
            <TextField
              id={ids("last-name")}
              label={copy.child.lastName}
              hint={copy.child.lastNameHint}
              optional={copy.optional}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              autoComplete="off"
              readOnly={pending}
              width="w-full"
            />
          </div>
          <TextField
            id={ids("dob")}
            ref={bind("dateOfBirth")}
            type="date"
            label={copy.child.dateOfBirth}
            value={dateOfBirth}
            max={today}
            onChange={(e) => setDateOfBirth(e.target.value)}
            error={errorFor("dateOfBirth")}
            after={dateOfBirth ? dayInWords(dateOfBirth) : null}
            readOnly={pending}
            width={WIDTH.date}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField id={ids("gender")} label={copy.details.gender} hint={copy.details.hint} value={gender} onChange={(e) => setGender(e.target.value)} disabled={pending} width="w-full">
              <option value="">{copy.details.later}</option>
              {GENDERS.map((g) => (
                <option key={g} value={g}>
                  {GENDER_WORDS[g]}
                </option>
              ))}
            </SelectField>
            <SelectField id={ids("category")} label={copy.details.category} hint={copy.details.hint} value={category} onChange={(e) => setCategory(e.target.value)} disabled={pending} width="w-full">
              <option value="">{copy.details.later}</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_WORDS[c]}
                </option>
              ))}
            </SelectField>
          </div>
        </fieldset>

        <fieldset className={PANEL}>
          <legend className="sr-only">{copy.admission.heading}</legend>
          <h2 className={H2}>{copy.admission.heading}</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              id={ids("number")}
              ref={bind("admissionNo")}
              label={copy.admission.number}
              hint={copy.admission.numberHint(context.suggestedAdmissionNo)}
              value={admissionNo}
              onChange={(e) => setAdmissionNo(e.target.value)}
              error={errorFor("admissionNo")}
              autoComplete="off"
              readOnly={pending}
              width="w-full"
            />
            <TextField
              id={ids("date")}
              ref={bind("admittedOn")}
              type="date"
              label={copy.admission.admittedOn}
              hint={copy.admission.admittedOnHint}
              value={admittedOn}
              onChange={(e) => setAdmittedOn(e.target.value)}
              error={errorFor("admittedOn")}
              after={admittedOn ? dayWithWeekday(admittedOn) : null}
              readOnly={pending}
              width={WIDTH.date}
            />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField
              id={ids("class")}
              ref={bind("classLevel")}
              label={copy.admission.classLevel}
              value={classId}
              onChange={(e) => chooseClass(e.target.value)}
              error={errorFor("classLevel")}
              width="w-full"
            >
              <option value="">{copy.admission.chooseClass}</option>
              {context.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            {classId ? (
              groups.length > 0 ? (
                <SelectField
                  id={ids("section")}
                  ref={bind("section")}
                  label={copy.admission.section}
                  hint={copy.admission.sectionHint}
                  value={sectionId}
                  onChange={(e) => chooseSection(e.target.value)}
                  error={errorFor("section")}
                  width="w-full"
                >
                  {groups.map((g) => (
                    <optgroup key={g.session.id} label={copy.admission.sessionGroup(g.session.name, g.session.current)}>
                      {g.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {`${s.label} · ${copy.admission.seats(s.children, s.capacity)}${s.id === suggested ? " (suggested)" : ""}`}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value="">{copy.admission.notPlaced}</option>
                </SelectField>
              ) : (
                <p className="self-end text-[15px] leading-[1.5] text-muted">{copy.admission.noSections}</p>
              )
            ) : null}
          </div>
          {section && isFull(section) && section.capacity !== null ? (
            <p role="status" className="rounded-md border border-border bg-bg px-4 py-3 text-[15px] leading-[1.5] text-text">
              {copy.admission.full(section.label, section.children, section.capacity)}
            </p>
          ) : null}
          {sectionId ? (
            <TextField
              id={ids("roll")}
              ref={bind("rollNo")}
              label={copy.admission.rollNo}
              hint={copy.admission.rollNoHint}
              optional={copy.optional}
              value={rollNo}
              onChange={(e) => {
                setRollNo(e.target.value);
                setRollTouched(true);
              }}
              error={errorFor("rollNo")}
              inputMode="numeric"
              autoComplete="off"
              readOnly={pending}
              width={WIDTH.short}
            />
          ) : null}
        </fieldset>
      </div>

      <fieldset className={PANEL}>
        <legend className="sr-only">{copy.family.heading}</legend>
        <div className="flex flex-col gap-1">
          <h2 className={H2}>{copy.family.heading}</h2>
          <p className="text-[15px] leading-[1.5] text-muted max-w-[70ch]">{copy.family.intro}</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          {RELATIONS.map((relation) => {
            const who = copy.family.people[relation];
            return (
              <div key={relation} className="flex min-w-0 flex-col gap-4">
                <h3 className="font-heading font-semibold text-[22px] leading-[1.3] text-text">{who}</h3>
                <TextField
                  id={ids(`${relation}-name`)}
                  ref={bind(`${relation}Name`)}
                  label={copy.family.name(who)}
                  optional={copy.optional}
                  value={people[relation].name}
                  onChange={(e) => setPerson(relation, { name: e.target.value })}
                  error={errorFor(`${relation}Name`)}
                  autoComplete="off"
                  readOnly={pending}
                  width="w-full"
                />
                <TextField
                  id={ids(`${relation}-phone`)}
                  ref={bind(`${relation}Phone`)}
                  type="tel"
                  label={copy.family.phone(who)}
                  hint={copy.family.phoneHint}
                  optional={copy.optional}
                  value={people[relation].phone}
                  onChange={(e) => setPerson(relation, { phone: e.target.value })}
                  error={errorFor(`${relation}Phone`)}
                  inputMode="tel"
                  autoComplete="off"
                  readOnly={pending}
                  width="w-full"
                />
                <TextField
                  id={ids(`${relation}-email`)}
                  ref={bind(`${relation}Email`)}
                  type="email"
                  label={copy.family.email(who)}
                  optional={copy.optional}
                  value={people[relation].email}
                  onChange={(e) => setPerson(relation, { email: e.target.value })}
                  error={errorFor(`${relation}Email`)}
                  autoComplete="off"
                  readOnly={pending}
                  width="w-full"
                />
                {(() => {
                  const match = knownFor(relation);
                  if (!match || !people[relation].name.trim()) return null;
                  return (
                    <div className="flex flex-col gap-2 rounded-md border border-primary/60 bg-bg p-3 text-[15px] leading-[1.5] text-text">
                      <p>{knownWords.known(match.name, match.by)}</p>
                      {match.children.length > 0 ? (
                        <ul className="text-muted">
                          {match.children.map((c) => (
                            <li key={`${c.name}-${c.place ?? ""}`}>{knownWords.parentOf(c.relation, c.name, c.place)}</li>
                          ))}
                        </ul>
                      ) : null}
                      <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1.5 text-[15px] leading-[1.45] text-text">
                        <input
                          type="checkbox"
                          checked={Boolean(linked[match.guardianId])}
                          onChange={(e) => {
                            if (!pending) setLinked((all) => ({ ...all, [match.guardianId]: e.target.checked }));
                          }}
                          aria-readonly={pending || undefined}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                        />
                        <span className="min-w-0">{knownWords.link}</span>
                      </label>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
        {named.length > 0 ? (
          <ChoiceGroup
            name={ids("main")}
            legend={copy.family.main}
            hint={copy.family.mainHint}
            options={[
              ...named.map((r) => ({ value: r, label: `${copy.family.people[r]}: ${people[r].name.trim()}` })),
              { value: "", label: copy.family.noMain },
            ]}
            value={main}
            onChange={(v) => setMain(v as Relation | "")}
            readOnly={pending}
          />
        ) : null}
        {field === "mainContact" && error ? <p className="text-[15px] text-primary-hover">{error}</p> : null}
        {named.length > 0 ? (
          withEmail.length > 0 ? (
            <ChoiceGroup
              name={ids("sign-in")}
              legend={copy.family.signIn}
              hint={copy.family.signInHint}
              options={[
                ...withEmail.map((r) => ({ value: r, label: `${copy.family.people[r]}: ${people[r].email.trim()}` })),
                { value: "", label: copy.family.noSignIn },
              ]}
              value={signIn}
              onChange={(v) => {
                setSignInChoice(v as Relation | "");
                setSignInTouched(true);
              }}
              readOnly={pending}
            />
          ) : (
            <p className="text-[15px] leading-[1.5] text-muted">{copy.family.signInNeedsEmail}</p>
          )
        ) : null}
        {signInKnown?.signsIn && linked[signInKnown.guardianId] ? (
          <p className="text-[15px] leading-[1.5] text-muted">{copy.family.signInJoins(signInKnown.name)}</p>
        ) : null}
      </fieldset>

      {sameChildren ? (
        <section aria-labelledby={ids("same")} className="rounded-md border border-primary/60 bg-surface p-5 sm:p-6 flex flex-col gap-4">
          <h2 id={ids("same")} className={H2}>
            {copy.same.title}
          </h2>
          <p className="text-[15px] leading-[1.55] text-text max-w-[70ch]">{copy.same.body}</p>
          <ul className="grid gap-2 lg:grid-cols-2">
            {sameChildren.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg px-4 py-3">
                <span className="min-w-0">
                  <span className="block text-[18px] text-text">{c.name}</span>
                  <span className="block text-[15px] text-muted tabular-nums">
                    {[c.admissionNo ? `Adm ${c.admissionNo}` : null, copy.same.place(c.place, c.leftOn, today, c.leftOn ? dayInWords(c.leftOn) : null)]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Link
                  href={`/${school}/students/${c.id}`}
                  target="_blank"
                  className="text-[15px] text-text underline underline-offset-4 decoration-muted/60"
                >
                  {copy.same.open}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="button" busy={pending} onClick={() => submit(sameChildren.map((c) => c.id))}>
              {pending ? copy.saving : copy.same.different}
            </PrimaryButton>
            <SecondaryButton type="button" busy={pending} onClick={() => setSameChildren(null)}>
              {copy.same.cancel}
            </SecondaryButton>
          </div>
        </section>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <PrimaryButton type="submit" busy={pending}>
            {pending ? copy.saving : copy.save}
          </PrimaryButton>
          <FormMessage error={field ? null : error} />
        </div>
      )}
    </form>
  );
}
