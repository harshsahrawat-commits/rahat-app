/**
 * The log of every change to the school's buses in words (docs/transport.md,
 * part 2): the owner asked that a change to a route, for some days or for
 * good, is always written down (22 December 2026). The database writes one
 * line for each change, with what it was and what it becomes (bus_changes);
 * this turns a line into what Mr Khan (Transport in-charge) reads: "Bus of
 * Rohini Sector 21, 11 to 15 January 2027, Bus 4 before, Bus 9 now".
 *
 * Pure, so it is tested without a database.
 */

import type { Json } from "@/lib/supabase/database.types";
import { clockInWords, momentInIndia } from "@/lib/timetable/times";
import { CREW_JOBS, TRIPS } from "./form";
import { ahead } from "./view";
import { TRANSPORT_WORDS as words } from "./words";

/** The lines a page of the log holds. */
export const CHANGES_A_PAGE = 50;

/** A line of bus_changes as the page reads it. */
export type ChangeRow = {
  id: string;
  changed_at: string;
  changed_by: string | null;
  what: string;
  bus_id: string | null;
  route_id: string | null;
  stop_id: string | null;
  student_id: string | null;
  valid_from: string | null;
  valid_to: string | null;
  reason: string | null;
  was: Json;
  becomes: Json;
};

/** The names a line needs, by id; a bus, a route or a stop since removed keeps its name. */
export type ChangeNames = {
  buses: ReadonlyMap<string, string>;
  routes: ReadonlyMap<string, string>;
  /** A stop with its route, "Sector 21 market, Rohini Sector 21". */
  stops: ReadonlyMap<string, string>;
  staff: ReadonlyMap<string, string>;
  /** A child with the Section they are in today, "Aarav Sharma (6-B)". */
  children: ReadonlyMap<string, string>;
};

/** One line in words. `was` and `becomes` hold a line of words for each thing it changed. */
export type ChangeLine = { id: string; what: string; thing: string; days: string | null; was: string[]; becomes: string[] };

/** What one person saved in one step: a plan of many moves reads as one, with its reason once. */
export type ChangeStep = { key: string; day: string; time: string; by: string | null; reason: string | null; lines: ChangeLine[] };

const isRecord = (v: Json | undefined): v is { [key: string]: Json | undefined } => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: Json | undefined) => (typeof v === "string" ? v : null);

/** The values a line holds for one thing, each with its days inside the change's own days. */
type Held = { from: string; to: string | null; value: string };
function heldIn(side: Json, part: string, value: "bus_id" | "at" | "staff_id" | "stop_id"): Held[] | null {
  const list = isRecord(side) ? side[part] : undefined;
  if (!Array.isArray(list)) return null;
  return list.flatMap((one): Held[] => {
    if (!isRecord(one)) return [];
    const [from, what] = [text(one.from), text(one[value])];
    return from && what ? [{ from, to: text(one.to), value: what }] : [];
  });
}

/**
 * What held over a change's days: the value alone when it held on all of
 * them, and each with its own days when it changed on the way, with the days
 * nothing held said too.
 */
function overDays(held: readonly Held[], row: Pick<ChangeRow, "valid_from" | "valid_to">, say: (value: string | null) => string): string {
  if (!row.valid_from) return held.map((h) => say(h.value)).join(", ") || say(null);
  const { now, next } = ahead(held, row.valid_from);
  const spans = [now, ...next]
    .filter((s) => row.valid_to === null || s.from <= row.valid_to)
    // What nothing follows runs on without end; the change itself may end sooner.
    .map((s) => (row.valid_to !== null && (s.to === null || s.to > row.valid_to) ? { ...s, to: row.valid_to } : s));
  return spans.length === 1 ? say(spans[0]!.value) : spans.map((s) => words.planned(say(s.value), s.from, s.to)).join("; ");
}

const seats = (v: Json | undefined) => (typeof v === "number" ? words.seatsCount(v) : null);

/** A bus's own facts, or only those that differ from the other side of the line. */
function busFacts(side: Json, other: Json): string[] {
  if (!isRecord(side)) return [];
  const than = isRecord(other) ? other : {};
  const facts: [string, string | null][] = [
    ["name", text(side.name)],
    ["number_plate", text(side.number_plate) ?? (side.number_plate === null && text(than.number_plate) ? words.noPlate : null)],
    ["seats", seats(side.seats)],
  ];
  return facts.flatMap(([key, said]) => (said !== null && side[key] !== than[key] ? [said] : []));
}

const nameIn = (side: Json) => (isRecord(side) ? text(side.name) : null);

function sidesOf(row: ChangeRow, names: ChangeNames): Pick<ChangeLine, "was" | "becomes"> {
  const both = (one: (side: Json, other: Json) => string[]) => ({ was: one(row.was, row.becomes), becomes: one(row.becomes, row.was) });
  const named = (map: ReadonlyMap<string, string>, none: string) => (id: string | null) => (id === null ? none : (map.get(id) ?? words.unknown));
  /** A line of words for each part the change holds, such as its pick-up and its drop. */
  const parts = (side: Json, keys: readonly string[], value: Parameters<typeof heldIn>[2], say: (value: string | null) => string, label: (key: string) => string | null) =>
    keys.flatMap((key) => {
      const held = heldIn(side, key, value);
      if (!held) return [];
      const said = overDays(held, row, say);
      const before = label(key);
      return [before ? `${before}: ${said}` : said];
    });
  switch (row.what) {
    case "bus_added":
    case "bus_changed":
    case "bus_removed":
      return both(busFacts);
    case "route_added":
    case "route_bus":
      return both((side) => parts(side, ["bus"], "bus_id", named(names.buses, words.noBus), () => null));
    case "stop_added":
    case "stop_times":
      return both((side) => parts(side, TRIPS, "at", (at) => (at === null ? words.notUsed : clockInWords(at)), (trip) => words.time[trip as "to_school" | "to_home"]));
    case "crew":
      return both((side) => parts(side, CREW_JOBS, "staff_id", named(names.staff, words.nobody), () => null));
    case "child_placed":
    case "child_taken_off":
      return both((side) => parts(side, TRIPS, "stop_id", named(names.stops, words.noBus), (trip) => words.way[trip as "to_school" | "to_home"]));
    default:
      // A route or a stop renamed or removed.
      return both((side) => [nameIn(side) ?? ""].filter(Boolean));
  }
}

/** What was changed, and which one it was. */
function headOf(row: ChangeRow, names: ChangeNames): Pick<ChangeLine, "what" | "thing"> {
  const called = (map: ReadonlyMap<string, string>, id: string | null) => (id ? (map.get(id) ?? words.unknown) : "");
  const job = CREW_JOBS.find((j) => heldIn(row.becomes, j, "staff_id") !== null);
  const thing = row.student_id
    ? called(names.children, row.student_id)
    : row.stop_id
      ? called(names.stops, row.stop_id)
      : row.route_id
        ? called(names.routes, row.route_id)
        : called(names.buses, row.bus_id);
  return { what: row.what === "crew" && job ? words.job[job] : (words.changed[row.what] ?? words.changedOther), thing };
}

const daysOf = (row: ChangeRow) => (row.valid_from === null ? null : row.valid_to === null ? words.onwards(row.valid_from) : words.days(row.valid_from, row.valid_to));

/** The lines as they are read: together when one person saved them in one step for one reason. The order is the read's. */
export function changesInWords(rows: readonly ChangeRow[], names: ChangeNames): ChangeStep[] {
  const steps: ChangeStep[] = [];
  for (const row of rows) {
    const key = [row.changed_at, row.changed_by ?? "", row.reason ?? ""].join("|");
    let step = steps.find((s) => s.key === key);
    if (!step) {
      const [day = "", time = ""] = (momentInIndia(row.changed_at) ?? "").split("T");
      step = { key, day, time: time.slice(0, 5), by: row.changed_by ? (names.staff.get(row.changed_by) ?? null) : null, reason: row.reason, lines: [] };
      steps.push(step);
    }
    step.lines.push({ id: row.id, ...headOf(row, names), days: daysOf(row), ...sidesOf(row, names) });
  }
  return steps;
}

/** Every id a page of lines names, so their names are read once. */
export function idsNamed(rows: readonly ChangeRow[]): Record<"buses" | "routes" | "stops" | "staff" | "children", string[]> {
  const found = { buses: new Set<string>(), routes: new Set<string>(), stops: new Set<string>(), staff: new Set<string>(), children: new Set<string>() };
  const add = (to: Set<string>, ...ids: (string | null)[]) => ids.forEach((id) => id && to.add(id));
  for (const row of rows) {
    add(found.buses, row.bus_id);
    add(found.routes, row.route_id);
    add(found.stops, row.stop_id);
    add(found.staff, row.changed_by);
    add(found.children, row.student_id);
    for (const side of [row.was, row.becomes]) {
      add(found.buses, ...(heldIn(side, "bus", "bus_id") ?? []).map((h) => h.value));
      for (const job of CREW_JOBS) add(found.staff, ...(heldIn(side, job, "staff_id") ?? []).map((h) => h.value));
      for (const trip of TRIPS) add(found.stops, ...(heldIn(side, trip, "stop_id") ?? []).map((h) => h.value));
    }
  }
  return { buses: [...found.buses], routes: [...found.routes], stops: [...found.stops], staff: [...found.staff], children: [...found.children] };
}
