"use client";

/**
 * The signing page's screen (page.tsx): the PDF as it stands on the left,
 * drawn inside Rahat by the same viewer as an uploaded PDF, and on the right
 * where the signing stands, who signs in what order, and what the signed-in
 * person can do now.
 *
 * The signer whose turn it is sees the exact words they agree to, types
 * their name, asks for a code by email and types it in; their photo of their
 * handwritten signature is placed when they keep one and choose it. The
 * issuer sees Complete once everyone has signed, where their tap completes
 * it (or where a completion failed), and Withdraw until it completes. Every
 * rule is the database's and the server's (app/actions/signing.ts); the
 * screen only asks and says what came back, and the page refreshes itself
 * after each step.
 */

import dynamic from "next/dynamic";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { completeSigningByTap, requestCodeToSign, signWithCode, withdrawDocumentSigning } from "@/app/actions/signing";
import Button from "@/components/ui/Button";
import type { SigningView } from "@/lib/documents/signing/signing";
import { COULDNT_REACH, SIGNING_SCREEN_WORDS as w, SIGNING_WORDS, signedAtInWords, signerWho, TYPED_NAME_MAX } from "@/lib/documents/words";
import { TextButton } from "../../admin/ui/buttons";
import { TextField, WIDTH } from "../../admin/ui/fields";

// PDF.js loads only on this page, as on an uploaded PDF's page.
const PdfView = dynamic(() => import("../../workspace/[documentId]/PdfView"), { ssr: false });

const BANNER = "rounded-md px-4 py-3 text-[15px] leading-[1.5]";

export default function SigningScreen({
  school,
  me,
  email,
  view,
  hasImage,
}: {
  school: string;
  me: string;
  email: string | null;
  view: SigningView;
  /** Whether the person keeps a photo of their handwritten signature (My details). */
  hasImage: boolean;
}) {
  const mine = view.signers.find((x) => x.id === view.mySignerId) ?? null;
  const open = view.status === "waiting";
  const iSent = view.sentBy === me;
  const everyoneSigned = view.signers.length > 0 && view.signers.every((x) => x.signedAt !== null);
  // The issuer's tap completes it; it also tries again an end that failed after the last signature.
  const mayComplete = iSent && open && everyoneSigned;
  const mayWithdraw = iSent && (open || view.status === "printing");
  const signing = open && view.myTurn && mine !== null;
  // The next signer in order, for "Their turn".
  const next = open ? (view.signers.find((x) => x.signedAt === null) ?? null) : null;

  const [typedName, setTypedName] = useState(mine?.holderName ?? mine?.name ?? "");
  const [useImage, setUseImage] = useState(hasImage);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const [askingWithdraw, setAskingWithdraw] = useState(false);

  /** Runs one step, one at a time, saying what came back. */
  async function run(step: string, act: () => Promise<{ ok: true } | { ok: false; error: string } | null>, done: () => void) {
    if (busy) return;
    setBusy(step);
    setError(null);
    setNews(null);
    const result = await act().catch(() => null);
    setBusy(null);
    if (result?.ok) done();
    else setError(result ? result.error : COULDNT_REACH);
  }

  const emailCode = () =>
    run(
      "code",
      () => requestCodeToSign(school, { signingId: view.id }),
      () => {
        setCodeSent(true);
        setCode("");
      },
    );

  const sign = () =>
    run(
      "sign",
      async () => {
        const done = await signWithCode(school, { signingId: view.id, code, typedName, useImage: hasImage && useImage });
        if (done.ok) {
          setNews([done.completed ? w.completedNow : w.signed, done.emailNote].filter(Boolean).join(" "));
          // A signature kept, but the end failed: the issuer's tap tries it again.
          if (done.warning) setError(done.warning);
        }
        return done;
      },
      () => {
        setCodeSent(false);
        setCode("");
      },
    );

  const complete = () =>
    run(
      "complete",
      async () => {
        const done = await completeSigningByTap(school, { signingId: view.id });
        // Issued now; a relieving letter may also have gone to its person by email (L13).
        if (done.ok) setNews([w.completed, done.emailNote].filter(Boolean).join(" "));
        return done;
      },
      () => {},
    );

  const withdraw = () =>
    run(
      "withdraw",
      () => withdrawDocumentSigning(school, { signingId: view.id }),
      () => {
        setAskingWithdraw(false);
        setNews(w.withdrawn);
      },
    );

  const placeState = (x: SigningView["signers"][number]) => {
    if (x.signedAt) return w.signedAt(signedAtInWords(x.signedAt));
    if (!open || x.id !== next?.id) return w.notYet;
    return (x.holderId ?? x.userId) === me ? w.yourTurn : w.turn;
  };

  return (
    // A container, so the PDF and the panel split by the room the page has, as on a document's page.
    <div className="@container flex flex-col gap-5">
      {/* A plain link: Next.js 15.5 stalls its Link on long pages (#252). */}
      <a
        href={`/${school}`}
        className="inline-flex w-fit min-h-[44px] items-center gap-2 text-[15px] font-medium text-primary hover:text-primary-hover focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {w.back}
      </a>

      <div className="flex flex-col gap-1">
        <h1 className="text-[26px] font-semibold leading-tight text-text">{view.title}</h1>
        <p className="text-[16px] text-muted">
          {view.number} · {w.status[view.status] ?? view.status}
        </p>
      </div>

      {news ? (
        <p role="status" className={`${BANNER} bg-primary-tint text-text`}>
          {news}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={`${BANNER} bg-error text-on-error`}>
          {error}
        </p>
      ) : null}

      <div className="grid gap-6 @min-[60rem]:grid-cols-[minmax(0,1fr)_22rem] @min-[70rem]:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0">
          {view.latestPath ? (
            // A new signature is new bytes: the viewer starts again on them.
            <PdfView key={view.latestPath} url={`/api/signing/${view.id}/pdf?v=${encodeURIComponent(view.latestPath.split("/").pop() ?? "")}`} name={view.title} />
          ) : (
            <p className={`${BANNER} bg-surface text-text`}>{w.status.printing}</p>
          )}
        </div>

        <aside aria-label={w.signers} className="flex flex-col gap-5 self-start rounded-md border border-border bg-sheet p-5">
          <div className="flex flex-col gap-1">
            {view.sentByName ? <p className="text-[15px] text-muted">{w.sentBy(view.sentByName, signedAtInWords(view.sentAt))}</p> : null}
            {view.status === "complete" ? <p className="text-[15px] font-medium text-text">{w.issuedLine(view.number)}</p> : null}
            {view.latestPath ? (
              <a href={`/api/signing/${view.id}/pdf?download=1`} className="w-fit text-[15px] font-medium text-primary underline underline-offset-4">
                {w.download}
              </a>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-[18px] font-semibold text-text">{w.signers}</h2>
            <ol className="flex flex-col gap-2">
              {view.signers.map((x) => (
                <li key={x.id} className="flex flex-col rounded-md bg-surface px-3 py-2 text-[15px] leading-[1.45]">
                  <span className="font-medium text-text">
                    {x.position}. {x.role}
                    {signerWho(x, me) ? ` · ${signerWho(x, me)}` : ""}
                  </span>
                  <span className={x.signedAt ? "text-text" : "text-muted"}>{placeState(x)}</span>
                </li>
              ))}
            </ol>
          </div>

          {signing && mine ? (
            <div className="flex flex-col gap-4 border-t border-border pt-4">
              <h2 className="text-[18px] font-semibold text-text">{w.yourSignature}</h2>
              <div className="flex flex-col gap-1">
                <p className="text-[14px] text-muted">{w.agreeIntro}</p>
                <blockquote className="rounded-md bg-surface px-3 py-2 text-[15px] leading-[1.5] text-text">
                  {SIGNING_WORDS.agreed(view.number, view.title, mine.role)}
                </blockquote>
              </div>
              <TextField
                id="signing-typed-name"
                label={w.typedName}
                hint={w.typedNameHint}
                value={typedName}
                maxLength={TYPED_NAME_MAX}
                autoComplete="name"
                onChange={(e) => {
                  setTypedName(e.target.value);
                  setError(null);
                }}
                width={WIDTH.wide}
                disabled={busy !== null}
              />
              {hasImage ? (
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
                    <span className="mt-0.5 block text-[14px] text-muted">{w.usePhotoHint}</span>
                  </span>
                </label>
              ) : null}

              {codeSent ? (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sign();
                  }}
                >
                  {email ? <p className="text-[14px] leading-[1.5] text-muted">{w.codeSent(email)}</p> : null}
                  <TextField
                    id="signing-code"
                    label={w.code}
                    value={code}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={7}
                    onChange={(e) => {
                      setCode(e.target.value);
                      setError(null);
                    }}
                    width={WIDTH.short}
                    disabled={busy !== null}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" busy={busy === "sign"} disabled={typedName.trim() === "" || code.trim() === ""}>
                      {w.sign}
                    </Button>
                    <TextButton type="button" busy={busy === "code"} onClick={() => void emailCode()}>
                      {w.emailAgain}
                    </TextButton>
                  </div>
                </form>
              ) : (
                <div>
                  <Button type="button" busy={busy === "code"} disabled={typedName.trim() === ""} onClick={() => void emailCode()}>
                    {w.emailCode}
                  </Button>
                </div>
              )}
            </div>
          ) : null}

          {mayComplete ? (
            <div className="flex flex-col gap-2 border-t border-border pt-4">
              <p className="text-[14px] leading-[1.5] text-muted">{w.completeHint}</p>
              <div>
                <Button type="button" busy={busy === "complete"} onClick={() => void complete()}>
                  {w.complete}
                </Button>
              </div>
            </div>
          ) : null}

          {mayWithdraw ? (
            askingWithdraw ? (
              <div className="flex flex-col gap-3 rounded-md bg-primary-tint px-4 py-3">
                <p className="text-[15px] leading-[1.5] text-text">{w.withdrawSure}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" busy={busy === "withdraw"} onClick={() => void withdraw()}>
                    {w.withdrawYes}
                  </Button>
                  <TextButton type="button" onClick={() => setAskingWithdraw(false)} disabled={busy !== null}>
                    {w.cancel}
                  </TextButton>
                </div>
              </div>
            ) : (
              <div className="border-t border-border pt-4">
                <TextButton type="button" onClick={() => setAskingWithdraw(true)} disabled={busy !== null}>
                  {w.withdraw}
                </TextButton>
              </div>
            )
          ) : null}
        </aside>
      </div>
    </div>
  );
}
