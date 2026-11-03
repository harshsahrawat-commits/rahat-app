"use client";

/**
 * "Issue all the cards waiting" (the documents' core, pull request 11, part
 * b, second half): whoever issues issues every card the Class teacher sent
 * for the term, one after another, each its own number and print, saying how
 * far it has got ("Issuing 3 of 30…"). One at a time, so each print gets the
 * printer to itself and a refusal stops only its own card. It asks once
 * first; Cancel and Escape put the question away. While issuing, the buttons
 * ignore presses (busy, #121).
 */

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { issueReportCard } from "@/app/actions/report-cards";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { ISSUER_CARDS_COPY as COPY } from "../copy";

export default function IssueAll({
  school,
  sectionId,
  termId,
  studentIds,
}: {
  school: string;
  sectionId: string;
  termId: string;
  /** The children whose cards wait for the person, in roll order. */
  studentIds: string[];
}) {
  const router = useRouter();
  const questionId = useId();
  const [asking, setAsking] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const n = studentIds.length;
  const working = progress !== null;

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  async function issueAll() {
    if (working) return;
    setError(null);
    setDone(null);
    let issued = 0;
    let failed = 0;
    let firstError: string | null = null;
    for (let i = 0; i < studentIds.length; i++) {
      setProgress(i);
      const result = await issueReportCard(school, { sectionId, studentId: studentIds[i]!, termId });
      if (result.ok) issued += 1;
      else {
        failed += 1;
        firstError ??= result.error;
      }
    }
    setProgress(null);
    setAsking(false);
    setDone(COPY.issuedAll(issued, failed));
    if (firstError) setError(firstError);
    router.refresh();
  }

  if (n === 0 && !done) return null;
  return (
    <div className="mt-5 flex max-w-[72ch] flex-col gap-3">
      {n > 0 && !asking ? (
        <div>
          <PrimaryButton
            type="button"
            onClick={() => {
              setDone(null);
              setError(null);
              setAsking(true);
            }}
          >
            {COPY.issueAll(n)}
          </PrimaryButton>
        </div>
      ) : null}
      {asking ? (
        <div
          role="group"
          aria-labelledby={questionId}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !working) setAsking(false);
          }}
          className="flex flex-col gap-3 rounded-md border border-edge bg-bg p-4"
        >
          <p id={questionId} className="text-[16px] leading-[1.5] text-text">
            {COPY.issueAllSure(n)}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryButton type="button" busy={working} onClick={() => void issueAll()}>
              {working ? COPY.issuingAll(progress, n) : COPY.issueAllYes}
            </PrimaryButton>
            <SecondaryButton ref={cancelRef} type="button" busy={working} onClick={() => setAsking(false)}>
              {COPY.cancel}
            </SecondaryButton>
          </div>
        </div>
      ) : null}
      <FormMessage error={error} done={done} />
    </div>
  );
}
