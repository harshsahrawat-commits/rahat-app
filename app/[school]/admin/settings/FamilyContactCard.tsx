"use client";

/**
 * Settings, "Families' data questions" (docs/parents-consent.md): the member
 * of staff the consent page names, with the phone or email families use. While
 * nobody is chosen, or once that person has left, families see the admin's
 * name, and the card says which.
 *
 * Keyboard and screen readers as SettingsManager.tsx says: a busy form ignores
 * presses, and a mistake moves the focus to its box.
 */

import { useId, useRef, useState } from "react";
import { saveFamilyContact } from "@/app/actions/family-consent";
import { ADMIN_COPY } from "../copy";
import { PrimaryButton } from "../ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "../ui/fields";
import { useSetupAction } from "../ui/useSetupAction";
import type { SettingsCopy } from "./copy";
import { checkFamilyContact } from "./family-contact";
import { CARD, H2, NOTE } from "./styles";

const COMMON = ADMIN_COPY.common;

export type SavedFamilyContact = { staffId: string; name: string; phone: string; email: string; left: boolean };

type Field = "staff" | "phone" | "email";

export default function FamilyContactCard({
  school,
  saved,
  people,
  copy,
}: {
  school: string;
  saved: SavedFamilyContact | null;
  people: { id: string; name: string }[];
  copy: SettingsCopy;
}) {
  const words = copy.familyContact;
  const [staffId, setStaffId] = useState(saved && !saved.left ? saved.staffId : "");
  const [phone, setPhone] = useState(saved?.phone ?? "");
  const [email, setEmail] = useState(saved?.email ?? "");
  const [invalid, setInvalid] = useState<Field | null>(null);
  const staffRef = useRef<HTMLSelectElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const action = useSetupAction();
  const headingId = useId();

  function refuse(field: Field, error: string) {
    setInvalid(field);
    action.setError(error);
    setTimeout(() => ({ staff: staffRef, phone: phoneRef, email: emailRef })[field].current?.focus(), 0);
  }

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (action.pending) return;
    setInvalid(null);
    // The same check the action makes, so a mistake is shown at once, in place.
    const checked = checkFamilyContact({ staffId, phone, email });
    if (!checked.ok) return refuse(checked.field, words.errors[checked.problem]);
    action.run(
      async () => {
        const result = await saveFamilyContact(school, { staffId, phone, email });
        if (!result.ok && (result.field === "staff" || result.field === "phone" || result.field === "email")) refuse(result.field, result.error);
        return result;
      },
      { doneMessage: COMMON.saved },
    );
  }

  const errorFor = (field: Field) => (invalid === field ? action.error : null);
  return (
    <section aria-labelledby={headingId} className={CARD}>
      <h2 id={headingId} className={H2}>
        {words.heading}
      </h2>
      <p className="mt-2 text-[15px] font-medium text-text">{words.current(saved && !saved.left ? saved.name : null)}</p>
      {saved?.left ? <p className={`mt-1 ${NOTE}`}>{words.left(saved.name)}</p> : null}
      <form noValidate onSubmit={save} className="mt-4 flex flex-1 flex-col gap-4">
        <SelectField
          ref={staffRef}
          id="family-contact-person"
          label={words.person}
          value={staffId}
          onChange={(e) => {
            if (!action.pending) setStaffId(e.target.value);
          }}
          aria-readonly={action.pending || undefined}
          error={errorFor("staff")}
          width={WIDTH.name}
        >
          {staffId === "" ? <option value="">{words.choose}</option> : null}
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
        <TextField
          ref={phoneRef}
          id="family-contact-phone"
          label={words.phone}
          hint={words.phoneHint}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          readOnly={action.pending}
          error={errorFor("phone")}
          width={WIDTH.name}
        />
        <TextField
          ref={emailRef}
          id="family-contact-email"
          label={words.email}
          hint={words.emailHint}
          type="email"
          inputMode="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={action.pending}
          error={errorFor("email")}
          width={WIDTH.name}
        />
        <p className={NOTE}>{words.note}</p>
        <div className="mt-auto pt-2">
          <PrimaryButton type="submit" busy={action.pending}>
            {action.pending ? COMMON.saving : COMMON.save}
          </PrimaryButton>
          <div className="mt-2">
            <FormMessage error={invalid ? null : action.error} done={action.done} />
          </div>
        </div>
      </form>
    </section>
  );
}
