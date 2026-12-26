/**
 * A change to a child's school bus, as an item of "For your information"
 * (docs/transport.md, part 3; the owner, 22 December 2026: whenever a route
 * changes, for some days or for good, "the parents and the school should be
 * made aware of it"). It says the days, the bus, the stop and the time before
 * and after, and the reason, and stays 30 days or until the person clears it.
 *
 * Who is told is the database's answer (bus_rides_changed(), migration
 * 20261223090000): the child's family, the child's Class teacher, the
 * principal, and whoever keeps transport with the admin. It keeps a line only
 * for a child whose bus, stop or time a save made different, so a family for
 * whom nothing changed hears nothing.
 *
 * A family reads one item for each change to its child. The school's staff
 * read one item for a day: when one stop's time moves for forty children, or
 * a new school year's buses are written down, the principal is told once and
 * opens the day's list (app/[school]/bus-changes), never forty items.
 *
 * Pure: no Supabase, no React.
 */

import { joinNames } from "@/lib/notices/parent-items";
import { momentInIndia } from "@/lib/timetable/times";
import { rideChangeLines, type RideChange } from "@/lib/transport/ride-changes";
import type { InfoItem } from "./information";

/** How many children a day's item names; more are counted. */
const NAMED = 3;

export const BUS_CHANGE_COPY = {
  oneChild: (child: string) => `Change to ${child}'s school bus`,
  many: (whose: string) => `School bus changes for ${whose}`,
  children: (n: number) => `${n} children`,
  reason: (reason: string) => `Reason: ${reason}`,
  aChild: "a child",
  seeBus: "See bus",
  seeChanges: "See changes",
} as const;

const COPY = BUS_CHANGE_COPY;

/** The key one child's change keeps in cleared_items: the child and the moment it was saved, which one save shares. */
const changeKey = (c: RideChange) => `bus-change:${c.studentId}:${Date.parse(c.changedAt)}`;

function oneChange(change: RideChange, child: string, href: string): InfoItem {
  return {
    key: changeKey(change),
    what: COPY.oneChild(child),
    // Each ride and its days on a line of its own: a family must not have to pick its morning's stop out of a paragraph.
    detail: null,
    lines: [...rideChangeLines(change), ...(change.reason ? [COPY.reason(change.reason)] : [])],
    arrivedAt: change.changedAt,
    href,
    action: COPY.seeBus,
  };
}

/** A family's items about one child: only that child's, whatever else the reader may read as staff. */
export function familyBusItems(child: { id: string; fullName: string }, changes: readonly RideChange[]): InfoItem[] {
  return changes
    .filter((c) => c.studentId === child.id)
    .map((c) => oneChange(c, child.fullName, `/parent/children/${encodeURIComponent(child.id)}#bus`));
}

/** India's day of a save, "2027-01-08". */
export const dayOfChange = (change: Pick<RideChange, "changedAt">) => (momentInIndia(change.changedAt) ?? change.changedAt).slice(0, 10);

/** The changes by the day they were saved, in the order they came: the newest day first. */
function byDay(changes: readonly RideChange[]): Map<string, RideChange[]> {
  const days = new Map<string, RideChange[]>();
  for (const change of changes) {
    const day = dayOfChange(change);
    days.set(day, [...(days.get(day) ?? []), change]);
  }
  return days;
}

const childrenOf = (changes: readonly RideChange[]) => [...new Set(changes.map((c) => c.studentId))];

/** The children the items name, so no other name is read. */
export function namesToRead(changes: readonly RideChange[]): string[] {
  return [...new Set([...byDay(changes).values()].map(childrenOf).filter((ids) => ids.length <= NAMED).flat())];
}

/** The staff's items: one for each day, the change itself when the day had only one. */
export function staffBusItems(slug: string, changes: readonly RideChange[], names: ReadonlyMap<string, string>): InfoItem[] {
  const nameOf = (id: string) => names.get(id) || COPY.aChild;
  return [...byDay(changes)].map(([day, ofDay]): InfoItem => {
    const [first, ...more] = ofDay as [RideChange, ...RideChange[]];
    if (more.length === 0) return oneChange(first, nameOf(first.studentId), `/${slug}/students/${encodeURIComponent(first.studentId)}#bus`);
    const children = childrenOf(ofDay);
    const latest = ofDay.reduce((a, b) => (Date.parse(b.changedAt) > Date.parse(a.changedAt) ? b : a)).changedAt;
    const reason = more.every((c) => c.reason === first.reason) ? first.reason : null;
    return {
      // The last save is in the key, so a day already cleared comes back when more is changed on it.
      key: `bus-changes:${day}:${Date.parse(latest)}`,
      what: COPY.many(children.length > NAMED ? COPY.children(children.length) : joinNames(children.map(nameOf))),
      detail: reason ? COPY.reason(reason) : null,
      arrivedAt: latest,
      href: `/${slug}/bus-changes?on=${day}`,
      action: COPY.seeChanges,
    };
  });
}
