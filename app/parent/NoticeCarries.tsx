"use client";

/**
 * What a notice carries for the family, on its page (the signing tail's S4b;
 * docs/documents.md, section 4, "Signing" and "What a notice carries"):
 * the issued document, to read and download as the school printed it, and,
 * where the school asks each family to sign it, a signing card for each child
 * it reached.
 *
 * THE SIGNING CARD, the DocuSign way: the parent chooses "I give consent" or
 * "I do not give consent" (an answer, never a decline: either signs the
 * form), sees the exact words they agree to, types their name, asks Rahat to
 * email a six-digit code (to the family's contact email when set, else the
 * address they sign in with; the families plan, reading 5), and signs with it.
 * A form that asks for two signatures is signed twice from the family's one
 * account, one parent after the other. A parent who keeps a photo of their
 * signature under My details (S6) can place it, with the time printed under
 * it; on a two-signature form it starts unticked, since the account's photo
 * belongs on its holder's own signature only. Once signed, the card says when and
 * offers the family's signed copy. If every signature is in but Rahat couldn't
 * finish the copy, Finish tries that step again.
 *
 * THE UPLOAD CARD (S6): where the notice names a file the school asks for,
 * a card for each child it reached says what to send, takes a photo (JPEG or
 * PNG) or a PDF of up to 10 MB straight to where files come up through a
 * one-time upload address (a plain PUT, so the page holds no Supabase client),
 * and gives it to the notice, when the server checks it and keeps it in the
 * parent's own folder; then it says when, offers the
 * upload back, and takes a different one, the newest counting.
 *
 * Everything goes through the parent endpoints (./parent-api.ts), like every
 * other parent page; the server does the signing (lib/documents/signing/
 * family.ts). After each step the page reads the notice again, so it always
 * says where the form stands.
 */

import { useId, useState } from "react";
import { ChoiceGroup, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { FAMILY_FILE_ACCEPT, familyFileProblem, familyFileTypeOf } from "@/lib/documents/signing/family-file-rules";
import { signState, type FamilyCarry } from "@/lib/documents/signing/family-items";
import { FAMILY_FILE_WORDS as fw, FAMILY_SIGNING_SCREEN_WORDS as w, FAMILY_SIGNING_WORDS } from "@/lib/documents/words";
import { sentInWords } from "@/lib/notices/compose";
import type { FamilyNotice } from "@/lib/notices/parent-items";
import { PROSE } from "@/lib/page-frame";
import {
  askFileLink,
  askSigningCode,
  familyUploadHref,
  finishForm,
  giveFile,
  noticeDocumentHref,
  sendFileBytes,
  signForm,
  signedCopyHref,
  UNREACHABLE,
} from "./parent-api";

const PRESS =
  "inline-flex shrink-0 items-center justify-center min-h-[44px] px-5 rounded-md bg-primary text-on-primary text-[15px] font-medium hover:bg-primary-hover cursor-pointer disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const QUIET_PRESS =
  "inline-flex shrink-0 items-center justify-center min-h-[44px] px-5 rounded-md border border-edge bg-sheet text-text text-[15px] font-medium hover:bg-text/[0.04] cursor-pointer disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
const LINK = "inline-flex min-h-[44px] items-center text-[16px] text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary";
const FRAME = `mt-10 rounded-md border border-border bg-surface p-5 sm:p-6 space-y-4 ${PROSE}`;
const H2 = "font-heading font-semibold text-text text-[22px] leading-[1.25]";

/** The day of an ISO time in India, in words: "12 November 2026". */
const dayOf = (iso: string) => sentInWords(iso).replace(/ at .*$/, "");

/** What a notice asks of the family that its Done waits on: a signature, a file (S6), both, or nothing. */
export function asksOfFamily(carries: readonly FamilyCarry[]): "sign" | "file" | "both" | null {
  const sign = carries.some((c) => c.sign !== null);
  const file = carries.some((c) => c.asksFile !== null);
  return sign && file ? "both" : sign ? "sign" : file ? "file" : null;
}

export default function NoticeCarries({
  notice,
  carries,
  photo,
  onChange,
}: {
  notice: FamilyNotice;
  carries: readonly FamilyCarry[];
  /** Whether the parent keeps a photo of their signature at the notice's school (My details). */
  photo: boolean;
  /** Read the notice again after a step. */
  onChange: () => Promise<void>;
}) {
  const withDocument = carries.find((c) => c.document !== null);
  const signing = carries.filter((c) => c.sign !== null);
  const asking = carries.filter((c) => c.asksFile !== null);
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
          photo={photo}
          onChange={onChange}
        />
      ))}
      {asking.map((c) => (
        <FileCard
          key={`file-${c.studentId}`}
          notice={notice}
          carry={c}
          childName={nameOf(c.studentId)}
          showChild={asking.length > 1}
          onChange={onChange}
        />
      ))}
    </>
  );
}

function FileCard({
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
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const given = carry.fileGivenAt;
  // A withdrawn notice, or one its sender closed after its deadline, takes no
  // file; one the family already answered keeps its upload to download.
  const shut = notice.withdrawnAt !== null || notice.closedAt !== null;
  if (shut && !given) return null;
  const open = !shut;

  async function send(file: File) {
    const type = familyFileTypeOf(file);
    const problem = familyFileProblem(type, file.size);
    if (problem) {
      setError(fw.errors[problem]);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const link = await askFileLink(notice.id, { studentId: carry.studentId, type: type!, size: file.size });
      if (!link.ok) {
        setError(link.error);
        return;
      }
      const sent = await sendFileBytes(link.value.url, file, type!);
      if (!sent.ok) {
        setError(sent.error);
        return;
      }
      const done = await giveFile(notice.id, { studentId: carry.studentId, fileId: link.value.fileId, type: type!, name: file.name });
      if (!done.ok) {
        setError(done.error);
        return;
      }
      await onChange();
    } catch {
      setError(UNREACHABLE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-heading`} className={FRAME}>
      <h2 id={`${id}-heading`} className={H2}>
        {fw.heading(showChild ? childName : null)}
      </h2>
      <div>
        <p className="text-[15px] text-muted">{fw.asks}</p>
        <p className="mt-1 text-[18px] leading-[1.4] text-text">{carry.asksFile}</p>
      </div>
      {given ? (
        <>
          <p className="text-[18px] leading-[1.5] text-text">{fw.uploadedOn(dayOf(given))}</p>
          <a href={familyUploadHref(notice.id, carry.studentId)} className={LINK}>
            {fw.download}
          </a>
        </>
      ) : (
        <p className="text-[15px] leading-[1.5] text-muted">{fw.hint}</p>
      )}
      {open ? (
        <div className="space-y-2">
          {given ? <p className="text-[15px] leading-[1.5] text-muted">{fw.againHint}</p> : null}
          <label htmlFor={`${id}-file`} aria-disabled={busy || undefined} className={`${given ? QUIET_PRESS : PRESS} aria-disabled:cursor-wait aria-disabled:opacity-70`}>
            {busy ? fw.uploading : given ? fw.again : fw.upload}
            <input
              id={`${id}-file`}
              type="file"
              accept={FAMILY_FILE_ACCEPT}
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void send(file);
              }}
            />
          </label>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-[15px] leading-[1.5] text-primary-hover">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function SignCard({
  notice,
  carry,
  childName,
  showChild,
  photo,
  onChange,
}: {
  notice: FamilyNotice;
  carry: FamilyCarry;
  childName: string | null;
  showChild: boolean;
  photo: boolean;
  onChange: () => Promise<void>;
}) {
  const sign = carry.sign!;
  // One family account gives both signatures of a two-signature form, so the
  // photo starts unticked there: it belongs on the signed-in parent's own only.
  const photoFirst = sign.needed === 1;
  const state = signState(carry, notice.withdrawnAt !== null, notice.closedAt !== null);
  const headingId = `sign-${carry.studentId}`;
  const [answer, setAnswer] = useState<"" | "consent" | "no_consent">("");
  const [typedName, setTypedName] = useState("");
  const [useImage, setUseImage] = useState(photoFirst);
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

  if (state === "paper") {
    // The family signed the printed slip in ink and the school recorded it (should-have a80): nothing to sign here.
    const paper = sign.paper!;
    return (
      <section aria-labelledby={headingId} className={FRAME}>
        {heading}
        <p className="text-[18px] leading-[1.5] text-text">{w.signedOnPaper(dayOf(paper.at), FAMILY_SIGNING_WORDS.answers[paper.answer] ?? paper.answer)}</p>
        <p className="text-[15px] leading-[1.5] text-muted">{w.paperHint}</p>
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
    const signed = await signForm(notice.id, { studentId: carry.studentId, answer, typedName, code, useImage: photo && useImage });
    if (!signed.ok) {
      setError(signed.error);
      setBusy(null);
      return;
    }
    // The second parent starts afresh: their own answer, name and code.
    setAnswer("");
    setTypedName("");
    setUseImage(photoFirst);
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
      {photo ? (
        <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1 text-[15px] leading-[1.45] text-text">
          <input
            type="checkbox"
            checked={useImage}
            onChange={(e) => setUseImage(e.target.checked)}
            disabled={busy !== null}
            className="mt-0.5 h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
          />
          <span className="min-w-0">
            {w.usePhoto}
            <span className="mt-0.5 block text-[14px] text-muted">{sign.needed === 2 ? w.usePhotoOwn : w.usePhotoHint}</span>
          </span>
        </label>
      ) : null}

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
