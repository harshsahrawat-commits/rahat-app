"use client";

/**
 * Thank senders, beside one group of feedback under an update the Rahat team
 * released (later lane L-D, b68; Harsh's answer F-285): the press links the
 * group to the update, and each person at the school whose feedback is in it
 * reads "Thank you: your feedback asked for this" on that update, they alone.
 * Goes through app/actions/rahat-updates.ts, which asks the database again
 * whether the person is on the team. A link is never changed, so once made
 * the row says Thanked in place of the button.
 */

import { thankSendersForUpdate } from "@/app/actions/rahat-updates";
import { SecondaryButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { TEAM_UPDATES_WORDS } from "@/lib/updates/words";
import { useCaseAction } from "../useCaseAction";

const w = TEAM_UPDATES_WORDS.thanks;

export function ThankSenders({ updateId, groupId, title }: { updateId: string; groupId: string; title: string }) {
  const { pending, rest, done, run } = useCaseAction<never>();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SecondaryButton
        type="button"
        busy={pending}
        aria-label={`${w.thank}: ${title}`}
        onClick={() => {
          if (pending) return;
          run(() => thankSendersForUpdate({ updateId, groupId }), { doneMessage: w.done });
        }}
      >
        {pending ? w.thanking : w.thank}
      </SecondaryButton>
      <FormMessage error={rest} done={done} />
    </div>
  );
}
