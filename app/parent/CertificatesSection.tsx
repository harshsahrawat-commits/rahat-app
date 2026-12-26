"use client";

/**
 * "Ask for a certificate" on a child's page for parents (the office plan's
 * A3; docs/documents.md, "A certificate a family asks for"): "Request
 * certificate" with one of the school's certificates, or a name the parent
 * writes, and what it is for; then each request with where it has got to and
 * "Take back" until the school answers it. An issued one is downloaded under
 * Documents, above. It stays for a child who has left while the family reads
 * the page, since a character certificate is often wanted then.
 *
 * It loads on its own, as every section of the page does, and reads again
 * after an asking or a taking back. Each asking carries its own key, so a
 * second press of the same form asks once; changing the form starts a new
 * key, so a changed request is never answered with the first one.
 */

import { useCallback, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton, TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { looksLikeTransferCertificate } from "@/lib/admissions/leaving";
import { istDayOf } from "@/lib/admissions/status-view";
import {
  CERTIFICATE_NAME_MAX,
  CERTIFICATE_PURPOSE_MAX,
  FAMILY_CERTIFICATE_WORDS as W,
  isOpenRequest,
  requestStateWords,
  type FamilyCertificateRequest,
} from "@/lib/documents/family-certificates";
import { PROSE } from "@/lib/page-frame";
import { dayInWords } from "@/lib/school/dates";
import { PARENT_COPY } from "./copy";
import { askForCertificate, fetchChildCertificates, takeBackCertificate } from "./parent-api";
import { useReadAgain } from "./use-read-again";

const H2 = "font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight";
/** The choice that opens the box to write a name; never a certificate's name, which cannot be this long. */
const ANOTHER = "another".padEnd(CERTIFICATE_NAME_MAX + 1, "-");

export default function CertificatesSection({ studentId, childName, left }: { studentId: string; childName: string; left: boolean }) {
  const read = useCallback(() => fetchChildCertificates(studentId), [studentId]);
  const [result, readAgain] = useReadAgain(read);
  const reread = () => void readAgain();

  return (
    <section id="certificates" aria-labelledby="certificates-heading" className="scroll-mt-6">
      <h2 id="certificates-heading" className={H2}>
        {W.heading}
      </h2>
      {result === null ? (
        <p role="status" aria-live="polite" className="mt-5 text-muted text-[18px]">
          {PARENT_COPY.loading}
        </p>
      ) : !result.ok ? (
        <p className="mt-5 text-muted text-[18px] leading-[1.6]">{result.error}</p>
      ) : (
        <>
          <p className={`mt-2 text-muted text-[15px] leading-[1.55] ${PROSE}`}>
            {W.intro(childName)}
            {left ? null : ` ${W.transfer}`}
          </p>
          <AskForm studentId={studentId} left={left} certificates={result.value.certificates} onChanged={reread} />
          {result.value.requests.length > 0 ? (
            <ul className="mt-6 divide-y divide-border border-y border-border">
              {result.value.requests.map((r) => (
                <li key={r.id} className="py-4">
                  <Asked studentId={studentId} request={r} onChanged={reread} />
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}

function Asked({ studentId, request: r, onChanged }: { studentId: string; request: FamilyCertificateRequest; onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const askedOn = istDayOf(r.askedAt);

  async function takeBack() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const done = await takeBackCertificate(studentId, r.id);
    setBusy(false);
    setAsking(false);
    if (!done.ok) setError(done.error);
    // Read again after a refusal too: the school may have answered it since the page opened.
    onChanged();
  }

  return (
    <div className="flex flex-col gap-1">
      <p className="text-[18px] leading-[1.5] text-text">{r.certificate}</p>
      <p className={`text-[15px] leading-[1.5] text-text ${PROSE}`}>{requestStateWords(r)}</p>
      {r.reply ? <p className={`text-[15px] leading-[1.5] text-text ${PROSE}`}>{W.reason(r.reply)}</p> : null}
      <p className={`text-[15px] leading-[1.5] text-muted ${PROSE}`}>{W.for(r.purpose)}</p>
      <p className={`text-[15px] leading-[1.5] text-muted ${PROSE}`}>{W.askedBy(r.askedByName, dayInWords(askedOn) ?? askedOn)}</p>
      {!isOpenRequest(r) ? null : asking ? (
        <div className="mt-2 flex max-w-[44rem] flex-col gap-3 rounded-md border border-edge bg-bg p-4">
          <p className="text-[15px] leading-[1.5] text-text">{W.takeBackSure(r.certificate)}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" busy={busy} onClick={() => void takeBack()}>
              {busy ? W.takingBack : W.takeBack}
            </PrimaryButton>
            <TextButton type="button" onClick={() => setAsking(false)}>
              {W.keep}
            </TextButton>
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <SecondaryButton type="button" aria-label={W.takeBackAria(r.certificate)} onClick={() => setAsking(true)}>
            {W.takeBack}
          </SecondaryButton>
        </div>
      )}
      <FormMessage error={error} />
    </div>
  );
}

function AskForm({ studentId, left, certificates, onChanged }: { studentId: string; left: boolean; certificates: string[]; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState("");
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field: string | null } | null>(null);
  const key = useRef<string | null>(null);

  // A school with no certificates of its own in Rahat: the family writes the name.
  const writes = certificates.length === 0 || choice === ANOTHER;
  const certificate = writes ? name : choice;
  const at = (field: string) => (error?.field === field ? error.text : null);
  const changed = () => {
    key.current = null;
    setError(null);
  };
  const clear = () => {
    changed();
    setOpen(false);
    setChoice("");
    setName("");
    setPurpose("");
  };

  async function ask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    // The server's own refusal names Leaving the school, which goes once a child has left.
    if (left && looksLikeTransferCertificate(certificate)) {
      setError({ text: W.errors.transferLeft, field: "certificate" });
      return;
    }
    setBusy(true);
    setError(null);
    key.current ??= crypto.randomUUID();
    const done = await askForCertificate(studentId, { requestKey: key.current, certificate, purpose });
    setBusy(false);
    if (done.ok) {
      clear();
      onChanged();
      return;
    }
    setError({ text: done.error, field: done.field });
    // The other parent asked for it first: show that request under the form.
    if (done.stale) onChanged();
  }

  if (!open) {
    return (
      <div className="mt-4">
        <SecondaryButton type="button" onClick={() => setOpen(true)}>
          {W.ask}
        </SecondaryButton>
      </div>
    );
  }
  return (
    <form noValidate onSubmit={(e) => void ask(e)} className="mt-4 flex max-w-[44rem] flex-col gap-4 rounded-md border border-edge bg-bg p-4">
      {certificates.length > 0 ? (
        <SelectField
          id="certificate-choice"
          label={W.certificate}
          value={choice}
          disabled={busy}
          error={writes ? null : at("certificate")}
          width={WIDTH.wide}
          onChange={(e) => {
            setChoice(e.target.value);
            changed();
          }}
        >
          <option value="">{W.choose}</option>
          {certificates.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={ANOTHER}>{W.another}</option>
        </SelectField>
      ) : null}
      {writes ? (
        <TextField
          id="certificate-name"
          label={W.name}
          hint={W.nameHint}
          value={name}
          maxLength={CERTIFICATE_NAME_MAX}
          error={at("certificate")}
          readOnly={busy}
          width={WIDTH.wide}
          onChange={(e) => {
            setName(e.target.value);
            changed();
          }}
        />
      ) : null}
      <TextField
        id="certificate-purpose"
        label={W.purpose}
        hint={W.purposeHint}
        value={purpose}
        maxLength={CERTIFICATE_PURPOSE_MAX}
        error={at("purpose")}
        readOnly={busy}
        width={WIDTH.wide}
        onChange={(e) => {
          setPurpose(e.target.value);
          changed();
        }}
      />
      <p className="text-[15px] leading-[1.5] text-text">{W.sure}</p>
      <FormMessage error={error && !error.field ? error.text : null} />
      <div className="flex flex-wrap items-center gap-3">
        <PrimaryButton type="submit" busy={busy} disabled={certificate.trim() === "" || purpose.trim() === ""}>
          {busy ? W.sending : W.send}
        </PrimaryButton>
        <TextButton type="button" onClick={clear}>
          {W.cancel}
        </TextButton>
      </div>
    </form>
  );
}
