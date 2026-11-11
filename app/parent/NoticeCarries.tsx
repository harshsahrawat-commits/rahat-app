"use client";

/**
 * What a notice carries for the family, on its page (the signing tail's S4b;
 * docs/documents-plan.md, "Signing" and "Parents", decisions 9, 11 and 17):
 * the issued document, to read and download as the school printed it, and,
 * where the school asks each family to sign it, a signing card for each child
 * it reached.
 *
 * THE SIGNING CARD, the DocuSign way: the parent chooses "I give consent" or
 * "I do not give consent" (an answer, never a decline: either signs the
 * form), sees the exact words they agree to, types their name, asks Rahat to
 * email a six-digit code to the address they sign in with, and signs with it.
 * A form that asks for two signatures is signed twice from the family's one
 * account, one parent after the other. Once signed, the card says when and
 * offers the family's signed copy. If every signature is in but Rahat couldn't
 * finish the copy, Finish tries that step again.
 *
 * Everything goes through the parent endpoints (./parent-api.ts), like every
 * other parent page; the server does the signing (lib/documents/signing/
 * family.ts). After each step the page reads the notice again, so it always
 * says where the form stands.
 */

import { useState } from "react";
import { ChoiceGroup, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { signState, type FamilyCarry } from "@/lib/documents/signing/family-items";
import { FAMILY_SIGNING_SCREEN_WORDS as w, FAMILY_SIGNING_WORDS } from "@/lib/documents/words";
import { sentInWords } from "@/lib/notices/compose";
import type { FamilyNotice } from "@/lib/notices/parent-items";
import { PROSE } from "@/lib/page-frame";
import { askSigningCode, finishForm, noticeDocumentHref, signForm, signedCopyHref } from "./parent-api";

const PRESS =
  "inline-flex shrink-0 items-center justify-center min-h-[44px] px-5 rounded-md bg-primary text-on-primary text-[15px] font-medium hover:bg-primary-hover cursor-pointer disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const QUIET_PRESS =
  "inline-flex shrink-0 items-center justify-center min-h-[44px] px-5 rounded-md border border-edge bg-sheet text-text text-[15px] font-medium hover:bg-text/[0.04] cursor-pointer disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const LINK = "inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";
const FRAME = `mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-4 ${PROSE}`;
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.25]";

/** The day of an ISO time in India, in words: "12 November 2026". */
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/** Whether a notice asks the family for something its Done waits on: a signature, or (S6) a file. */
export const asksOfFamily = (carries: readonly FamilyCarry[]) => carries.some((c) => c.sign !== null || c.asksFile !== null);

export default function NoticeCarries({
  notice,
  carries,
  onChange,
}: {
  notice: FamilyNotice;
  carries: readonly FamilyCarry[];
  /** Read the notice again after a step. */
  onChange: () => Promise<void>;
}) {
  const withDocument = carries.find((c) => c.document !== null);
  const signing = carries.filter((c) => c.sign !== null);
  const nameOf = (id: string) => notice.children.find((c) => c.id === id)?.name ?? null;
  return (
    <>
      {withDocument?.document ? (
        <section aria-labelledby="notice-document" className={FRAME}>
          <h2 id="notice-document" className={H2}>
            {w.documentHeading}
          </h2>
          <div>
            <p className="text-[18px] leading-[1.4] text-text">{withDocument.document.title}</p>
            <p className="mt-1 text-[15px] text-muted tabular-nums">
              {withDocument.document.number} · {w.documentHint}
            </p>
          </div>
          <a href={noticeDocumentHref(notice.id, withDocument.studentId)} className={LINK}>
            {w.download}
          </a>
        </section>
      ) : null}
      {signing.map((c) => (
        <SignCard
          key={c.studentId}
          notice={notice}
          carry={c}
          childName={nameOf(c.studentId)}
          showChild={signing.length > 1}
          onChange={onChange}
        />
      ))}
    </>
  );
}

function SignCard({
  notice,
  carry,
  childName,
  showChild,
  onChange,
}: {
  notice: FamilyNotice;
  carry: FamilyCarry;
  childName: string | null;
  showChild: boolean;
  onChange: () => Promise<void>;
}) {
  const sign = carry.sign!;
  const state = signState(carry, notice.withdrawnAt !== null);
  const headingId = `sign-${carry.studentId}`;
  const [answer, setAnswer] = useState<"" | "consent" | "no_consent">("");
  const [typedName, setTypedName] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<{ email: string | null } | null>(null);
  const [busy, setBusy] = useState<"code" | "sign" | "finish" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);

  if (state === null || state === "closed") return null;

  const heading = (
    <h2 id={headingId} className={H2}>
      {w.signHeading(showChild ? childName : null)}
    </h2>
  );

  if (state === "complete") {
    return (
      <section aria-labelledby={headingId} className={FRAME}>
        {heading}
        <p className="text-[18px] leading-[1.5] text-text">{w.signedOn(dayOf(sign.completedAt!))}</p>
        {sign.copyId ? (
          <a href={signedCopyHref(carry.studentId, sign.copyId)} className={LINK}>
            {w.downloadCopy}
          </a>
        ) : null}
      </section>
    );
  }

  if (state === "finishing") {
    async function finish() {
      setBusy("finish");
      setError(null);
      const done = await finishForm(notice.id, carry.studentId);
      if (!done.ok) {
        setError(done.error);
        setBusy(null);
        return;
      }
      await onChange();
      setBusy(null);
    }
    return (
      <section aria-labelledby={headingId} className={FRAME}>
        {heading}
        <p className="text-[15px] leading-[1.5] text-muted">{w.finishHint}</p>
        <button type="button" disabled={busy !== null} onClick={() => void finish()} className={PRESS}>
          {busy === "finish" ? w.finishing : w.finish}
        </button>
        {error ? (
          <p role="alert" className="text-[15px] leading-[1.5] text-primary-hover">
            {error}
          </p>
        ) : null}
      </section>
    );
  }

  const answerWords = answer ? FAMILY_SIGNING_WORDS.answers[answer]! : null;
  const doc = carry.document;

  async function askCode() {
    setBusy("code");
    setError(null);
    setNews(null);
    const sent = await askSigningCode(notice.id, carry.studentId);
    if (!sent.ok) setError(sent.error);
    else setSentTo(sent.value);
    setBusy(null);
  }

  async function signNow() {
    if (!answer) return setError(FAMILY_SIGNING_WORDS.errors.answer);
    setBusy("sign");
    setError(null);
    setNews(null);
    const signed = await signForm(notice.id, { studentId: carry.studentId, answer, typedName, code, useImage: false });
    if (!signed.ok) {
      setError(signed.error);
      setBusy(null);
      return;
    }
    // The second parent starts afresh: their own answer, name and code.
    setAnswer("");
    setTypedName("");
    setCode("");
    setSentTo(null);
    if (signed.value.warning) setError(signed.value.warning);
    else if (!signed.value.completed) setNews(w.firstDone);
    await onChange();
    setBusy(null);
  }

  return (
    <section aria-labelledby={headingId} className={FRAME}>
      {heading}
      <p className="text-[15px] leading-[1.5] text-muted">{w.signHint}</p>
      {sign.needed === 2 ? (
        <p className="text-[15px] leading-[1.5] text-text">
          {w.twoSignatures} <span className="font-medium">{w.signatureOf(sign.done + 1, sign.needed)}.</span>
        </p>
      ) : null}
      {news ? (
        <p role="status" className="text-[15px] leading-[1.5] text-text">
          {news}
        </p>
      ) : null}

      <ChoiceGroup
        name={`answer-${carry.studentId}`}
        legend={w.answer}
        hint={w.answerHint}
        options={w.answers}
        value={answer}
        onChange={(v) => setAnswer(v === "consent" || v === "no_consent" ? v : "")}
        readOnly={busy !== null}
      />

      {answerWords && doc ? (
        <div className="space-y-1">
          <p className="text-[15px] leading-[1.5] text-muted">{w.agreeIntro}</p>
          <p className="text-[16px] leading-[1.55] text-text">
            {FAMILY_SIGNING_WORDS.agreed(doc.number, doc.title, childName ?? "", answerWords)}
          </p>
        </div>
      ) : null}

      <TextField
        id={`typed-${carry.studentId}`}
        label={w.typedName}
        hint={w.typedNameHint}
        value={typedName}
        onChange={(e) => setTypedName(e.target.value)}
        maxLength={100}
        autoComplete="name"
        readOnly={busy !== null}
        width={WIDTH.name}
      />

      <div className="space-y-3">
        <button type="button" disabled={busy !== null} onClick={() => void askCode()} className={QUIET_PRESS}>
          {busy === "code" ? w.sending : sentTo ? w.emailAgain : w.emailCode}
        </button>
        {sentTo ? (
          <p role="status" className="text-[15px] leading-[1.5] text-text">
            {w.codeSent(sentTo.email)}
          </p>
        ) : null}
      </div>

      {sentTo ? (
        <>
          <TextField
            id={`code-${carry.studentId}`}
            label={w.code}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={9}
            readOnly={busy !== null}
            width={WIDTH.short}
          />
          <button type="button" disabled={busy !== null} onClick={() => void signNow()} className={PRESS}>
            {busy === "sign" ? w.signing : w.sign}
          </button>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="text-[15px] leading-[1.5] text-primary-hover">
          {error}
        </p>
      ) : null}
    </section>
  );
}
