"use client";

/**
 * Issue this card, or Send back (the documents' core, pull request 11, part
 * b, second half; the owner's answer 2a of 3 November 2026): whoever issues
 * the school's report cards issues one child's card for the term, in place
 * of the card standing for it if there is one, or sends a waiting card back
 * to the Class teacher with a note on what to change. The other cards of the
 * Section are not touched. While working, the buttons ignore presses (busy,
 * #121).
 */

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { issueReportCard, sendBackReportCard } from "@/app/actions/report-cards";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { CARD_NOTE_MAX } from "@/lib/documents/card-typed";
import { ISSUER_CARDS_COPY as COPY } from "../copy";

export default function CardActions({
  school,
  sectionId,
  termId,
  studentId,
  requestId,
  waiting,
  sent,
  standing,
}: {
  school: string;
  sectionId: string;
  termId: string;
  studentId: string;
  /** The card's way to the principal, when it was sent. */
  requestId: string | null;
  /** Whether it is waiting for the person now. */
  waiting: boolean;
  /** Whether the Class teacher has sent it at all. */
  sent: boolean;
  /** The number of the card standing for the term, if one was issued. */
  standing: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"issue" | "back" | null>(null);
  const [backing, setBacking] = useState(false);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function issue() {
    if (pending) return;
    setError(null);
    setDone(null);
    setBusy("issue");
    startTransition(async () => {
      const result = await issueReportCard(school, { sectionId, studentId, termId });
      setBusy(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const { number, replaced, shown } = result.value;
      setDone([COPY.issued(number, replaced), shown === true ? COPY.issuedShown : shown === false ? COPY.issuedHint : null].filter(Boolean).join(" "));
      router.refresh();
    });
  }

  function sendBack() {
    if (pending || !requestId) return;
    setError(null);
    setDone(null);
    setBusy("back");
    startTransition(async () => {
      const result = await sendBackReportCard(school, { requestId, reply });
      setBusy(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBacking(false);
      setReply("");
      setDone(COPY.sentBack);
      router.refresh();
    });
  }

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-md border border-border bg-bg p-4">
      {!sent && !standing ? <p className="text-[15px] leading-[1.5] text-muted">{COPY.issueNotSent}</p> : null}
      {!backing ? (
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="button" busy={pending} onClick={issue}>
            {busy === "issue" ? COPY.issuing : standing ? COPY.issueAgain(standing) : COPY.issue}
          </PrimaryButton>
          {waiting && requestId ? (
            <SecondaryButton type="button" busy={pending} onClick={() => setBacking(true)}>
              {COPY.sendBack}
            </SecondaryButton>
          ) : null}
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            sendBack();
          }}
        >
          <TextAreaField
            id={`send-back-${studentId}`}
            label={COPY.sendBackLabel}
            hint={COPY.sendBackHint}
            value={reply}
            rows={3}
            maxLength={CARD_NOTE_MAX}
            onChange={(e) => setReply(e.target.value)}
            disabled={pending}
            autoFocus
          />
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="submit" busy={pending} disabled={!pending && reply.trim().length === 0}>
              {busy === "back" ? COPY.sendingBack : COPY.sendBackYes}
            </PrimaryButton>
            <SecondaryButton
              type="button"
              busy={pending}
              onClick={() => {
                setBacking(false);
                setReply("");
              }}
            >
              {COPY.cancel}
            </SecondaryButton>
          </div>
        </form>
      )}
      <FormMessage error={error} done={done} />
    </div>
  );
}
