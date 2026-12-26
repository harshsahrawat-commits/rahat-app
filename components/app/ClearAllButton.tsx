"use client";

/**
 * "Clear all" beside a list's heading on the staff side, on the home page and
 * in the bell: every item handed to it leaves the person's list at once
 * (app/actions/cleared-items.ts; lib/waiting/clear-all.ts says which). It
 * draws nothing for fewer than two, since a single item has its own Clear
 * (./ClearButton.tsx). The parent side's twin is ListClearAllButton
 * (app/parent/ListClearButton.tsx).
 */

import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { clearItems } from "@/app/actions/cleared-items";
import { CLEAR_ALL_COPY, inOnePress, showsClearAll } from "@/lib/waiting/clear-all";
import { INFO_COPY } from "@/lib/waiting/information";

/** `heading`: the list's own heading, so a screen reader hears which one is cleared. */
export default function ClearAllButton({ school, keys, heading }: { school: string; keys: readonly string[]; heading: string }) {
  const action = useSetupAction();
  if (!showsClearAll(keys)) return null;
  return (
    <span className="inline-flex shrink-0 flex-col items-end">
      <button
        type="button"
        disabled={action.pending}
        aria-label={CLEAR_ALL_COPY.labelFor(heading)}
        // delete-confirm-allow: hides the items from this person's own list; nothing is deleted.
        onClick={() => action.run(() => clearItems(school, inOnePress(keys)))}
        className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-[15px] font-medium text-muted transition-colors duration-150 hover:bg-text/[0.06] hover:text-text active:bg-text/[0.12] disabled:cursor-wait cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        {action.pending ? INFO_COPY.clearing : CLEAR_ALL_COPY.label}
      </button>
      {action.error ? (
        <span role="alert" className="max-w-[16rem] text-right text-[15px] leading-[1.5] text-primary-hover">
          {action.error}
        </span>
      ) : null}
    </span>
  );
}
