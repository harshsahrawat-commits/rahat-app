"use client";

/**
 * "My details" (#225): the person's name and phone (staff) and their sign-in
 * email (a code to the new address, then it changes; a parent's only shows,
 * because the school's office keeps it, audit F-011, unless they are also a
 * driver or a marshal, who changes it as other staff do). Rahat is light only
 * (the owner, 7 October 2026), so there is no light-or-dark choice. Used by /[school]/me and /parent/me; the server actions in
 * app/actions/my-details.ts re-check who is asking and write through their
 * own session.
 */

import { useEffect, useId, useState, useTransition } from "react";
import { confirmEmailChange, parentSideSignIn, requestEmailChange, updateMyDetails } from "@/app/actions/my-details";
import { PrimaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { MY_DETAILS_COPY as COPY } from "./my-details-copy";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2]";

export default function MyDetailsForm({
  staff,
  email,
}: {
  /** A member of staff's own name and phone; null on the parent side, where the school keeps them. */
  staff: { name: string; phone: string | null } | null;
  /**
   * The address they sign in with; null for a phone sign-in. Left out on the
   * parent side, whose pages read nothing themselves: the form asks for it.
   */
  email?: string | null;
}) {
  return (
    <div className="mt-8 grid gap-10 xl:grid-cols-2 xl:gap-16">
      {staff ? <YouPart staff={staff} /> : <p className="max-w-[60ch] text-[15px] text-muted">{COPY.you.parentNote}</p>}
      <EmailPart email={email} isStaff={staff !== null} />
    </div>
  );
}

function YouPart({ staff }: { staff: { name: string; phone: string | null } }) {
  const [name, setName] = useState(staff.name);
  const [phone, setPhone] = useState(staff.phone ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<{ text: string; field: string | null } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const idBase = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setDone(null);
    start(async () => {
      const result = await updateMyDetails({ name, phone });
      if (result.ok) setDone(COPY.you.saved);
      else setError({ text: result.error, field: result.field ?? null });
    });
  }

  return (
    <section aria-labelledby={`${idBase}-you`} className="min-w-0">
      <h2 id={`${idBase}-you`} className={H2}>
        {COPY.you.heading}
      </h2>
      <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-4">
        <TextField
          id={`${idBase}-name`}
          label={COPY.you.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          readOnly={pending}
          autoComplete="name"
          error={error?.field === "name" ? error.text : null}
          width={WIDTH.wide}
        />
        <TextField
          id={`${idBase}-phone`}
          type="tel"
          inputMode="tel"
          label={COPY.you.phone}
          hint={COPY.you.phoneHint}
          optional={COPY.you.optional}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          readOnly={pending}
          autoComplete="tel"
          error={error?.field === "value" ? error.text : null}
          width={WIDTH.name}
        />
        <div>
          <PrimaryButton type="submit" busy={pending}>
            {pending ? COPY.you.saving : COPY.you.save}
          </PrimaryButton>
        </div>
        <FormMessage error={error && !error.field ? error.text : null} done={done} />
      </form>
    </section>
  );
}

/**
 * The sign-in email. A member of staff changes their own; a parent's is the
 * school office's to change (audit F-011), so the parent side only shows it,
 * except to a driver or a marshal, whose one My details it is.
 */
function EmailPart({ email, isStaff }: { email: string | null | undefined; isStaff: boolean }) {
  const [step, setStep] = useState<"idle" | "asking" | "code">("idle");
  const [newEmail, setNewEmail] = useState("");
  const [code, setCode] = useState("");
  const [current, setCurrent] = useState<string | null | undefined>(email);
  const [canChange, setCanChange] = useState(isStaff);
  // Whose the address is to change couldn't be read: say that, and name nobody.
  const [unread, setUnread] = useState<string | null>(null);

  useEffect(() => {
    if (email !== undefined) return;
    let live = true;
    void parentSideSignIn().then((found) => {
      if (!live) return;
      setCurrent(found.email);
      setCanChange(found.mayChange);
      setUnread(found.error ?? null);
    });
    return () => {
      live = false;
    };
  }, [email]);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const idBase = useId();

  function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    start(async () => {
      const result = await requestEmailChange(newEmail);
      if (result.ok) setStep("code");
      else setError(result.error);
    });
  }

  function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    start(async () => {
      const result = await confirmEmailChange(newEmail, code);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const typed = newEmail.trim().toLowerCase();
      setCurrent(typed);
      setDone(COPY.email.changed(typed, result.told === true));
      setStep("idle");
      setNewEmail("");
      setCode("");
    });
  }

  return (
    <section aria-labelledby={`${idBase}-email`} className="min-w-0">
      <h2 id={`${idBase}-email`} className={H2}>
        {COPY.email.heading}
      </h2>
      <p className="mt-3 text-[15px] text-text">
        {current === undefined ? COPY.email.loading : current ? COPY.email.current(current) : COPY.email.none}
      </p>
      <div className="mt-2">
        <FormMessage error={unread} done={done} />
      </div>
      {!canChange ? (
        current === undefined || unread ? null : <p className="mt-3 max-w-[60ch] text-[15px] text-muted">{COPY.email.officeKeeps}</p>
      ) : step === "idle" ? (
        <div className="mt-3">
          <TextButton type="button" onClick={() => setStep("asking")}>
            {COPY.email.change}
          </TextButton>
        </div>
      ) : step === "asking" ? (
        <form noValidate onSubmit={send} className="mt-4 flex flex-col gap-3">
          <TextField
            id={`${idBase}-new`}
            type="email"
            inputMode="email"
            label={COPY.email.newEmail}
            hint={COPY.email.newEmailHint}
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            readOnly={pending}
            autoComplete="email"
            error={error}
            width={WIDTH.wide}
          />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={pending}>
              {pending ? COPY.email.sending : COPY.email.send}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setStep("idle")}>
              {COPY.email.cancel}
            </TextButton>
          </div>
        </form>
      ) : (
        <form noValidate onSubmit={confirm} className="mt-4 flex flex-col gap-3">
          <p className="max-w-[60ch] text-[15px] text-text">{COPY.email.sent(newEmail.trim().toLowerCase())}</p>
          <TextField
            id={`${idBase}-code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            label={COPY.email.code}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            readOnly={pending}
            error={error}
            width={WIDTH.short}
          />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={pending}>
              {pending ? COPY.email.confirming : COPY.email.confirm}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setStep("idle")}>
              {COPY.email.cancel}
            </TextButton>
          </div>
        </form>
      )}
    </section>
  );
}
