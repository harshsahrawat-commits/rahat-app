"use client";

/**
 * "Done" on one of the person's own promises in "Waiting for you" and the
 * bell (lib/waiting/promise-items.ts; the memory plan, Q1): marks the
 * promise done in their diary (app/actions/memory.ts, markCommitmentDone),
 * and the item leaves the list once the page redraws. Undone from My memory
 * with "Not done after all".
 */

import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { markCommitmentDone } from "@/app/actions/memory";
import { PROMISE_ITEM_COPY } from "@/lib/waiting/promise-items";
import { ACTION } from "./WaitingCard";

/** The bell's quieter button, beside a row (as Clear sits there). */
const QUIET =
  "inline-flex min-h-[44px] items-center rounded-lg px-3 text-[15px] font-medium text-primary transition-colors duration-150 hover:bg-text/[0.06] hover:text-primary-hover active:bg-text/[0.12] cursor-pointer aria-disabled:cursor-wait focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function PromiseDoneButton({
  school,
  entryId,
  what,
  look = "card",
}: {
  school: string;
  entryId: string;
  what: string;
  /** "card" on the home page's card; "quiet" beside a row in the bell. */
  look?: "card" | "quiet";
}) {
  const action = useSetupAction();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        aria-disabled={action.pending || undefined}
        aria-label={PROMISE_ITEM_COPY.doneLabel(what)}
        onClick={() => {
          if (!action.pending) action.run(() => markCommitmentDone(school, entryId, true));
        }}
        className={look === "quiet" ? QUIET : `${ACTION} cursor-pointer aria-disabled:cursor-wait aria-disabled:opacity-70`}
      >
        {action.pending ? PROMISE_ITEM_COPY.saving : PROMISE_ITEM_COPY.done}
      </button>
      {action.error ? (
        <span role="alert" className="max-w-[16rem] text-right text-[15px] leading-[1.5] text-primary-hover">
          {action.error}
        </span>
      ) : null}
    </span>
  );
}
