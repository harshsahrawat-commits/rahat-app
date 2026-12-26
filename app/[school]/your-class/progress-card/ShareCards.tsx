"use client";

/**
 * Share (audit F-162; Harsh, 22 December 2026: "the parents read it at the
 * end of term"): the Class teacher sends the term's finished cards of her
 * Section to the families, those with a level in every area ("marks a level
 * in each area"; share_progress_cards() sends only those), and says how many
 * stay open. A shared card is kept as it was, so it asks once,
 * with how many go; Back and Escape put the question away. While sharing,
 * the buttons ignore presses (busy, #121). Share sends cards as they were last
 * saved, so while the card open beside it holds changes not saved yet, Share
 * asks her to save it first instead of sending (review of #2023), as the
 * houses screen does.
 */

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { shareProgressCards } from "@/app/actions/progress-card";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { useRefreshPage } from "@/components/app/use-refresh-page";
import { PROGRESS_CARD_COPY as COPY } from "./copy";
import { unsavedCard, useUnsavedCard } from "./unsaved";

export default function ShareCards({
  school,
  sectionId,
  termId,
  ready,
  unfinished,
}: {
  school: string;
  sectionId: string;
  termId: string;
  /** How many finished cards of the term are not shared yet. */
  ready: number;
  /** How many of the term's children have no finished card yet. */
  unfinished: number;
}) {
  const refresh = useRefreshPage();
  const questionId = useId();
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [saveFirst, setSaveFirst] = useState(false);
  const unsaved = useUnsavedCard();
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (asking) backRef.current?.focus();
  }, [asking]);

  function share() {
    if (pending) return;
    setError(null);
    if (unsavedCard()) {
      setAsking(false);
      setSaveFirst(true);
      return;
    }
    startTransition(async () => {
      const result = await shareProgressCards(school, sectionId, termId);
      setAsking(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(COPY.sharedCount(result.shared));
      refresh();
    });
  }

  return (
    <section aria-labelledby="share" className="mt-6 max-w-[72ch] rounded-md border border-border bg-bg p-5">
      <h2 id="share" className="text-[20px] font-semibold text-text">
        {COPY.share}
      </h2>
      <p className="mt-1 text-[16px] leading-[1.5] text-text tabular-nums">{COPY.shareHint(ready, unfinished)}</p>
      {ready > 0 ? (
        !asking ? (
          <div className="mt-4">
            <PrimaryButton
              type="button"
              onClick={() => {
                setDone(null);
                setError(null);
                setSaveFirst(Boolean(unsavedCard()));
                setAsking(!unsavedCard());
              }}
            >
              {COPY.share}
            </PrimaryButton>
          </div>
        ) : (
          <div
            role="group"
            aria-labelledby={questionId}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !pending) setAsking(false);
            }}
            className="mt-4 flex flex-col gap-3 rounded-md border border-edge bg-bg p-4"
          >
            <p id={questionId} className="text-[16px] leading-[1.5] text-text">
              {COPY.shareAsk(ready)}
            </p>
            <div className="flex flex-wrap gap-3">
              <PrimaryButton type="button" busy={pending} onClick={share}>
                {pending ? COPY.sharing : COPY.share}
              </PrimaryButton>
              <SecondaryButton ref={backRef} type="button" busy={pending} onClick={() => setAsking(false)}>
                {COPY.shareNo}
              </SecondaryButton>
            </div>
          </div>
        )
      ) : null}
      <div className="mt-3">
        <FormMessage error={error ?? (saveFirst && unsaved ? COPY.saveFirst(unsaved) : null)} done={done} />
      </div>
    </section>
  );
}
