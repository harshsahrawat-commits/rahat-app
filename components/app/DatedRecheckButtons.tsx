"use client";

/**
 * The two answers on a card Rahat worked out because the calendar closed a
 * day a meeting, a test or an exam week's "Marks due by" was arranged for
 * (lib/recheck/dated-items.ts; docs/recheck.md), wherever it shows: "Waiting
 * for you" on the home page and the admin's page, and the bell. Keep, and
 * the step: "Cancel that day" for a meeting, "Move it" for a test or a
 * "Marks due by". Each asks answerDatedRecheck()
 * (app/actions/recheck-dated.ts) under the person's own sign-in, which works
 * the card out again before it acts, and the card leaves the list once the
 * page redraws. A card with no school day close enough to propose has
 * "Change the date" instead, which opens the test, or the exam week in School
 * set-up. Nothing changes until one is pressed.
 */

import Link from "next/link";
import { useState } from "react";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { answerDatedRecheck, type DatedChoice } from "@/app/actions/recheck-dated";
import { DATED_COPY } from "@/lib/recheck/copy";
import type { WaitingItem } from "@/lib/waiting/items";
import { QUIET } from "./PromiseDoneButton";
import { ACTION } from "./WaitingCard";

const W = DATED_COPY;

export default function DatedRecheckButtons({
  school,
  card,
  what,
  href,
  look = "card",
}: {
  school: string;
  card: NonNullable<WaitingItem["datedRecheck"]>;
  what: string;
  /** Where "Change the date" goes, for a card that proposes no step. */
  href: string;
  /** "card" on the home page's card; "quiet" beside a row in the bell. */
  look?: "card" | "quiet";
}) {
  const action = useSetupAction();
  const [pressed, setPressed] = useState<DatedChoice | null>(null);

  function press(choice: DatedChoice) {
    if (action.pending) return;
    setPressed(choice);
    action.run(() => answerDatedRecheck(school, { flow: card.flow, ref: card.ref, key: card.key }, choice));
  }

  const keepWords = W.keep[card.flow];
  const stepWords = card.step === "cancel_days" ? (card.many ? W.action.cancel_days.many : W.action.cancel_days.one) : card.step === "move" ? W.action.move : W.action.open;
  const main = look === "quiet" ? QUIET : `${ACTION} cursor-pointer aria-disabled:cursor-wait aria-disabled:opacity-70`;
  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex flex-wrap items-center justify-end gap-x-1 gap-y-2">
        <button
          type="button"
          aria-disabled={action.pending || undefined}
          aria-label={W.label(keepWords, what)}
          onClick={() => press("keep")}
          className={QUIET}
        >
          {action.pending && pressed === "keep" ? W.saving : keepWords}
        </button>
        {card.step === "open" ? (
          <Link href={href} aria-label={W.label(stepWords, what)} className={look === "quiet" ? QUIET : ACTION}>
            {stepWords}
          </Link>
        ) : (
          <button
            type="button"
            aria-disabled={action.pending || undefined}
            aria-label={W.label(stepWords, what)}
            onClick={() => press("step")}
            className={main}
          >
            {action.pending && pressed === "step" ? W.saving : stepWords}
          </button>
        )}
      </span>
      {action.error ? (
        <span role="alert" className="max-w-[16rem] text-right text-[15px] leading-[1.5] text-primary-hover">
          {action.error}
        </span>
      ) : null}
    </span>
  );
}
