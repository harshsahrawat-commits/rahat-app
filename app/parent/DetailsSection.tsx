"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ComponentProps } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { ChoiceGroup, FormMessage, SelectField, TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { DELETE_WORDS } from "@/components/app/delete-words";
import { CATEGORIES, CATEGORY_WORDS, GENDERS, GENDER_WORDS } from "@/lib/admissions/gender-category";
import {
  BLOOD_GROUPS,
  DETAIL_REFUSALS,
  FIELD_LABELS,
  HEALTH_LABELS,
  PARENT_FIELD_LABELS,
  aadhaarShown,
  changeLabel,
  parentLabel,
  stillEmpty,
  updatedBy,
  valueShown,
  type ChildDetails,
  type ChildField,
  type FamilyParent,
  type HealthField,
  type ParentField,
} from "@/lib/parent/details";
import { changeChildDetail, contactEmailStep, fetchChildDetails, type ChildDetailsRead, type ContactEmailAnswer, type ContactEmailAsked, type DetailChangeAsked, type DetailSaved } from "./parent-api";
import { asksSeen, checkLabel, checkLine, confirmationLine, isDue, type Confirmation, type DetailCheck } from "@/lib/parent/confirmation";
import { MISSING_VALUE, type ChildRecord } from "./parent-view";
import { useParentLists } from "./ParentLists";
import { useWho } from "./who-choice";
import { useReadAgain } from "./use-read-again";
import { PARENT_COPY } from "./copy";

const W = PARENT_COPY.childDetails;
/** How many changes show before "Show all". */
const CHANGES_SHOWN = 5;

/**
 * The child's details on the family's page: the details the family holds the
 * pen on, each with "Change", and every change saved (the families-own-details
 * plan, P2; docs/school-architecture.md, "A child's personal details are the
 * family's").
 *
 * A change applies when it is saved and nobody approves it (the owner, 23
 * September and 2 December 2026; audit F-004). One sign-in is often shared by
 * the family, so the first change of a visit asks "Who is this?", naming the
 * parents this sign-in may speak for, and the record says "Updated by Sunita
 * Mehta (mother), 3 January" (plan reading 2). The pick is kept for the visit
 * only (the browser tab's session) and only for that sign-in, so the next person to open the page on a
 * shared phone is asked again. With one such parent there is nothing to ask.
 *
 * The family's address is one for the family and shows on every child's page
 * (F-007). The child's standing health facts are the family's and the
 * medical room's to keep (audit F-002 b, F-003); the school's dated notes
 * stay with the school. The admission number and the school are the school's and have no
 * "Change". A parent who signs in separately changes their own details from
 * their own sign-in, so their rows have none either.
 *
 * The parent whose sign-in is in use sets their own contact email, where
 * Rahat emails the family, after typing a code Rahat emails to the new
 * address; the office keeps the email they sign in with (the families plan,
 * reading 5; audit F-011 b).
 *
 * After the child's last day (`left`) everything stays to read and nothing
 * can be changed, as the database already says.
 */
export default function DetailsSection({
  studentId,
  child,
  schoolId,
  schoolName,
  left,
  onNameChanged,
}: {
  studentId: string;
  child: ChildRecord;
  schoolId: string;
  schoolName: string | null;
  left: boolean;
  /** Called after the child's name changes, with the name the save answered with, for the page's heading. */
  onNameChanged: (fullName?: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  /** While one change is being saved, no other form opens (Saving, below). */
  const whileSaving = async <T,>(work: () => Promise<T>): Promise<T> => {
    setSaving(true);
    try {
      return await work();
    } finally {
      setSaving(false);
    }
  };
  const read = useCallback(() => fetchChildDetails(studentId), [studentId]);
  const [result, readAgain, put] = useReadAgain(read);
  useEffect(() => setEditing(null), [read]);

  const [who, setWho] = useWho(schoolId, result?.ok ? result.value.signedIn : "");

  const { reread } = useParentLists();

  return (
    <section id="details" aria-labelledby="details-heading" className="scroll-mt-6">
      <h2 id="details-heading" className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
        {PARENT_COPY.family.details}
      </h2>
      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        // The endpoint's own words, unrewritten.
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : (
        <Saving.Provider value={saving}>
          <Details
            details={result.value.details}
            today={result.value.today}
            confirmation={result.value.confirmation}
            checks={result.value.checks}
            child={child}
            schoolName={schoolName}
            mayChange={!left}
            editing={editing}
            setEditing={setEditing}
            who={who}
            showAll={showAll}
            onShowAll={() => setShowAll(true)}
            save={(change) =>
              whileSaving(async () => {
                const answer = await changeChildDetail(studentId, change);
                if (answer.ok) {
                  setWho(change.who);
                  setEditing(null);
                  // A confirmation, or a change of a detail the school asked about, may take "Check Aarav's details" out of
                  // Waiting for you, which is on this page too.
                  if ((result.value.confirmation && isDue(result.value.confirmation)) || result.value.checks.length > 0) reread();
                  // The save answers with the details as they now stand. Without them, read again, not waited for.
                  if (answer.now) put(answer.now);
                  else void readAgain();
                  if (change.kind === "detail" && change.field === "full_name") onNameChanged(answer.now?.details.fullName);
                } else if (answer.field === "who") {
                  // The parent picked may no longer be named from this sign-in (given a sign-in of their own, or their
                  // link denied, while the page was open): forget them and read the parents again, so the question
                  // offers only those who may still be named. Nothing else is changed until that read answers.
                  setWho(null);
                  await readAgain();
                }
                return answer;
              })
            }
            onSwitch={() => setWho(null)}
            contactEmail={(asked) =>
              whileSaving(async () => {
                const answer = await contactEmailStep(studentId, asked);
                if (answer.ok) {
                  setWho(asked.who);
                  // A new contact email, or none any more: read the page again so it and Changes show it.
                  if (asked.step !== "send") {
                    setEditing(null);
                    void readAgain();
                  }
                } else if (answer.field === "who") {
                  // As for a refused save above: ask again, offering only those who may still be named.
                  setWho(null);
                  await readAgain();
                } else if (asked.step === "check" && answer.field === null) {
                  // Not kept, and the earlier one may have gone with it: show what holds now.
                  void readAgain();
                }
                return answer;
              })
            }
          />
        </Saving.Provider>
      )}
    </section>
  );
}

type Save = (change: DetailChangeAsked) => Promise<DetailSaved>;
type ContactEmailStep = (asked: ContactEmailAsked) => Promise<ContactEmailAnswer>;

/** The section once read. Exported for its test. */
export function Details({
  details,
  today,
  confirmation,
  checks,
  child,
  schoolName,
  mayChange,
  editing,
  setEditing,
  who,
  showAll,
  onShowAll,
  save,
  onSwitch,
  contactEmail,
}: {
  details: ChildDetails;
  today: string;
  confirmation: Confirmation | null;
  checks: DetailCheck[];
  child: ChildRecord;
  schoolName: string | null;
  mayChange: boolean;
  editing: string | null;
  setEditing: (key: string | null) => void;
  who: string | null;
  showAll: boolean;
  onShowAll: () => void;
  save: Save;
  onSwitch: () => void;
  contactEmail: ContactEmailStep;
}) {
  const speakers = details.parents.filter((p) => p.speaksFor);
  // The parent this visit speaks as: the one picked earlier in the visit, or the only one there is.
  const speaker = speakers.find((p) => p.id === who) ?? (speakers.length === 1 ? speakers[0] : null);
  const form = { speakers, speaker, onCancel: () => setEditing(null) };

  const childRow = (field: ChildField, value: string | null, kind: FieldKind = "text", hint?: string) => {
    const key = `child:${field}`;
    return (
      <Row
        key={key}
        id={key}
        label={FIELD_LABELS[field]}
        value={value ? valueShown(field, value) : MISSING_VALUE}
        hint={hint}
        mayChange={mayChange}
        editing={editing === key}
        onChange={() => setEditing(key)}
      >
        <DetailForm
          id={key}
          label={FIELD_LABELS[field]}
          kind={kind}
          initial={field === "aadhaar" && value ? aadhaarShown(value) : (value ?? "")}
          max={today}
          {...form}
          onSave={(value, by) => save({ kind: "detail", field, value, who: by })}
        />
      </Row>
    );
  };

  const healthRow = (field: HealthField) => {
    const key = `health:${field}`;
    const value = details.health[field];
    return (
      <Row
        key={key}
        id={key}
        label={HEALTH_LABELS[field]}
        value={value ?? MISSING_VALUE}
        mayChange={mayChange}
        editing={editing === key}
        onChange={() => setEditing(key)}
      >
        <DetailForm
          id={key}
          label={HEALTH_LABELS[field]}
          kind={field === "blood_group" ? "blood" : "long"}
          longest={500}
          initial={value ?? ""}
          max={today}
          {...form}
          onSave={(value, by) => save({ kind: "health", field, value, who: by })}
        />
      </Row>
    );
  };

  const changes = showAll ? details.changes : details.changes.slice(0, CHANGES_SHOWN);
  return (
    <div className="mt-5">
      <p className="text-muted text-[15px] leading-[1.6] max-w-[52ch]">{mayChange ? W.intro : W.introAfterLastDay}</p>
      {mayChange && speaker && speakers.length > 1 ? (
        <p className="mt-3 text-[15px] text-muted">
          {W.savingAs}
          <span className="text-text">{parentLabel(speaker.name, speaker.relation)}</span>{" "}
          <OpenButton onClick={onSwitch} className="!min-h-0 !px-1 !py-0 underline underline-offset-4">
            {W.switchWho}
          </OpenButton>
        </p>
      ) : null}

      {/* After the last day nobody can confirm, so nothing says anybody should. */}
      {confirmation && mayChange ? (
        <ConfirmBox
          confirmation={confirmation}
          checks={checks}
          empty={stillEmpty(details)}
          editing={editing === "confirm"}
          onOpen={() => setEditing("confirm")}
          form={form}
          save={save}
        />
      ) : null}

      <dl className="mt-5 flex flex-col gap-5">
        {childRow("full_name", details.fullName)}
        {childRow("date_of_birth", details.dateOfBirth, "date")}
        {childRow("gender", details.gender, "gender")}
        {childRow("social_category", details.socialCategory, "category", W.categoryHint)}
        {childRow("father_name", details.fatherName)}
        {childRow("mother_name", details.motherName)}
        {childRow("aadhaar", details.aadhaar)}
        <div role="group" aria-labelledby="details-admission-label">
          <dt id="details-admission-label" className="text-muted text-[15px]">
            {W.admissionNo}
          </dt>
          <dd className="mt-1 text-text text-[18px]">{child.admissionNo || MISSING_VALUE}</dd>
        </div>
        {/* The office types the APAAR ID and PEN on the child's record; the family reads them and changes neither (plan check 8). */}
        <div role="group" aria-labelledby="details-apaar-label">
          <dt id="details-apaar-label" className="text-muted text-[15px]">
            {W.apaarId}
          </dt>
          <dd className="mt-1 text-text text-[18px]">{child.apaarId || MISSING_VALUE}</dd>
        </div>
        <div role="group" aria-labelledby="details-pen-label">
          <dt id="details-pen-label" className="text-muted text-[15px]">
            {W.pen}
          </dt>
          <dd className="mt-1 text-text text-[18px]">{child.pen || MISSING_VALUE}</dd>
        </div>
        <div role="group" aria-labelledby="details-school-label">
          <dt id="details-school-label" className="text-muted text-[15px]">
            {W.school}
          </dt>
          <dd className="mt-1 text-text text-[18px]">{schoolName || MISSING_VALUE}</dd>
          <dd className="mt-1 text-muted text-[15px]">{W.schoolKeeps}</dd>
        </div>
      </dl>

      <Heading>{W.address}</Heading>
      <p className="mt-1 text-muted text-[15px]">{W.addressHint}</p>
      <dl className="mt-3">{childRow("address", details.address, "long")}</dl>

      <Heading>{W.parents}</Heading>
      {details.parents.map((parent) => (
        <ParentBlock
          key={parent.id}
          parent={parent}
          mayChange={mayChange}
          editing={editing}
          setEditing={setEditing}
          form={form}
          save={save}
          contactEmail={contactEmail}
        />
      ))}

      <Heading>{W.health}</Heading>
      <p className="mt-1 text-muted text-[15px]">{W.healthHint}</p>
      <dl className="mt-3 flex flex-col gap-5">
        {healthRow("blood_group")}
        {healthRow("conditions")}
        {healthRow("allergies")}
        {healthRow("medicines")}
      </dl>

      <Heading>{W.emergency}</Heading>
      <p className="mt-1 text-muted text-[15px]">{W.emergencyHint}</p>
      <EmergencyContacts details={details} mayChange={mayChange} editing={editing} setEditing={setEditing} form={form} save={save} />

      <Heading>{W.changes}</Heading>
      {details.changes.length === 0 ? (
        <p className="mt-2 text-muted text-[15px]">{W.noChanges}</p>
      ) : (
        <ul aria-label={W.changes} className="mt-3 flex flex-col gap-4">
          {changes.map((change) => (
            <li key={change.id} className="text-[15px] leading-[1.5]">
              <span className="block text-text">
                {changeLabel(change, details.parents)}: {change.newValue ? valueShown(change.field, change.newValue) : W.removed}
              </span>
              {change.oldValue ? (
                <span className="block text-muted">
                  {W.was}
                  {valueShown(change.field, change.oldValue)}
                </span>
              ) : null}
              <span className="block text-muted">{updatedBy(change, today)}</span>
            </li>
          ))}
        </ul>
      )}
      {!showAll && details.changes.length > CHANGES_SHOWN ? (
        <TextButton type="button" onClick={onShowAll} className="mt-2 !px-0">
          {W.showAll}
        </TextButton>
      ) : null}
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-10 font-heading font-semibold text-text text-[20px] leading-[1.25]">{children}</h3>;
}

/**
 * Whether a change is being saved. Until its answer comes the other forms do
 * not open: the answer closes the open form, so one opened meanwhile would go
 * with what was typed in it, and a refusal would have no form to show under
 * (#1592).
 */
const Saving = createContext(false);

/** A button that opens a form of the section, or asks again who is making the change: it waits while a change is being saved. */
function OpenButton(props: Omit<ComponentProps<typeof TextButton>, "type" | "busy">) {
  return <TextButton type="button" busy={useContext(Saving)} {...props} />;
}

type FormContext = { speakers: FamilyParent[]; speaker: FamilyParent | null; onCancel: () => void };

/** One detail: its label, its value, and "Change", which opens its form in place; a hint stands under it. */
function Row({
  id,
  label,
  value,
  hint,
  mayChange,
  editing,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  hint?: string;
  mayChange: boolean;
  editing: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  const labelId = `${id}-label`.replace(/[^a-zA-Z0-9_-]/g, "-");
  return (
    <div role="group" aria-labelledby={labelId}>
      <dt id={labelId} className="text-muted text-[15px]">
        {label}
      </dt>
      {editing ? (
        <dd className="mt-2">{children}</dd>
      ) : (
        <dd className="mt-1 flex items-start justify-between gap-3">
          <span className="text-text text-[18px] whitespace-pre-line break-words min-w-0">{value}</span>
          {mayChange ? (
            <OpenButton onClick={onChange} className="!min-h-0 !px-1 !py-0.5 shrink-0 underline underline-offset-4">
              {W.change}
            </OpenButton>
          ) : null}
        </dd>
      )}
      {hint ? <dd className="mt-1 max-w-[60ch] text-muted text-[15px] leading-[1.5]">{hint}</dd> : null}
    </div>
  );
}

/** Refusals about the change as a whole rather than one value: shown under the form, never under a field. */
const FORM_LEVEL = new Set(["who", "guardian", "field", "position"]);

/** The details picked from a list, never typed: what the database keeps, and the words the family picks. */
const PICKS = {
  blood: BLOOD_GROUPS.map((group) => ({ value: group, words: group })),
  gender: GENDERS.map((gender) => ({ value: gender, words: GENDER_WORDS[gender] })),
  category: CATEGORIES.map((category) => ({ value: category, words: CATEGORY_WORDS[category] })),
} as const;

type FieldKind = "text" | "date" | "long" | keyof typeof PICKS;

/** The form of one detail: the value, "Who is this?" on the visit's first change, Save and Cancel. */
function DetailForm({
  id,
  label,
  kind,
  initial,
  max,
  longest = 300,
  speakers,
  speaker,
  onCancel,
  onSave,
}: FormContext & {
  id: string;
  label: string;
  kind: FieldKind;
  initial: string;
  max: string;
  /** The most letters a long detail takes: 300 for the address, 500 for a health fact, as the database checks. */
  longest?: number;
  onSave: (value: string | null, who: string) => Promise<DetailSaved>;
}) {
  const [value, setValue] = useState(initial);
  return (
    <SaveForm speakers={speakers} speaker={speaker} onCancel={onCancel} onSave={(by) => onSave(value.trim() === "" ? null : value, by)}>
      {(busy, error) => {
        const fieldId = `detail-${id}`.replace(/[^a-zA-Z0-9_-]/g, "-");
        // The detail's name is already over the form, so the field's own label is for screen readers only.
        const common = { id: fieldId, label: <span className="sr-only">{label}</span>, error: error(), readOnly: busy, value };
        if (kind === "long") return <TextAreaField {...common} rows={3} maxLength={longest} width={WIDTH.wide} onChange={(e) => setValue(e.target.value)} />;
        if (kind === "text" || kind === "date")
          return (
            <TextField
              {...common}
              type={kind}
              max={kind === "date" ? max : undefined}
              width={kind === "date" ? WIDTH.date : WIDTH.name}
              onChange={(e) => setValue(e.target.value)}
            />
          );
        return (
          <SelectField {...common} width={WIDTH.short} disabled={busy} onChange={(e) => setValue(e.target.value)}>
            <option value="">{MISSING_VALUE}</option>
            {PICKS[kind].map((pick) => (
              <option key={pick.value} value={pick.value}>
                {pick.words}
              </option>
            ))}
          </SelectField>
        );
      }}
    </SaveForm>
  );
}

/**
 * Whether the family has confirmed the child's details since they were last due
 * (the start of the session, or the school's latest ask), with the school's open
 * checks and "Confirm" (the families plan, P5, reading 4; check 6). Unconfirmed
 * blocks nothing: it only asks. Shown while the child is at the school.
 */
function ConfirmBox({
  confirmation,
  checks,
  empty,
  editing,
  onOpen,
  form,
  save,
}: {
  confirmation: Confirmation;
  checks: DetailCheck[];
  /** What the family has not given yet, by its label: named while a confirmation is due, and it stops nobody. */
  empty: string[];
  editing: boolean;
  onOpen: () => void;
  form: FormContext;
  save: Save;
}) {
  const due = isDue(confirmation) || checks.length > 0;
  const saving = useContext(Saving);
  return (
    <div role="group" aria-labelledby="details-confirm-heading" className="mt-5 rounded-md border border-edge p-4">
      <h3 id="details-confirm-heading" className="text-muted text-[15px]">
        {W.confirmHeading}
      </h3>
      <p className="mt-1 text-text text-[18px]">{confirmationLine(confirmation)}</p>
      {!confirmation.confirmedAt && confirmation.reason ? (
        <p className="mt-1 text-muted text-[15px]">
          {W.askedFor}
          {confirmation.reason}
        </p>
      ) : null}
      {checks.length > 0 ? (
        <ul aria-label={W.checksHeading} className="mt-3 flex flex-col gap-2">
          {checks.map((check) => (
            <li key={check.id} className="text-[15px] leading-[1.5]">
              <span className="block text-text">{checkLine(check)}</span>
              {check.note ? <span className="block text-muted">{check.note}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {due && empty.length > 0 ? <p className="mt-3 text-text text-[15px] leading-[1.5]">{W.stillEmpty(empty)}</p> : null}
      {due ? (
        editing ? (
          <div className="mt-3">
            <SaveForm {...form} submit={W.confirmNow} onSave={(by) => save({ kind: "confirm", who: by, seen: asksSeen(confirmation, checks) })}>
              {() => <p className="max-w-[60ch] text-[15px] text-text">{checks.length > 0 ? W.confirmHintChecks(checks.map((c) => checkLabel(c.field))) : W.confirmHint}</p>}
            </SaveForm>
          </div>
        ) : (
          <SecondaryButton type="button" busy={saving} onClick={onOpen} className="mt-3">
            {W.confirmNow}
          </SecondaryButton>
        )
      ) : null}
    </div>
  );
}

/**
 * What every form of the section shares: "Who is this?" when the visit has
 * not said yet, Save and Cancel, and the refusal in the database's words
 * under the field it concerns.
 */
function SaveForm({
  speakers,
  speaker,
  onCancel,
  onSave,
  submit: submitWord = W.save,
  submitting = W.saving,
  children,
}: FormContext & {
  onSave: (who: string) => Promise<DetailSaved>;
  /** The button's word: Save, or Remove when the form takes something away. */
  submit?: string;
  /** The button's word while it works. */
  submitting?: string;
  children: (busy: boolean, error: (field?: string) => string | null) => React.ReactNode;
}) {
  const [picked, setPicked] = useState(speaker?.id ?? "");
  // Switch, under the details or under Early collection, clears the tick too: a form opened as Sunita does not stay
  // ticked as her once the page asks who this is again, so nobody saves as her by mistake (#1663).
  const [speaking, setSpeaking] = useState(speaker?.id ?? "");
  if ((speaker?.id ?? "") !== speaking) {
    setSpeaking(speaker?.id ?? "");
    setPicked(speaker?.id ?? "");
  }
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ error: string; field: string | null } | null>(null);
  const asking = speaker === null;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const by = speaker?.id ?? picked;
    if (!by) return setRefusal({ error: DETAIL_REFUSALS.who, field: "who" });
    setBusy(true);
    setRefusal(null);
    const answer = await onSave(by);
    setBusy(false);
    if (!answer.ok) setRefusal({ error: answer.error, field: answer.field });
    // A refused "who" is asked again from scratch.
    if (!answer.ok && answer.field === "who") setPicked("");
  }

  // A refusal about a value shows under its field; one about who, under the question while it is asked; any other under the form.
  const fieldError = (field?: string) =>
    refusal && refusal.field !== null && !FORM_LEVEL.has(refusal.field) && (field === undefined || refusal.field === field) ? refusal.error : null;
  const formError =
    refusal && (refusal.field === null || (FORM_LEVEL.has(refusal.field) && !(refusal.field === "who" && asking))) ? refusal.error : null;
  return (
    <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 rounded-md border border-edge bg-bg p-4">
      {children(busy, fieldError)}
      {asking ? (
        <ChoiceGroup
          name="family-who"
          legend={W.who}
          hint={W.whoHint}
          layout="column"
          options={speakers.map((p) => ({ value: p.id, label: parentLabel(p.name, p.relation) }))}
          value={picked}
          readOnly={busy}
          onChange={setPicked}
        >
          {refusal?.field === "who" ? (
            <p role="alert" className="mt-2 text-[15px] text-primary-hover">
              {refusal.error}
            </p>
          ) : null}
        </ChoiceGroup>
      ) : null}
      <FormMessage error={formError} />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={busy}>
          {busy ? submitting : submitWord}
        </PrimaryButton>
        <TextButton type="button" busy={busy} onClick={onCancel}>
          {W.cancel}
        </TextButton>
      </div>
    </form>
  );
}

/** One parent: name, phone, PAN and blood group, each with "Change" when this sign-in speaks for them. Exported for its test. */
export function ParentBlock({
  parent,
  mayChange,
  editing,
  setEditing,
  form,
  save,
  contactEmail,
}: {
  parent: FamilyParent;
  mayChange: boolean;
  editing: string | null;
  setEditing: (key: string | null) => void;
  form: FormContext;
  save: Save;
  contactEmail: ContactEmailStep;
}) {
  const changeable = mayChange && parent.speaksFor;
  const row = (field: ParentField, value: string | null, kind: FieldKind = "text") => {
    const key = `parent:${parent.id}:${field}`;
    return (
      <Row
        key={key}
        id={key}
        label={PARENT_FIELD_LABELS[field]}
        value={value || MISSING_VALUE}
        mayChange={changeable}
        editing={editing === key}
        onChange={() => setEditing(key)}
      >
        <DetailForm
          id={key}
          label={PARENT_FIELD_LABELS[field]}
          kind={kind}
          initial={value ?? ""}
          max=""
          {...form}
          onSave={(next, by) => save({ kind: "detail", field, value: next, who: by, parent: parent.id })}
        />
      </Row>
    );
  };
  return (
    <section aria-label={parentLabel(parent.name, parent.relation)} className="mt-4">
      <p className="text-text text-[18px]">{parentLabel(parent.name, parent.relation)}</p>
      {mayChange && !parent.speaksFor ? <p className="mt-1 text-muted text-[15px]">{W.ownSignIn}</p> : null}
      <dl className="mt-3 flex flex-col gap-4 border-l-2 border-edge pl-4">
        {row("parent_name", parent.name)}
        {row("parent_phone", parent.phone)}
        {row("parent_pan", parent.pan)}
        {row("parent_blood_group", parent.bloodGroup, "blood")}
        {parent.you || parent.contactEmail ? (
          <ContactEmailRow
            parent={parent}
            mayChange={mayChange && parent.you}
            editing={editing === `parent:${parent.id}:contact_email`}
            removing={editing === `parent:${parent.id}:contact_email:remove`}
            onChange={() => setEditing(`parent:${parent.id}:contact_email`)}
            onRemove={() => setEditing(`parent:${parent.id}:contact_email:remove`)}
            form={form}
            step={contactEmail}
          />
        ) : null}
      </dl>
    </section>
  );
}

/**
 * A parent's own contact email (the families plan, reading 5; audit F-011 b):
 * Change opens the new address, Rahat emails a code to it, and it becomes the
 * contact email once the code is typed here; Remove needs no code but asks
 * first, in the words of the box every delete opens (Harsh, 22 December 2026). It is
 * kept on the parent whose sign-in is in use; another parent's shows to read.
 * Who of the family makes the change is asked as for any other detail.
 */
function ContactEmailRow({
  parent,
  mayChange,
  editing,
  removing,
  onChange,
  onRemove,
  form,
  step,
}: {
  parent: FamilyParent;
  mayChange: boolean;
  editing: boolean;
  removing: boolean;
  onChange: () => void;
  onRemove: () => void;
  form: FormContext;
  step: ContactEmailStep;
}) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const labelId = `contact-email-${parent.id}-label`;
  const fieldId = `contact-email-${parent.id}`;

  function start(open: () => void) {
    setSentTo(null);
    setEmail("");
    setCode("");
    open();
  }

  return (
    <div role="group" aria-labelledby={labelId}>
      <dt id={labelId} className="text-muted text-[15px]">
        {W.contactEmail}
      </dt>
      {editing ? (
        <dd className="mt-2">
          {sentTo === null ? (
            <SaveForm
              key="send"
              {...form}
              submit={W.sendCode}
              submitting={W.sending}
              onSave={async (who) => {
                const answer = await step({ step: "send", email, who });
                if (answer.ok) setSentTo(answer.email ?? email.trim().toLowerCase());
                return answer;
              }}
            >
              {(busy, error) => (
                <TextField
                  id={`${fieldId}-new`}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  label={W.newEmail}
                  hint={W.newEmailHint}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={busy}
                  error={error("email")}
                  width={WIDTH.wide}
                />
              )}
            </SaveForm>
          ) : (
            <SaveForm key="check" {...form} submit={W.confirm} submitting={W.confirming} onSave={(who) => step({ step: "check", code, who })}>
              {(busy, error) => (
                <>
                  <p className="max-w-[60ch] text-[15px] text-text">{W.codeSent(sentTo)}</p>
                  <TextField
                    id={`${fieldId}-code`}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    label={W.code}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    readOnly={busy}
                    error={error("code")}
                    width={WIDTH.short}
                  />
                </>
              )}
            </SaveForm>
          )}
        </dd>
      ) : (
        <>
          <dd className="mt-1 flex items-start justify-between gap-3">
            <span className="text-text text-[18px] break-words min-w-0">{parent.contactEmail ?? W.noContactEmail}</span>
            {mayChange && !removing ? (
              <span className="flex shrink-0 gap-2">
                <OpenButton onClick={() => start(onChange)} className="!min-h-0 !px-1 !py-0.5 underline underline-offset-4">
                  {parent.contactEmail ? W.change : W.add}
                </OpenButton>
                {parent.contactEmail ? (
                  // delete-confirm-allow: asks in place below, in the box's own words, where the parent also says which of them is changing it.
                  <OpenButton onClick={() => start(onRemove)} className="!min-h-0 !px-1 !py-0.5 underline underline-offset-4">
                    {W.remove}
                  </OpenButton>
                ) : null}
              </span>
            ) : null}
          </dd>
          {removing && parent.contactEmail ? (
            <dd className="mt-2">
              {/* delete-confirm-allow: this is the asking itself. */}
              <SaveForm {...form} submit={DELETE_WORDS.delete.confirm} submitting={DELETE_WORDS.delete.pending} onSave={(who) => step({ step: "remove", who })}>
                {() => (
                  <p className="max-w-[60ch] text-[15px] text-text">
                    {`${DELETE_WORDS.delete.heading(W.removedContactEmail(parent.contactEmail!))} ${W.afterRemovingContactEmail} ${DELETE_WORDS.delete.ask}`}
                  </p>
                )}
              </SaveForm>
            </dd>
          ) : null}
          {parent.you ? <dd className="mt-1 text-muted text-[15px]">{W.contactEmailHint}</dd> : null}
        </>
      )}
    </div>
  );
}

/** Up to two emergency contacts, each with Change and Remove, and Add while there is room (plan reading 7). */
function EmergencyContacts({
  details,
  mayChange,
  editing,
  setEditing,
  form,
  save,
}: {
  details: ChildDetails;
  mayChange: boolean;
  editing: string | null;
  setEditing: (key: string | null) => void;
  form: FormContext;
  save: Save;
}) {
  const free = ([1, 2] as const).find((position) => !details.emergencyContacts.some((c) => c.position === position));
  const removing = (position: 1 | 2) => `emergency:${position}:remove`;
  return (
    <div className="mt-3 flex flex-col gap-4">
      {details.emergencyContacts.map((contact) => {
        const key = `emergency:${contact.position}`;
        if (editing === key)
          return <EmergencyForm key={key} position={contact.position} initial={contact} {...form} save={save} />;
        return (
          <div key={key} role="group" aria-label={contact.name} className="text-[18px]">
            <p className="text-text">{parentLabel(contact.name, contact.relation)}</p>
            <p className="text-muted text-[15px]">{contact.phone}</p>
            {editing === removing(contact.position) ? (
              // delete-confirm-allow: this is the asking itself.
              <SaveForm
                {...form}
                submit={W.remove}
                onSave={(by) => save({ kind: "emergency", position: contact.position, name: "", relation: null, phone: null, who: by })}
              >
                {() => <p className="text-[15px] text-text">{`${DELETE_WORDS.remove.heading(contact.name)} ${DELETE_WORDS.remove.ask}`}</p>}
              </SaveForm>
            ) : mayChange ? (
              <div className="mt-1 flex gap-3">
                <OpenButton onClick={() => setEditing(key)} className="!min-h-0 !px-1 !py-0.5 underline underline-offset-4">
                  {W.change}
                </OpenButton>
                {/* delete-confirm-allow: asks in place above, in the box's own words, where the parent also says which of them is changing it. */}
                <OpenButton onClick={() => setEditing(removing(contact.position))} className="!min-h-0 !px-1 !py-0.5 underline underline-offset-4">
                  {W.remove}
                </OpenButton>
              </div>
            ) : null}
          </div>
        );
      })}
      {details.emergencyContacts.length === 0 ? <p className="text-muted text-[15px]">{MISSING_VALUE}</p> : null}
      {mayChange && free ? (
        editing === `emergency:${free}` ? (
          <EmergencyForm position={free} initial={null} {...form} save={save} />
        ) : (
          <div>
            <OpenButton onClick={() => setEditing(`emergency:${free}`)} className="!px-0">
              {W.add}
            </OpenButton>
          </div>
        )
      ) : null}
    </div>
  );
}

function EmergencyForm({
  position,
  initial,
  save,
  ...form
}: FormContext & { position: 1 | 2; initial: { name: string; relation: string; phone: string } | null; save: Save }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [relation, setRelation] = useState(initial?.relation ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  return (
    <SaveForm {...form} onSave={(by) => save({ kind: "emergency", position, name, relation, phone, who: by })}>
      {(busy, error) => (
        <>
          <TextField id={`emergency-${position}-name`} label={W.emergencyName} value={name} error={error("emergency_name")} readOnly={busy} onChange={(e) => setName(e.target.value)} />
          <TextField
            id={`emergency-${position}-relation`}
            label={W.emergencyRelation}
            value={relation}
            error={error("emergency_relation")}
            readOnly={busy}
            width={WIDTH.short}
            onChange={(e) => setRelation(e.target.value)}
          />
          <TextField
            id={`emergency-${position}-phone`}
            label={W.emergencyPhone}
            type="tel"
            value={phone}
            error={error("emergency_phone")}
            readOnly={busy}
            onChange={(e) => setPhone(e.target.value)}
          />
        </>
      )}
    </SaveForm>
  );
}
