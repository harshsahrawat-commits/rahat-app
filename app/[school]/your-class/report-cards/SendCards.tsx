"use client";

/**
 * "Send to the principal" (the documents' core, pull request 11, part b;
 * the owner's answer 2a of 3 November 2026): the Class teacher sends every
 * card of the term that is ready, with a note for the principal. A card
 * already with the principal or issued is not sent again; a card sent back
 * goes again. It asks once, saying that what is typed on a card can't be
 * changed while the principal has it; Cancel and Escape put the question
 * away. While sending, the buttons ignore presses (busy, #121).
 */

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { sendReportCards } from "@/app/actions/report-cards";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { CARD_NOTE_MAX } from "@/lib/documents/card-typed";
import { REPORT_CARDS_COPY as COPY } from "../copy";

export default function SendCards({
  school,
  sectionId,
  termId,
  studentIds,
  empty,
  again,
}: {
  school: string;
  sectionId: string;
  termId: string;
  /** The children whose cards are ready to send. */
  studentIds: string[];
  /** How many of them have a place left empty. */
  empty: number;
  /** How many of them were sent back. */
  again: number;
}) {
  const router = useRouter();
  const questionId = useId();
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const n = studentIds.length;

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  function send() {
    if (pending) return;
    setError(null);
    startTransition(async () => {
      const result = await sendReportCards(school, { sectionId, termId, studentIds, note });
      setAsking(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNote("");
      setDone(COPY.sent(result.value));
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="send" className="mt-6 max-w-[72ch] rounded-md border border-border bg-bg p-5">
      <h2 id="send" className="text-[20px] font-semibold text-text">
        {COPY.sendHeading}
      </h2>
      <p className="mt-1 text-[16px] leading-[1.5] text-text tabular-nums">{n === 0 ? COPY.allSent : COPY.sendReady(n, empty, again)}</p>
      {n > 0 ? (
        <div className="mt-4 flex flex-col gap-4">
          <TextAreaField
            id="send-note"
            label={COPY.noteLabel}
            hint={COPY.noteHint}
            value={note}
            rows={2}
            maxLength={CARD_NOTE_MAX}
            onChange={(e) => setNote(e.target.value)}
            disabled={pending}
          />
          {!asking ? (
            <div>
              <PrimaryButton
                type="button"
                onClick={() => {
                  setDone(null);
                  setError(null);
                  setAsking(true);
                }}
              >
                {COPY.sendButton(n)}
              </PrimaryButton>
            </div>
          ) : (
            <div
              role="group"
              aria-labelledby={questionId}
              onKeyDown={(e) => {
                if (e.key === "Escape" && !pending) setAsking(false);
              }}
              className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-4"
            >
              <p id={questionId} className="text-[16px] leading-[1.5] text-text">
                {COPY.sendSure(n)}
              </p>
              <div className="flex flex-wrap gap-3">
                <PrimaryButton type="button" busy={pending} onClick={send}>
                  {pending ? COPY.sending : COPY.sendYes}
                </PrimaryButton>
                <SecondaryButton ref={cancelRef} type="button" busy={pending} onClick={() => setAsking(false)}>
                  {COPY.cancel}
                </SecondaryButton>
              </div>
            </div>
          )}
        </div>
      ) : null}
      <div className="mt-3">
        <FormMessage error={error} done={done} />
      </div>
    </section>
  );
}
