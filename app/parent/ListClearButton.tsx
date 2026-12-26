"use client";

/**
 * Clear on an item of the parent side's two lists, on the page and in the
 * bell: a child marked absent today, a notice with no deadline, a piece of
 * homework, or anything under "For your information". The parent has seen it,
 * and it leaves their own page and bell for good (POST /api/parent/cleared, through
 * ParentLists.tsx). The staff side's twin is components/app/ClearButton.tsx,
 * which clears through a server action instead.
 *
 * It is always the quiet button and always says Clear, never something to
 * agree to first (Harsh, 22 December 2026, who turned down "I know"). On
 * today's absence the reasons under it lead, so a parent tells the Class
 * teacher why rather than only putting it away (#764; the owner, 11 November
 * 2026).
 *
 * `ListClearAllButton`, beside a heading, clears every item handed to it at
 * once (lib/waiting/clear-all.ts), and draws nothing for fewer than two.
 */

import { useState } from "react";
import { CLEAR_ALL_COPY, inOnePress, showsClearAll } from "@/lib/waiting/clear-all";
import { INFO_COPY } from "@/lib/waiting/information";
import { useParentLists } from "./ParentLists";

type Item = { schoolId: string; key: string };

function QuietClear({ words, label, run }: { words: string; label: string; run: () => Promise<string | null> }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function press() {
    setPending(true);
    setError(null);
    const refused = await run();
    // Once cleared, the items leave their list, and this button with them unless more are left.
    setPending(false);
    if (refused) setError(refused);
  }

  return (
    <span className="inline-flex shrink-0 flex-col items-end">
      <button
        type="button"
        disabled={pending}
        aria-label={label}
        // delete-confirm-allow: hides items from this parent's own list; nothing is deleted.
        onClick={() => void press()}
        className="inline-flex min-h-[44px] items-center rounded-lg px-3 text-[15px] font-medium text-muted transition-colors duration-150 hover:bg-text/[0.06] hover:text-text active:bg-text/[0.12] disabled:cursor-wait cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        {pending ? INFO_COPY.clearing : words}
      </button>
      {error ? (
        <span role="alert" className="max-w-[16rem] text-right text-[15px] leading-[1.5] text-primary-hover">
          {error}
        </span>
      ) : null}
    </span>
  );
}

export default function ListClearButton({ item }: { item: Item & { what: string } }) {
  const { clear } = useParentLists();
  return <QuietClear words={INFO_COPY.clear} label={INFO_COPY.clearLabel(item.what)} run={() => clear([item])} />;
}

/** `heading`: the list's own heading, so a screen reader hears which one is cleared. */
export function ListClearAllButton({ items, heading }: { items: readonly Item[]; heading: string }) {
  const { clear } = useParentLists();
  if (!showsClearAll(items)) return null;
  return <QuietClear words={CLEAR_ALL_COPY.label} label={CLEAR_ALL_COPY.labelFor(heading)} run={() => clear(inOnePress(items))} />;
}
