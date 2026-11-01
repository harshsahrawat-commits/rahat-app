"use client";

/**
 * "Done" on a promise of My memory's "Promises" (layout B): marks the promise
 * done in the person's diary (app/actions/memory.ts, markCommitmentDone), and
 * it leaves the list once the page redraws. "Not done after all" is on the
 * promise itself, in its card's whole list.
 *
 * A promise Rahat picked up from the person's note (the memory plan, pull
 * request 9) also carries "Not a promise", which takes it off for good
 * (markNotAPromise); Rahat never picks that note up again.
 */

import { TextButton } from "@/app/[school]/admin/ui/buttons";
import { FormMessage } from "@/app/[school]/admin/ui/fields";
import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { markCommitmentDone, markNotAPromise } from "@/app/actions/memory";
import { MY_MEMORY_COPY as COPY } from "./copy";

export default function PromiseDone({ slug, entryId, what, byRahat = false }: { slug: string; entryId: string; what: string; byRahat?: boolean }) {
  const action = useSetupAction();
  return (
    <div className="-ml-1 mt-auto pt-1">
      <div className="flex flex-wrap items-center gap-x-2">
        <TextButton
          type="button"
          busy={action.pending}
          aria-label={COPY.doneLabel(what)}
          onClick={() => action.run(() => markCommitmentDone(slug, entryId, true))}
        >
          {action.pending ? COPY.saving : COPY.done}
        </TextButton>
        {byRahat ? (
          <TextButton
            type="button"
            busy={action.pending}
            aria-label={COPY.notAPromiseLabel(what)}
            onClick={() => action.run(() => markNotAPromise(slug, entryId))}
          >
            {COPY.notAPromise}
          </TextButton>
        ) : null}
      </div>
      <FormMessage error={action.error} />
    </div>
  );
}
