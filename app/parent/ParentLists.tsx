"use client";

/**
 * The parent's "Waiting for you" and "For your information", read once as
 * each page opens and shared by the bell in the side menu and the page
 * itself, so the two never disagree (the staff side shares one read per
 * request the same way, app/[school]/waiting.ts). Asking records the visit,
 * as any staff page does (GET /api/parent/waiting).
 *
 * A read that failed is kept as a failure, never as empty lists: a parent
 * must not be told nothing waits when Rahat does not know. Clear and Clear all
 * take their items out here as soon as the endpoint has stored the clear, so the
 * bell and the page drop it together; so does Done on a notice's own page,
 * which stores itself (ParentNotice.tsx).
 *
 * The tab title carries the bell's count, as on the staff side: "(1) Rahat".
 */

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BELL_COPY, bellCount } from "@/lib/waiting/items";
import { clearListItem, clearListItems, fetchWaiting, type ParentLists } from "./parent-api";
import type { Loaded } from "./parent-view";

type ListsContext = {
  /** Null while the first read is on its way. */
  lists: Loaded<ParentLists> | null;
  /** Stores the clear of one item, or of several together; the endpoint's refusal in its own words, or null once done. */
  clear: (items: readonly { schoolId: string; key: string }[]) => Promise<string | null>;
  /** Takes an item out of both lists once something else has stored that it is done. */
  drop: (item: { schoolId: string; key: string }) => void;
  /**
   * Reads the lists again, once something on the page changed what they
   * hold: "can't come" to a meeting on now takes it off the bar across the
   * top at once (#661).
   */
  reread: () => void;
};

const Context = createContext<ListsContext>({ lists: null, clear: async () => null, drop: () => {}, reread: () => {} });

/** The lists and the way to clear an item, for any part of a parent page. */
export function useParentLists(): ListsContext {
  return useContext(Context);
}

export default function ParentListsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [lists, setLists] = useState<Loaded<ParentLists> | null>(null);
  // Bumped by reread(), to ask again without a new page.
  const [asked, setAsked] = useState(0);

  // Each page asks as it opens, so moving between a family's pages counts as
  // being in Rahat and picks up a mark made in the meantime. A read again
  // keeps what is shown until its answer comes, so nothing flickers.
  useEffect(() => {
    let live = true;
    void fetchWaiting().then((read) => {
      if (live) setLists(read);
    });
    return () => {
      live = false;
    };
  }, [pathname, asked]);

  const reread = useCallback(() => setAsked((n) => n + 1), []);

  const count = lists?.ok ? bellCount(lists.value.waiting, lists.value.today) : 0;
  useEffect(() => {
    // The page's own title, without a count an earlier page left on it.
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = BELL_COPY.title(count, base);
  }, [count, pathname]);

  const drop = useCallback((item: { schoolId: string; key: string }) => {
    const gone = (i: { schoolId: string; key: string }) => i.schoolId === item.schoolId && i.key === item.key;
    setLists((now) =>
      now?.ok
        ? {
            ok: true,
            value: {
              ...now.value,
              waiting: now.value.waiting.filter((i) => !gone(i)),
              information: now.value.information.filter((i) => !gone(i)),
            },
          }
        : now,
    );
  }, []);

  const clear = useCallback(
    async (items: readonly { schoolId: string; key: string }[]) => {
      const [first] = items;
      if (!first) return null;
      // delete-confirm-allow: hides the items from this parent's own list; nothing is deleted.
      const done = items.length === 1 ? await clearListItem(first.schoolId, first.key) : await clearListItems(items);
      if (!done.ok) return done.error;
      items.forEach(drop);
      return null;
    },
    [drop],
  );

  return <Context.Provider value={{ lists, clear, drop, reread }}>{children}</Context.Provider>;
}
