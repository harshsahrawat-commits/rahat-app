/**
 * What the Calendar page says about Classes and counts, worked out on the
 * server: a day's Classes as runs in the school's order ("Nursery to UKG,
 * Class X and Class XII"), the school days of the session grouped the same
 * way ("Class I to Class XII: 221 school days"), and a month's name; and a
 * day as "Tell staff and families?" words it. Pure, so it is tested directly
 * (helpers.test.ts).
 */

import { asksToTell, tellSentence, type CalendarChange, type TellDay } from "@/lib/calendar/announce";
import { isDayKind } from "@/lib/calendar/days";
import { cleanName } from "@/lib/school/validate";

export type ClassInOrder = { id: string; name: string };

/** "a", "a and b", "a, b and c". */
export function listInWords(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function runName(run: readonly ClassInOrder[]): string {
  return run.length === 1 ? run[0]!.name : `${run[0]!.name} to ${run[run.length - 1]!.name}`;
}

/** The chosen Classes as runs of neighbours in the school's order. */
export function classRuns(chosen: ReadonlySet<string>, classes: readonly ClassInOrder[]): string[] {
  const runs: ClassInOrder[][] = [];
  let run: ClassInOrder[] = [];
  for (const c of classes) {
    if (chosen.has(c.id)) run.push(c);
    else if (run.length > 0) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length > 0) runs.push(run);
  return runs.map(runName);
}

/**
 * Neighbouring Classes with the same count, together: "Nursery to UKG" 198,
 * "Class I to Class XII" 221. A count for every Class, in the school's order.
 */
export function countGroups(classes: readonly ClassInOrder[], countOf: (id: string) => number): { classes: string; n: number }[] {
  const groups: { run: ClassInOrder[]; n: number }[] = [];
  for (const c of classes) {
    const n = countOf(c.id);
    const last = groups[groups.length - 1];
    if (last && last.n === n) last.run.push(c);
    else groups.push({ run: [c], n });
  }
  return groups.map((g) => ({ classes: runName(g.run), n: g.n }));
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** "2026-11" is "November 2026". */
export function monthInWords(key: string): string {
  return MONTH.format(new Date(`${key}-01T00:00:00Z`));
}

/** A day as "Tell staff and families?" words it (lib/calendar/announce.ts); null for a kind it doesn't know. */
export function tellDay(
  day: { kind: string; name: string; startsOn: string; endsOn: string; wholeSchool: boolean; classLevelIds: readonly string[] },
  classes: readonly ClassInOrder[],
): TellDay | null {
  if (!isDayKind(day.kind)) return null;
  return {
    kind: day.kind,
    name: cleanName(day.name),
    startsOn: day.startsOn,
    endsOn: day.endsOn,
    classes: day.wholeSchool ? null : listInWords(classRuns(new Set(day.classLevelIds), classes)) || null,
  };
}

type DayFields = Parameters<typeof tellDay>[0];

/**
 * After a day is added, changed or removed: what "Tell staff and families?"
 * offers when the change falls in the next seven days, or null when it asks
 * nothing. A removal that asks nothing gets the page's own "<name> removed."
 * line instead (#440).
 */
export function tellAfterChange(
  dayId: string | undefined,
  now: DayFields,
  before: DayFields | null,
  removed: boolean,
  classes: readonly ClassInOrder[],
  today: string,
): { dayId: string; what: string; who: string | null } | null {
  const day = tellDay(now, classes);
  const was = before ? tellDay(before, classes) : null;
  if (!dayId || !day || (before && !was)) return null;
  const change: CalendarChange = removed ? { change: "removed", day } : was ? { change: "changed", day, before: was } : { change: "added", day };
  return asksToTell(change, today) ? { dayId, what: tellSentence(change), who: day.classes } : null;
}
