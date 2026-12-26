/**
 * A school's buses as the Transport pages show them (docs/transport.md): who
 * drives a bus today, who its marshal is, and who is to have either job next;
 * which bus runs a route and when it is at each stop, today and on the days a
 * change is planned for. Built from the rows the database answers
 * (lib/transport/reads.ts).
 *
 * Pure, so it is tested without a database.
 */

import { addDays } from "@/lib/calendar/days";
import { PRESET_POST_TITLES } from "@/lib/school/presets";
import type { CrewJob, Trip } from "./form";

/** One turn on a bus as bus_crew_of() answers it: from a day, until a day or open. */
export type CrewTurn = { busId: string; job: CrewJob; staffId: string; from: string; to: string | null };

/** A person's turn with their name. */
export type NamedTurn = { staffId: string; name: string; from: string; to: string | null };

/** A job on a bus today, and the turns to come. */
export type JobView = { now: NamedTurn | null; next: NamedTurn[] };

/** Who has a job on a bus on `today`, and who is to have it later, earliest first. */
export function jobOn(turns: readonly CrewTurn[], names: ReadonlyMap<string, string>, busId: string, job: CrewJob, today: string): JobView {
  const mine = turns
    .filter((t) => t.busId === busId && t.job === job && (t.to === null || t.to >= today))
    .sort((a, b) => a.from.localeCompare(b.from))
    .map((t) => ({ staffId: t.staffId, name: names.get(t.staffId) ?? "", from: t.from, to: t.to }));
  return { now: mine.find((t) => t.from <= today) ?? null, next: mine.filter((t) => t.from > today) };
}

/** Names as people number their buses: Bus 4 before Bus 10. */
export function byBusName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, "en-IN", { numeric: true, sensitivity: "base" });
}

/** A colleague who can be put on a bus: whoever works at the school today or is to join. */
export type BusStaff = {
  id: string;
  name: string;
  post: string | null;
  /** Holds one of the school's bus titles (Driver, Conductor, Bus Attendant, Marshal). */
  busTitle: boolean;
  /** The bus they are on today or from a coming day, when there is one. */
  onBus: string | null;
};

/** The keys Rahat gives the bus titles it ships, a driver's and a marshal's, whatever a school renames them. */
export const BUS_TITLES: readonly string[] = PRESET_POST_TITLES.filter((d) => d.kind === "driver" || d.kind === "marshal").map((d) => d.key);

export type StaffSource = {
  id: string;
  full_name: string | null;
  left_on: string | null;
  staff_designations: { name: string | null; built_in_key: string | null } | null;
};

/**
 * The people to choose a driver or marshal from, by name: those with a bus
 * title and everyone else. Someone whose last day has passed, or with no name
 * yet, is left out.
 */
export function staffToChoose(rows: readonly StaffSource[], turns: readonly CrewTurn[], buses: readonly { id: string; name: string }[], today: string): BusStaff[] {
  const busName = new Map(buses.map((b) => [b.id, b.name]));
  const onBus = new Map<string, string>();
  for (const t of [...turns].sort((a, b) => a.from.localeCompare(b.from))) {
    if ((t.to === null || t.to >= today) && !onBus.has(t.staffId)) onBus.set(t.staffId, busName.get(t.busId) ?? "");
  }
  return rows
    .filter((r) => (r.left_on === null || r.left_on >= today) && (r.full_name ?? "").trim() !== "")
    .map((r) => ({
      id: r.id,
      name: r.full_name!.trim(),
      post: r.staff_designations?.name?.trim() || null,
      busTitle: BUS_TITLES.includes(r.staff_designations?.built_in_key ?? ""),
      onBus: onBus.get(r.id) || null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

// ─── what stands today, and what is planned ─────────────────────────────────

/** Something that holds from a day, until a day or open: a route's bus, a stop's time. */
export type Span<V> = { from: string; to: string | null; value: V };

/** What holds today and what follows it, with no day left out: null on the days nothing holds. */
export type Ahead<V> = { now: Span<V | null>; next: Span<V | null>[] };

/**
 * The spans from `today` on, in order, with the days between them written out:
 * a route with no bus from 11 to 15 January says so, rather than leaving Mr
 * Khan (Transport in-charge) to work it out from two dates. The database never
 * holds two on one day.
 */
export function ahead<V>(spans: readonly Span<V>[], today: string): Ahead<V> {
  const all: Span<V | null>[] = [];
  // The first day not yet written out; null once a span has no last day.
  let open: string | null = today;
  for (const span of [...spans].sort((a, b) => a.from.localeCompare(b.from))) {
    if (open === null || (span.to !== null && span.to < open)) continue;
    if (span.from > open) all.push({ from: open, to: addDays(span.from, -1), value: null });
    all.push(span);
    open = span.to === null ? null : addDays(span.to, 1);
  }
  if (open !== null) all.push({ from: open, to: null, value: null });
  const [now, ...next] = all as [Span<V | null>, ...Span<V | null>[]];
  return { now, next };
}

/** What holds on one day from today on; null when nothing does. */
export function onDay<V>(what: Ahead<V>, day: string): V | null {
  return [what.now, ...what.next].find((s) => s.from <= day && (s.to === null || s.to >= day))?.value ?? null;
}

/** What holds first, today or on a day to come; null when nothing ever does. */
export function firstOf<V>(what: Ahead<V>): V | null {
  return [what.now, ...what.next].find((s) => s.value !== null)?.value ?? null;
}

/** A stop with its time on each journey, "07:05" (lib/timetable/times.ts, shortTime), today and as planned. */
export type Stop = { id: string; name: string; times: Record<Trip, Ahead<string>> };

/**
 * The stops in the order the bus reaches them on the way to school; a stop
 * used only on the way home comes after them, in the order of the way home.
 * For one `day`, by that day's times: the days the road is dug up can swap two
 * stops. With no day, a stop that is not used yet goes by its first planned
 * time.
 */
export function stopsInOrder(stops: readonly Stop[], day?: string): Stop[] {
  const first = (stop: Stop, trip: Trip) => (day === undefined ? firstOf(stop.times[trip]) : onDay(stop.times[trip], day));
  const by = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a.localeCompare(b));
  return [...stops].sort(
    (a, b) =>
      by(first(a, "to_school"), first(b, "to_school")) || by(first(a, "to_home"), first(b, "to_home")) || a.name.localeCompare(b.name, "en-IN"),
  );
}

/** A route in use: its name, how many stops it has, and which bus runs it, by id. */
export type Route = { id: string; name: string; stopCount: number; bus: Ahead<string> };

/** The routes a bus runs today or is to run, each with all the days it does: Bus 4 up to 10 January, and again from the 16th once it is back from the workshop. */
export function routesOf(busId: string, routes: readonly Route[]): { route: Route; when: Span<string | null>[] }[] {
  return routes.flatMap((route) => {
    const when = [route.bus.now, ...route.bus.next].filter((s) => s.value === busId);
    return when.length > 0 ? [{ route, when }] : [];
  });
}
