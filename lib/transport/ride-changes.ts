/**
 * What changed about the bus a child rides, in words (docs/transport.md, part
 * 3): the owner asked that whenever a route changes, for some days or for
 * good, the parents and the school are made aware of it (22 December 2026).
 * The database keeps each child's rides before and after a save and answers
 * the days on which they differ, to whoever may read them
 * (bus_rides_changed()); this puts them in the words the family, the Class
 * teacher, the principal and the Transport in-charge all read: "To school, 11
 * January 2027 to 15 January 2027: Bus 4, Sector 21 market at 6:55 am instead
 * of 7:05 am".
 *
 * Pure, so it is tested without a database.
 */

import type { Database } from "@/lib/supabase/database.types";
import { clockInWords, shortTime } from "@/lib/timetable/times";
import { isTrip, type Trip } from "./form";
import type { ChildRide } from "./riders";
import { TRANSPORT_WORDS as words } from "./words";

export type RideChangeRow = Database["public"]["Functions"]["bus_rides_changed"]["Returns"][number];

/** Days on which a child's ride is another one, or none, or the first. */
export type ChangedDays = { trip: Trip; from: string; to: string | null; was: ChildRide | null; now: ChildRide | null };

/** What one save changed for one child. */
export type RideChange = { studentId: string; changedAt: string; reason: string | null; days: ChangedDays[] };

const ride = (bus: string | null, stop: string | null, at: string | null): ChildRide | null =>
  bus !== null && stop !== null && at !== null ? { bus, stop, at: shortTime(at) } : null;

/** The function's rows as changes, in its own order: the newest first. A journey this app does not know is left out rather than shown wrong. */
export function toRideChanges(rows: readonly RideChangeRow[]): RideChange[] {
  const changes = new Map<string, RideChange>();
  for (const r of rows) {
    if (!isTrip(r.trip)) continue;
    const key = `${r.changed_at} ${r.student_id}`;
    let change = changes.get(key);
    if (!change) {
      change = { studentId: r.student_id, changedAt: r.changed_at, reason: r.reason, days: [] };
      changes.set(key, change);
    }
    change.days.push({
      trip: r.trip,
      from: r.valid_from,
      to: r.valid_to,
      was: ride(r.was_bus, r.was_stop, r.was_at),
      now: ride(r.bus, r.stop, r.at),
    });
  }
  return [...changes.values()];
}

const inFull = (r: ChildRide) => words.childRide(r.bus, r.stop, clockInWords(r.at));

/** The ride before, as far as it differs from the ride now; null when they read the same. */
function before(was: ChildRide, now: ChildRide | null): string | null {
  if (now === null) return inFull(was);
  const at = clockInWords(was.at);
  if (was.stop !== now.stop) return was.bus === now.bus ? words.at(was.stop, at) : inFull(was);
  if (was.bus !== now.bus) return was.at === now.at ? was.bus : words.at(was.bus, at);
  return was.at === now.at ? null : at;
}

/** A line for each stretch of days the change makes different: to school first, then home. */
export function rideChangeLines(change: RideChange): string[] {
  return change.days.map((d) => {
    const now = d.now ? inFull(d.now) : words.noBusThen;
    const was = d.was ? before(d.was, d.now) : null;
    return words.rideOn(words.way[d.trip], d.from, d.to, d.was === null ? words.noBusBefore(now) : was === null ? now : words.insteadOf(now, was));
  });
}

/** One change as the day's list says it: the same lines and reason once, with every child they are true of. */
export type ChangeTogether = { lines: string[]; reason: string | null; children: string[] };

/**
 * The changes with the children who share one together, so a stop's new time
 * for forty children is said once and not forty times. The newest first, as
 * they came.
 */
export function changesTogether(changes: readonly RideChange[]): ChangeTogether[] {
  const together = new Map<string, ChangeTogether>();
  for (const change of changes) {
    const lines = rideChangeLines(change);
    const key = JSON.stringify([change.reason, ...lines]);
    const one = together.get(key);
    if (!one) together.set(key, { lines, reason: change.reason, children: [change.studentId] });
    else if (!one.children.includes(change.studentId)) one.children.push(change.studentId);
  }
  return [...together.values()];
}

/**
 * The rows a member of staff reads as staff. The database answers a parent for
 * their own child too, and many of a school's staff have a child there: that
 * child's news belongs in the family's app, not among the staff's. The whole
 * school for whoever keeps transport and the principal, else the children of
 * the Section the person is Class teacher of today.
 */
export function asStaff(rows: readonly RideChangeRow[], reader: { wholeSchool: boolean; inMyClass: readonly string[] }): RideChangeRow[] {
  if (reader.wholeSchool) return [...rows];
  const mine = new Set(reader.inMyClass);
  return rows.filter((r) => mine.has(r.student_id));
}
