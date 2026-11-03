"use client";

/**
 * "Share this meeting's remarks with families", for the Class teacher once
 * the parent-teacher meeting is done (the owner, 30 October 2026, answer 5).
 * The same tap shows the families the term's issued report cards (the
 * brief's Q3 a, "after the parent-teacher meeting"; pull request 11, part
 * c): the dialog names the remarks and the cards together, and when cards of
 * more than one term wait, which term's go (the newest first). It asks once,
 * saying that what is shared can't be taken back, before anything is
 * shared; Cancel and Escape put it away. It says how many remarks and cards
 * were shared, and the page then starts the next round empty.
 *
 * While sharing, the button ignores presses (busy) instead of being disabled,
 * so the keyboard keeps its place (#121).
 */

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { shareWithFamilies } from "@/app/actions/remarks";
import { PrimaryButton, SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage, SelectField } from "@/app/[school]/admin/ui/fields";
import { REMARKS_COPY } from "./copy";

const COPY = REMARKS_COPY.share;

/** A term's issued report cards of the Section's children not yet shown to the families. */
export type CardsToShow = { termId: string; termName: string; count: number };

export default function ShareRemarks({
  slug,
  sectionId,
  open,
  openChildren,
  cards,
}: {
  slug: string;
  sectionId: string;
  open: number;
  openChildren: number;
  /** In the terms' order; empty when no issued card waits. */
  cards: readonly CardsToShow[];
}) {
  const router = useRouter();
  const questionId = useId();
  const termId = useId();
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The newest term's cards go unless the Class teacher picks another.
  const [chosen, setChosen] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const term = cards.find((c) => c.termId === chosen) ?? cards[cards.length - 1] ?? null;

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  function share() {
    if (pending) return;
    setError(null);
    const sharing = term;
    startTransition(async () => {
      const result = await shareWithFamilies(slug, sectionId, sharing?.termId ?? null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAsking(false);
      setChosen(null);
      setDone(sharing && result.shown > 0 ? COPY.doneWithCards(result.shared, result.shown, sharing.termName) : COPY.done(result.shared));
      router.refresh();
    });
  }

  const question = !term ? COPY.question(open) : open > 0 ? COPY.questionWithCards(open, term.count, term.termName) : COPY.questionCardsOnly(term.count, term.termName);
  const button = cards.length === 0 ? COPY.button : open > 0 ? COPY.buttonWithCards : COPY.buttonCardsOnly;

  return (
    <div className="mt-4 flex flex-col gap-3">
      <p className="text-text text-[18px] tabular-nums">{open === 0 ? COPY.none : COPY.ready(open, openChildren)}</p>
      {cards.map((c) => (
        <p key={c.termId} className="text-text text-[18px] tabular-nums">
          {COPY.cardsReady(c.count, c.termName)}
        </p>
      ))}
      {(open > 0 || cards.length > 0) && !asking ? (
        <div>
          <PrimaryButton
            type="button"
            onClick={() => {
              setDone(null);
              setAsking(true);
            }}
          >
            {button}
          </PrimaryButton>
        </div>
      ) : null}
      {asking ? (
        <div
          role="group"
          aria-labelledby={questionId}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !pending) setAsking(false);
          }}
          className="flex max-w-[60ch] flex-col gap-3 rounded-md border border-edge bg-bg p-4"
        >
          {cards.length > 1 && term ? (
            <SelectField id={termId} label={COPY.termLabel} value={term.termId} onChange={(e) => setChosen(e.target.value)} disabled={pending}>
              {cards.map((c) => (
                <option key={c.termId} value={c.termId}>
                  {COPY.termOption(c.termName, c.count)}
                </option>
              ))}
            </SelectField>
          ) : null}
          <p id={questionId} className="text-[18px] leading-[1.5] text-text">
            {question}
          </p>
          {term ? <p className="text-[15px] leading-[1.5] text-muted">{COPY.later(term.termName)}</p> : null}
          <div className="flex flex-wrap gap-3">
            <PrimaryButton type="button" busy={pending} onClick={share}>
              {pending ? COPY.sharing : COPY.confirm}
            </PrimaryButton>
            <SecondaryButton ref={cancelRef} type="button" busy={pending} onClick={() => setAsking(false)}>
              {COPY.cancel}
            </SecondaryButton>
          </div>
        </div>
      ) : null}
      <FormMessage error={error} done={done} />
    </div>
  );
}
