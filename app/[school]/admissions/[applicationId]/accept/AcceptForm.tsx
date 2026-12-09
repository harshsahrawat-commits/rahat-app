"use client";

/**
 * Accepting an application (docs/admissions.md, step 8): the child's name and
 * date of birth from the form, which the office can correct; the admission
 * (number, date, Class, Section, roll number) with Rahat's suggestions, as on
 * the "Admit a child" page; and the family from the application.
 *
 * Rahat suggests the next admission number in the school's sequence, the
 * Class applied for, and the Section with the most free seats among that
 * Class's Sections of the application's session ("8-B · 32 of 35"), with the
 * next roll number in it. A full Section is said plainly and can still be
 * chosen: capacity is advisory. A parent the school already has (the same
 * email or mobile as a brother's or sister's parent) is offered as a link,
 * ticked, so they are not recorded twice.
 *
 * Saving asks acceptApplication, which first looks for the child among the
 * school's children, as admitting does, then gives the parent the family
 * chose their sign-in (step 9). Then the application's page opens: it shows
 * the child admitted, links to their record, and says what happened to the
 * sign-in (the outcome rides in the address as ?signIn=), with "Give the
 * sign-in" if it could not be given. A refused field is marked and receives
 * the focus.
 */

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { acceptApplication, type AcceptField, type AcceptInput } from "@/app/actions/accept-application";
import type { SameChild } from "@/app/actions/admit";
import type { Status } from "@/lib/admissions/applications";
import type { KnownParent } from "@/lib/admissions/known-parents";
import { signInArrival } from "@/lib/admissions/parent-sign-in-arrival";
import type { AdmitContext } from "@/lib/admissions/read";
import { isFull, suggestSection } from "@/lib/admissions/sections";
import { dayInWords, dayWithWeekday } from "@/lib/school/dates";
import type { Terms } from "@/lib/terms";
import { acceptCopy } from "./copy";
import Originals, { type OriginalClaim } from "./Originals";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
const PANEL = "rounded-md border border-border bg-surface p-5 sm:p-6 flex flex-col gap-5 min-w-0";

export type AcceptPerson = {
  id: string;
  relation: "father" | "mother" | "guardian";
  guardianRelation: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  forSignIn: boolean;
};

export default function AcceptForm({
  school,
  terms,
  applicationId,
  from,
  application,
  people,
  known,
  context,
  today,
  originals = null,
}: {
  school: string;
  terms: Terms;
  applicationId: string;
  from: Status;
  application: { name: string; dateOfBirth: string; classLevelId: string; className: string; sessionId: string; sessionName: string };
  people: AcceptPerson[];
  known: KnownParent[];
  context: AdmitContext;
  today: string;
  /** For a child offered a seat on an entry-level list (step 21a): the claims whose originals are seen first. */
  originals?: OriginalClaim[] | null;
}) {
  const copy = acceptCopy(terms);
  const [pending, startTransition] = useTransition();
  const [ticked, setTicked] = useState<string[]>(() => (originals ?? []).filter((c) => c.seen).map((c) => c.kind));
  const originalsDone = !originals || originals.every((c) => ticked.includes(c.kind));

  // The application's session's Sections of a Class, and the one with the most free seats.
  const sectionsOf = (classId: string) => context.sections.filter((s) => s.classLevelId === classId && s.sessionId === application.sessionId);
  const firstSection = suggestSection(sectionsOf(application.classLevelId));

  const [fullName, setFullName] = useState(application.name);
  const [dateOfBirth, setDateOfBirth] = useState(application.dateOfBirth);
  const [admissionNo, setAdmissionNo] = useState(context.suggestedAdmissionNo ?? "");
  const [admittedOn, setAdmittedOn] = useState(today);
  const [classId, setClassId] = useState(application.classLevelId);
  const [sectionId, setSectionId] = useState(firstSection ?? "");
  const [rollNo, setRollNo] = useState(context.sections.find((s) => s.id === firstSection)?.nextRoll ?? "");
  const [rollTouched, setRollTouched] = useState(false);
  const [linked, setLinked] = useState<Record<string, boolean>>(() => Object.fromEntries(known.map((k) => [k.personId, true])));
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<AcceptField | null>(null);
  const [sameChildren, setSameChildren] = useState<SameChild[] | null>(null);
  const signInPerson = people.find((p) => p.forSignIn) ?? null;
  // Linked to a record that already signs in, that parent keeps their sign-in
  // and the child joins it; otherwise the form's email gets one (step 9).
  const signInJoins = signInPerson ? known.find((k) => k.personId === signInPerson.id && k.signsIn && linked[k.personId]) : undefined;
  const refs = useRef<Partial<Record<AcceptField, HTMLInputElement | HTMLSelectElement | null>>>({});
  const bind = (f: AcceptField) => (el: HTMLInputElement | HTMLSelectElement | null) => {
    refs.current[f] = el;
  };

  const sections = sectionsOf(classId);
  const suggested = suggestSection(sections);
  const section = sections.find((s) => s.id === sectionId) ?? null;

  function chooseClass(id: string) {
    setClassId(id);
    const next = id ? suggestSection(sectionsOf(id)) : null;
    setSectionId(next ?? "");
    if (!rollTouched) setRollNo(context.sections.find((s) => s.id === next)?.nextRoll ?? "");
  }

  function chooseSection(id: string) {
    setSectionId(id);
    if (!rollTouched) setRollNo(context.sections.find((s) => s.id === id)?.nextRoll ?? "");
  }

  function submit(differentFrom: string[]) {
    const input: AcceptInput = {
      from,
      fullName,
      dateOfBirth,
      admissionNo,
      classLevelId: classId,
      sectionId: sectionId || null,
      rollNo: sectionId ? rollNo : "",
      admittedOn,
      links: known.filter((k) => linked[k.personId]).map((k) => ({ personId: k.personId, guardianId: k.guardianId })),
      differentFrom,
      ...(originals ? { originals: ticked } : {}),
    };
    startTransition(async () => {
      setError(null);
      setField(null);
      const result = await acceptApplication(school, applicationId, input);
      if (result.ok) {
        // A full page load, not router.push: in Next.js 15.5 a move made right
        // after a save can stall on the old page (#252), and this happens once
        // per child.
        window.location.assign(`/${school}/admissions/${applicationId}?signIn=${signInArrival(result.signIn)}${result.teacher ? `&teacher=${result.teacher}` : ""}`);
        return;
      }
      if (result.sameChildren) {
        setSameChildren(result.sameChildren);
        return;
      }
      setSameChildren(null);
      setError(result.error);
      setField(result.field ?? null);
      if (result.field) refs.current[result.field]?.focus();
    });
  }

  const errorFor = (f: AcceptField) => (field === f ? error : null);
  const ids = (suffix: string) => `accept-${suffix}`;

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
          <TextField
            id={ids("name")}
            ref={bind("fullName")}
            label={copy.child.name}
            hint={copy.child.nameHint}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            error={errorFor("fullName")}
            autoComplete="off"
            readOnly={pending}
            width="w-full"
          />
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
          <p className="text-[15px] text-muted">{copy.child.appliedFor(application.className, application.sessionName)}</p>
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
              {context.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            {sections.length > 0 ? (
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
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {`${s.label} · ${copy.admission.seats(s.children, s.capacity)}${s.id === suggested ? " (suggested)" : ""}`}
                  </option>
                ))}
                <option value="">{copy.admission.notPlaced}</option>
              </SelectField>
            ) : (
              <p className="self-end text-[15px] leading-[1.5] text-muted">{copy.admission.noSections(application.sessionName)}</p>
            )}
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

      <section aria-labelledby={ids("family")} className={PANEL}>
        <div className="flex flex-col gap-1">
          <h2 id={ids("family")} className={H2}>
            {copy.family.heading}
          </h2>
          <p className="text-[15px] leading-[1.5] text-muted max-w-[70ch]">{copy.family.intro}</p>
        </div>
        <ul className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {people.map((p) => {
            const match = known.find((k) => k.personId === p.id);
            return (
              <li key={p.id} className="flex min-w-0 flex-col gap-3 rounded-md border border-border bg-bg p-4">
                <p className="text-[18px] font-medium text-text">
                  {p.name} <span className="font-normal text-muted">({p.relation === "guardian" && p.guardianRelation ? p.guardianRelation : copy.family.relations[p.relation]})</span>
                </p>
                <dl className="grid grid-cols-[minmax(5rem,auto)_minmax(0,1fr)] gap-x-5 gap-y-1 text-[15px]">
                  <dt className="text-muted">{copy.family.phone}</dt>
                  <dd className="min-w-0 text-text tabular-nums">{p.phone || "—"}</dd>
                  <dt className="text-muted">{copy.family.email}</dt>
                  <dd className="min-w-0 text-text [overflow-wrap:anywhere]">{p.email || "—"}</dd>
                </dl>
                {p.isPrimary || p.forSignIn ? (
                  <p className="flex flex-wrap gap-2 text-[15px]">
                    {p.isPrimary ? <span className="rounded border border-edge px-1.5 py-0.5 text-muted">{copy.family.mainContact}</span> : null}
                    {p.forSignIn ? <span className="rounded border border-edge px-1.5 py-0.5 text-muted">{copy.family.signIn}</span> : null}
                  </p>
                ) : null}
                {match ? (
                  <div className="flex flex-col gap-2 rounded-md border border-primary/60 bg-surface p-3 text-[15px] leading-[1.5] text-text">
                    <p>{copy.family.known(match.name, match.by)}</p>
                    {match.children.length > 0 ? (
                      <ul className="text-muted">
                        {match.children.map((c) => (
                          <li key={`${c.name}-${c.place ?? ""}`}>{copy.family.parentOf(c.relation, c.name, c.place)}</li>
                        ))}
                      </ul>
                    ) : null}
                    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1.5 text-[15px] leading-[1.45] text-text">
                      <input
                        type="checkbox"
                        checked={Boolean(linked[p.id])}
                        onChange={(e) => {
                          if (!pending) setLinked((all) => ({ ...all, [p.id]: e.target.checked }));
                        }}
                        aria-readonly={pending || undefined}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
                      />
                      <span className="min-w-0">{copy.family.link}<span className="block text-muted">{copy.family.linkHint}</span></span>
                    </label>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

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
                <Link href={`/${school}/students/${c.id}`} target="_blank" className="text-[15px] text-text underline underline-offset-4 decoration-muted/60">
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
        <div className="flex flex-col gap-3">
          {originals ? (
            <Originals
              school={school}
              applicationId={applicationId}
              claims={originals}
              ticked={ticked}
              onTick={(kind, on) => setTicked((t) => (on ? [...new Set([...t, kind])] : t.filter((k) => k !== kind)))}
              terms={terms}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-4">
            <PrimaryButton type="submit" busy={pending} disabled={!originalsDone}>
              {pending ? copy.saving : copy.save}
            </PrimaryButton>
            <FormMessage error={field ? null : error} />
          </div>
          {signInJoins ? (
            <p className="text-[15px] text-muted">{copy.signInJoins(signInJoins.name)}</p>
          ) : signInPerson?.email ? (
            <p className="text-[15px] text-muted">{copy.signInNote(signInPerson.name, signInPerson.email)}</p>
          ) : null}
        </div>
      )}
    </form>
  );
}
