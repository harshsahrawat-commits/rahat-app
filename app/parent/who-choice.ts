/**
 * "Who is this?" once for the whole of a child's page: the parent a shared
 * sign-in speaks as, chosen under the child's details or under Early
 * collection, and changed by Switch under either. Every section that asks
 * reads the same choice and hears it change at once (the review of #1655:
 * with a copy in each section, Rajesh's choice under the details left Early
 * collection recording his father as "Added by Sunita").
 *
 * The choice is kept for the page here and, where the browser allows it, for
 * the tab's visit in sessionStorage, under a key per school and per sign-in
 * (whoKey), so the next person to sign in on the same phone is asked again.
 */

import { useCallback, useSyncExternalStore } from "react";
import { whoKey } from "@/lib/parent/details";

type Keeper = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function whoChoices(keeper: () => Keeper | null) {
  const chosen = new Map<string, string | null>();
  const listening = new Map<string, Set<() => void>>();
  return {
    read(key: string): string | null {
      if (!chosen.has(key)) {
        let kept: string | null = null;
        try {
          kept = keeper()?.getItem(key) ?? null;
        } catch {
          // A browser that keeps nothing asks once per visit.
        }
        chosen.set(key, kept);
      }
      return chosen.get(key) ?? null;
    },
    choose(key: string, id: string | null) {
      chosen.set(key, id);
      try {
        if (id) keeper()?.setItem(key, id);
        else keeper()?.removeItem(key);
      } catch {
        // Kept for this page only; the change itself is saved.
      }
      for (const heard of [...(listening.get(key) ?? [])]) heard();
    },
    listen(key: string, heard: () => void): () => void {
      const set = listening.get(key) ?? new Set();
      set.add(heard);
      listening.set(key, set);
      return () => {
        set.delete(heard);
        if (set.size === 0) listening.delete(key);
      };
    },
  };
}

const page = whoChoices(() => (typeof window === "undefined" ? null : window.sessionStorage));
const nothing = () => () => {};

/**
 * The parent this sign-in speaks as on the page, and the way to choose or clear
 * it: asked once per visit (plan reading 2). Until the page knows who is signed
 * in, nothing is remembered.
 */
export function useWho(schoolId: string, signedIn: string): [string | null, (id: string | null) => void] {
  const key = signedIn ? whoKey(schoolId, signedIn) : null;
  const listen = useCallback((heard: () => void) => (key ? page.listen(key, heard) : nothing()), [key]);
  const who = useSyncExternalStore(
    listen,
    () => (key ? page.read(key) : null),
    () => null,
  );
  const setWho = useCallback(
    (id: string | null) => {
      if (key) page.choose(key, id);
    },
    [key],
  );
  return [who, setWho];
}
