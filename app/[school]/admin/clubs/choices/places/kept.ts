/**
 * The clubs the admin has chosen by hand on Club places, kept in this browser
 * until the places are given. A school that gives every place itself has every
 * child to go through, so leaving the page, a reload or a second sitting must
 * not lose them. Only ids are kept, never a name, and a browser that keeps
 * nothing just goes without.
 */

import { placeOptions, type Places } from "@/lib/school/club-places";
import type { RoundChild } from "@/lib/school/club-round";

/** The list the changes were made on. */
export type PlacesList = {
  round: string;
  /** Families given another day may answer anew, so what was chosen before it no longer holds. */
  lastDay: string;
  pupils: readonly RoundChild[];
  /** The running clubs. */
  clubs: readonly string[];
  proposed: Places;
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const key = (round: string) => `rahat:club-places:${round}`;

function store(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Keeps the changes, or forgets them when there are none left. */
export function keepChanges({ round, lastDay }: Pick<PlacesList, "round" | "lastDay">, changes: Places, s: Store | null = store()): void {
  try {
    if (Object.keys(changes).length === 0) s?.removeItem(key(round));
    else s?.setItem(key(round), JSON.stringify({ lastDay, changes }));
  } catch {
    // Storage refused: the changes last as long as the page.
  }
}

/** What was kept, as far as it still fits the list as it stands now. */
export function keptChanges({ round, lastDay, pupils, clubs, proposed }: PlacesList, s: Store | null = store()): Places {
  try {
    const kept = JSON.parse(s?.getItem(key(round)) ?? "null") as { lastDay?: unknown; changes?: Record<string, unknown> } | null;
    if (kept?.lastDay !== lastDay || typeof kept.changes !== "object" || kept.changes === null) return {};
    const changes: Places = {};
    for (const child of pupils) {
      const club = kept.changes[child.id];
      if (club !== null && typeof club !== "string") continue;
      if (child.id in proposed && proposed[child.id] === club) continue;
      if (club === null || placeOptions(child, null, clubs).includes(club)) changes[child.id] = club;
    }
    return changes;
  } catch {
    return {};
  }
}
