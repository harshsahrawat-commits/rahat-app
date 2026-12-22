"use client";

/**
 * "Clear" on an item of "For your information" (lib/waiting/information.ts):
 * the person has seen it, and it leaves their home page and their bell for
 * good (app/actions/cleared-items.ts). A quiet text button, since nothing is
 * lost by leaving an item, which goes by itself after 30 days.
 */

import { useSetupAction } from "@/app/[school]/admin/ui/useSetupAction";
import { clearItem } from "@/app/actions/cleared-items";
import { INFO_COPY } from "@/lib/waiting/information";

/** `label`: the button's own words, for an item that names them ("Done" on a board circular); "Clear" otherwise. */
export default function ClearButton({ school, itemKey, what, label }: { school: string; itemKey: string; what: string; label?: string }) {
  const action = useSetupAction();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={action.pending}
        aria-label={label ? `${label}: ${what}` : INFO_COPY.clearLabel(what)}
        // delete-confirm-allow: hides the item from this person's own list; nothing is deleted.
        onClick={() => action.run(() => clearItem(school, itemKey))}
        className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-[15px] font-medium text-muted transition-colors duration-150 hover:bg-text/[0.06] hover:text-text active:bg-text/[0.12] disabled:cursor-wait cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        {action.pending ? INFO_COPY.clearing : (label ?? INFO_COPY.clear)}
      </button>
      {action.error ? (
        <span role="alert" className="max-w-[16rem] text-right text-[15px] leading-[1.5] text-primary-hover">
          {action.error}
        </span>
      ) : null}
    </span>
  );
}
