"use client";

/**
 * "Draw now" on Club places, once the last day is over and before anybody's
 * turn is known. It asks first, because the draw is made once and no family
 * chooses after it; the page then redraws with the children in their order.
 * That it is made once, and never early, is the database's
 * (draw_club_round(), migration 20261223230000).
 */

import { useState } from "react";
import { drawClubRound } from "@/app/actions/setup-club-choices";
import type { Terms } from "@/lib/terms";
import { PrimaryButton } from "../../../ui/buttons";
import { FormMessage } from "../../../ui/fields";
import { useSetupAction } from "../../../ui/useSetupAction";
import { clubsCopy } from "../../copy";
import Question from "./Question";

export default function DrawNow({ school, terms, round, headingId }: { school: string; terms: Terms; round: string; headingId: string }) {
  const copy = clubsCopy(terms).choices.giving.draw;
  const [asking, setAsking] = useState(false);
  // Cancelled: the keyboard goes back to the button.
  const [back, setBack] = useState(false);
  const action = useSetupAction();

  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
      {asking ? (
        <Question
          words={copy.question}
          yes={action.pending ? copy.drawing : copy.button}
          busy={action.pending}
          onCancel={() => {
            action.setError(null);
            setAsking(false);
            setBack(true);
          }}
          // The list takes this button's place, so reading goes on from the page's heading.
          onYes={() => action.run(() => drawClubRound(school, round), { onDone: () => document.getElementById(headingId)?.focus() })}
        />
      ) : (
        <PrimaryButton type="button" autoFocus={back} onClick={() => setAsking(true)}>
          {copy.button}
        </PrimaryButton>
      )}
      <FormMessage error={action.error} />
    </div>
  );
}
