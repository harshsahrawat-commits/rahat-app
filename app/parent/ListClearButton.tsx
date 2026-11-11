"use client";

/**
 * "I know" on a child marked absent today, and Clear on an item of "For your
 * information", on the parent side: the parent has seen it, and it leaves
 * their page and their bell for good (POST /api/parent/cleared, through
 * ParentLists.tsx). The staff side's twin is components/app/ClearButton.tsx,
 * which clears through a server action instead.
 *
 * "I know" is the card's one action, so on the page it is the filled button
 * the card would otherwise carry; in the bell it is quiet, beside the row, as
 * Clear is. On today's absence, whose reasons sit under it on the page, it is
 * quiet too, so the reasons lead and a parent tells the Class teacher why
 * rather than only that they know (#764; the owner, 11 November 2026).
 */

import { useState } from "react";
import { ACTION } from "@/components/app/WaitingCard";
import { INFO_COPY } from "@/lib/waiting/information";
import { useParentLists } from "./ParentLists";

const QUIET =
  "inline-flex min-h-[44px] items-center rounded-lg px-3 text-[15px] font-medium text-muted transition-colors duration-150 hover:bg-text/[0.06] hover:text-text active:bg-text/[0.12] disabled:cursor-wait cursor-pointer focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

export default function ListClearButton({
  item,
  words,
  look,
}: {
  item: { schoolId: string; key: string; what: string };
  /** What the button says: "I know" or "Clear". */
  words: string;
  look: "filled" | "quiet";
}) {
  const { clear } = useParentLists();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setPending(true);
    setError(null);
    const refused = await clear(item);
    // On success the item leaves the list, and this button with it.
    if (refused) {
      setError(refused);
      setPending(false);
    }
  }

  return (
    <span className="inline-flex shrink-0 flex-col items-end">
      <button
        type="button"
        disabled={pending}
        aria-label={`${words}: ${item.what}`}
        onClick={() => void run()}
        className={look === "filled" ? `${ACTION} cursor-pointer disabled:cursor-wait` : QUIET}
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
