// The hint under one person's days on School set-up > Leave, kept apart from
// the client component so a unit test can read it without the page.

import type { LeaveSetupCopy } from "./copy";
import type { PersonDays as PersonDaysRow } from "./read";

/**
 * The hint under a person's days. In a short leave year the database gives a
 * person with no days of their own the kind's days in proportion, so the hint
 * names that number (leave_balances()'s, never worked out here); with days of
 * their own set, it says the usual days are in proportion (#1357).
 */
export function daysHint(c: LeaveSetupCopy["person"], row: Pick<PersonDaysRow, "own" | "allowed">, usual: number | null, short: boolean): string | undefined {
  if (usual === null) return undefined;
  if (!short) return c.daysHint(usual);
  return c.daysHintShort(row.own === null ? row.allowed : null);
}
