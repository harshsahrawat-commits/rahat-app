/**
 * The yearly choice of clubs, as items of a parent's two lists (the owner, 22
 * December 2026: "just a notification sent to each parent"; docs/
 * school-architecture.md, "Families choose the clubs").
 *
 * "Waiting for you" holds "Choose Aarav's clubs" from the moment the school
 * asks until the family answers or the last day is over, and the bell counts
 * it all that time. Nothing to clear: answering takes it away, and a chosen
 * club that is no longer on offer (closed, or not for the child's Class any
 * more) brings it back. Once the admin has given the places, "For your
 * information" says which club the child got and which choice it was, or that
 * there was no place, for 30 days or until the parent clears it.
 *
 * Pure: no Supabase, no React.
 */

import { istDayOf } from "@/lib/admissions/status-view";
import { andList } from "@/app/[school]/admin/subjects/copy";
import { addDays } from "@/lib/attendance/register";
import { howManyChoices, type FamilyClubRound } from "@/lib/parent/club-choices";
import { firstNameOf } from "@/lib/requests/absence";
import type { Database } from "@/lib/supabase/database.types";
import { INFO_DAYS, type InfoItem } from "./information";
import type { WaitingItem } from "./items";

export type ClubPlaceRow = Database["public"]["Functions"]["parent_club_places"]["Returns"][number];

export const CLUB_ITEM_COPY = {
  choose: (first: string) => `Choose ${first}'s clubs`,
  /** By how many choices the family gives; one club alone needs no order. */
  asks: ["", "Say if your child joins it", "A first and a second choice", "A first, a second and a third choice"],
  isNew: (names: string) => `New: ${names}`,
  /** Closed, or not for the child's Class any more: the database asks again for both, and says not which. */
  goneFromOffer: "A club you chose is no longer on offer. Choose again.",
  chooseAction: "Choose clubs",
  isIn: (child: string, club: string) => `${child} is in ${club}`,
  which: ["Your first choice", "Your second choice", "Your third choice"],
  bySchool: "The school chose it",
  noPlace: (child: string) => `There was no place for ${child} in the clubs you chose`,
  openAction: "Open clubs",
  /** Where there was no place, the child's page may have no part about clubs at all. */
  openPage: (first: string) => `${first}'s page`,
} as const;

const COPY = CLUB_ITEM_COPY;

/** Where a family chooses one child's clubs. */
export const clubChoiceHref = (studentId: string) => `/parent/children/${encodeURIComponent(studentId)}/clubs`;

/** The item's key, so the page can take it off the lists once the family has answered. */
export const clubChoiceKey = (roundId: string, studentId: string) => `club-choice:${roundId}:${studentId}`;

/** One item while the school waits for this family's answer for this child. */
export function clubChoiceWaiting(child: { id: string; fullName: string }, round: FamilyClubRound | null, today: string): WaitingItem[] {
  if (!round || (round.answer && !round.askAgain)) return [];
  const fresh = round.clubs.filter((c) => c.isNew).map((c) => c.name);
  const size = howManyChoices(round);
  const detail = round.askAgain ? COPY.goneFromOffer : [size === 1 && fresh.length > 0 ? null : COPY.asks[size], fresh.length > 0 ? COPY.isNew(andList(fresh)) : null].filter(Boolean).join(" · ");
  return [
    {
      key: clubChoiceKey(round.id, child.id),
      what: COPY.choose(firstNameOf(child.fullName) || child.fullName),
      detail,
      dueOn: round.lastDay,
      arrivedOn: today,
      arrived: null,
      urgent: false,
      // The school's own question: the bell counts it from the day it asks, not only as the last day nears.
      startsBefore: Math.round((Date.parse(round.lastDay) - Date.parse(today)) / 86_400_000),
      href: clubChoiceHref(child.id),
      action: COPY.chooseAction,
    },
  ];
}

/** What came of the choice for one child, from parent_club_places(), for 30 days. */
export function clubPlaceItems(child: { id: string; fullName: string }, places: readonly ClubPlaceRow[], today: string): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return places
    .filter((p) => istDayOf(p.placed_at) >= first)
    .map((p) => ({
      key: `club-place:${p.round_id}:${child.id}`,
      what: p.name === null ? COPY.noPlace(child.fullName) : COPY.isIn(child.fullName, p.name),
      detail: p.name === null ? null : [p.choice === null ? COPY.bySchool : COPY.which[p.choice - 1], p.note].filter(Boolean).join(" · "),
      arrivedAt: p.placed_at,
      href: `/parent/children/${encodeURIComponent(child.id)}${p.name === null ? "" : "#groups"}`,
      action: p.name === null ? COPY.openPage(firstNameOf(child.fullName) || child.fullName) : COPY.openAction,
    }));
}
