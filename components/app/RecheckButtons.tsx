"use client";

/**
 * The two answers on a card Rahat raised because the calendar changed under
 * a cover (docs/recheck.md), wherever it shows: "Waiting for you" on the home
 * page and the admin's page, and the bell. While the day is closed: Call off
 * and "Keep the substitution"; once the closure is taken back: Put back and "Leave
 * it off". Each asks answerRecheck() (app/actions/recheck.ts) under the
 * person's own sign-in, and the card leaves the list once the page redraws.
 * Nothing changes until one is pressed.
 */

import { useState } from "react";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { coverCopy } from "@/app/[school]/cover/copy";
import { answerRecheck } from "@/app/actions/recheck";
import type { RecheckChoice } from "@/app/actions/recheck";
import { DEFAULT_TERMS } from "@/lib/terms";
import { QUIET } from "./PromiseDoneButton";
import { ACTION } from "./WaitingCard";

const WORDS = coverCopy(DEFAULT_TERMS).recheck;

export default function RecheckButtons({
  school,
  card,
  step,
  what,
  look = "card",
}: {
  school: string;
  card: string;
  step: "call_off" | "put_back";
  what: string;
  /** "card" on the home page's card; "quiet" beside a row in the bell. */
  look?: "card" | "quiet";
}) {
  const action = useSetupAction();
  const [pressed, setPressed] = useState<RecheckChoice | null>(null);

  function press(choice: RecheckChoice) {
    if (action.pending) return;
    setPressed(choice);
    action.run(() => answerRecheck(school, card, choice));
  }

  const main = look === "quiet" ? QUIET : `${ACTION} cursor-pointer aria-disabled:cursor-wait aria-disabled:opacity-70`;
  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex flex-wrap items-center justify-end gap-x-1 gap-y-2">
        <button
          type="button"
          aria-disabled={action.pending || undefined}
          aria-label={WORDS.label(WORDS.keep[step], what)}
          onClick={() => press("keep")}
          className={QUIET}
        >
          {action.pending && pressed === "keep" ? WORDS.saving : WORDS.keep[step]}
        </button>
        <button
          type="button"
          aria-disabled={action.pending || undefined}
          aria-label={WORDS.label(WORDS.action[step], what)}
          onClick={() => press(step)}
          className={main}
        >
          {action.pending && pressed === step ? WORDS.saving : WORDS.action[step]}
        </button>
      </span>
      {action.error ? (
        <span role="alert" className="max-w-[16rem] text-right text-[15px] leading-[1.5] text-primary-hover">
          {action.error}
        </span>
      ) : null}
    </span>
  );
}
