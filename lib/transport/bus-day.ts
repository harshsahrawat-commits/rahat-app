/**
 * One day of a driver's or marshal's own bus: who should be on it, who is, and
 * what Kavita (marshal of Bus 4) can tap next (docs/transport.md, "The
 * marshal's taps"). The database keeps every rule of a tap itself (bus_tap(),
 * migration 20261224030000). They are worked out here again only so that her
 * page answers at a stop with no signal, before the tap has been sent; a test
 * on a real database compares the two (supabase/rls.integration.test.ts, "the
 * marshal's page offers only taps that Rahat takes").
 *
 * Pure: no clock, no storage and no network.
 */

import { shortTime } from "@/lib/timetable/times";
import { TRIPS, type Trip } from "./form";

/** What a tap says, as the database names it. */
export type TapWhat = "start" | "left" | "empty" | "undo" | ChildTap | "not_listed";
export type ChildTap = "on" | "off" | "handed" | "not_here" | "nobody_came" | "back_at_school";
/** Where a child's last tap leaves them. */
export type RiderState = ChildTap | "not_listed";

/** A tap as the phone keeps it until Rahat has answered. Ids only: no child's name is left on the phone. */
export type KeptTap = {
  /** Made by the phone, so that a tap sent twice is saved once. */
  id: string;
  route: string;
  trip: Trip;
  /** The day of the journey, not of the phone's clock. */
  day: string;
  what: TapWhat;
  /** The phone's clock when it was tapped, in milliseconds; only the time gone by since is ever sent. */
  madeAt: number;
  /** When Rahat last answered before this tap, by its own clock, and how far that was ahead of the phone's. */
  heard?: { at: number; ahead: number };
  who?: string;
  stop?: string;
  guardian?: string;
  person?: string;
  with?: string;
  note?: string;
  mark?: string;
};

export type StopOfBus = { route: string; routeName: string; id: string; name: string; to_school: string | null; to_home: string | null };
export type JourneyToday = { route: string; trip: Trip; startedAt: number; leftAt: number | null; finishedAt: number | null };

/** A child on one journey's list, and whoever got on without being on it. */
export type Rider = {
  /** The child, or the tap that let a child on who was not on the list. */
  id: string;
  route: string;
  trip: Trip;
  /** Null while nobody has said who a child is who was not on the list. */
  student: string | null;
  name: string;
  section: string | null;
  notListed: boolean;
  stop: string | null;
  /** Why the child is not expected on this journey; null for one who should be on it. */
  whyNot: string | null;
  isNew: boolean;
  needsPerson: boolean;
  state: RiderState | null;
  /** The tap that says so, which is the one an Undo takes back. */
  mark: string | null;
  at: number | null;
  atStop: string | null;
  to: string | null;
  note: string | null;
  /** The last tap is still on the phone. */
  notSent?: boolean;
};

export type Collector = { kind: "guardian" | "person"; id: string; name: string; relation: string | null };
/** What keeps one child safe on the road; the database gives it to the marshal only while the journey is on. */
export type Safety = {
  route: string;
  trip: Trip;
  student: string;
  bloodGroup: string | null;
  allergies: string | null;
  phones: { name: string; relation: string | null; phone: string }[];
  mayCollect: Collector[];
};

export type BusDay = {
  /** The day the list is for, "2027-01-04". */
  day: string;
  /** Rahat's own clock when it was read, in milliseconds. */
  readAt: number;
  stops: StopOfBus[];
  journeys: JourneyToday[];
  riders: Rider[];
  safety: Safety[];
};

const ON_BOARD: ReadonlySet<RiderState | null> = new Set<RiderState>(["on", "not_listed", "nobody_came"]);
export const isOnBoard = (rider: Pick<Rider, "state">) => ON_BOARD.has(rider.state);
/** A child who should be on the bus and has no tap: the bus does not leave, and no journey ends, before each has one. */
export const hasNoTap = (rider: Pick<Rider, "state" | "whyNot">) => rider.state === null && rider.whyNot === null;

/** Where a child was before the tap an Undo takes back, until Rahat has answered with the record itself. */
const BEFORE: Record<RiderState, RiderState | null> = { on: null, not_here: null, not_listed: null, off: "on", handed: "on", nobody_came: "on", back_at_school: "on" };

/**
 * The day as it stands with the taps Rahat has not answered yet, in the order
 * they were made. `ahead` is how far Rahat's clock is ahead of the phone's, so
 * that a phone whose clock is wrong still shows the right time.
 */
export function withTaps(day: BusDay, taps: readonly KeptTap[], ahead = 0): BusDay {
  const todays = taps.filter((t) => t.day === day.day);
  if (todays.length === 0) return day;
  const undone = new Set(todays.flatMap((t) => (t.what === "undo" && t.mark ? [t.mark] : [])));
  const stopName = new Map(day.stops.map((s) => [s.id, s.name]));
  let { journeys, riders } = day;

  for (const tap of todays) {
    if (undone.has(tap.id)) continue;
    const at = tap.madeAt + ahead;
    const same = (x: { route: string; trip: Trip }) => x.route === tap.route && x.trip === tap.trip;

    if (tap.what === "start") {
      if (!journeys.some(same)) journeys = [...journeys, { route: tap.route, trip: tap.trip, startedAt: at, leftAt: null, finishedAt: null }];
    } else if (tap.what === "left" || tap.what === "empty") {
      const ends = tap.what === "left" ? "leftAt" : "finishedAt";
      journeys = journeys.map((j) => (same(j) && j[ends] === null ? { ...j, [ends]: at } : j));
    } else if (tap.what === "undo") {
      riders = riders.flatMap((r): Rider[] => {
        if (!same(r) || r.mark === null || r.mark !== tap.mark || r.state === null) return [r];
        if (r.state === "not_listed") return [];
        return [{ ...r, state: BEFORE[r.state], mark: null, at: null, atStop: null, to: null, note: null, notSent: true }];
      });
    } else {
      const nameOf = (stop: string | null | undefined) => (stop ? (stopName.get(stop) ?? null) : null);
      const last = { state: tap.what, mark: tap.id, at, atStop: nameOf(tap.stop), note: tap.note ?? null, notSent: true };
      if (tap.what === "not_listed") {
        // Sent and answered in the same moment as a new list, it is on that list already.
        if (riders.some((r) => r.id === tap.id)) continue;
        const child = { id: tap.id, route: tap.route, trip: tap.trip, student: null, name: tap.note ?? "", section: null, notListed: true };
        riders = [...riders, { ...child, stop: null, whyNot: null, isNew: false, needsPerson: false, to: null, ...last }];
      } else {
        // Not here and Nobody came are saved at the child's own stop, whatever the tap says; on the way home a child is missing at the school.
        const own = (r: Rider) => (tap.what === "not_here" ? { atStop: nameOf(tap.trip === "to_school" ? r.stop : null) } : tap.what === "nobody_came" ? { atStop: nameOf(r.stop ?? tap.stop) } : {});
        riders = riders.map((r) => (same(r) && r.id === tap.who && r.mark !== tap.id ? { ...r, ...last, ...own(r), to: toWhom(day, r, tap) } : r));
      }
    }
  }
  return { ...day, journeys, riders };
}

/** The same once Rahat has saved them and the day itself could not be read again yet: nothing of theirs is still on the phone. */
export function withSaved(day: BusDay, taps: readonly KeptTap[], ahead = 0): BusDay {
  const after = withTaps(day, taps, ahead);
  return { ...after, riders: after.riders.map((r) => (r.notSent ? { ...r, notSent: false } : r)) };
}

function toWhom(day: BusDay, rider: Rider, tap: KeptTap): string | null {
  if (tap.what === "back_at_school") return tap.with ?? null;
  const id = tap.guardian ?? tap.person;
  return id ? (safetyOf(day, rider)?.mayCollect.find((c) => c.id === id)?.name ?? null) : null;
}

/**
 * What keeps this child safe, while the child's journey is on. The last list
 * the phone read still holds it after a Bus empty made with no signal, but
 * bus_safety() answers nothing for a journey that is over, so neither does this.
 */
export function safetyOf(day: BusDay, rider: Rider): Safety | null {
  const journey = day.journeys.find((j) => j.route === rider.route && j.trip === rider.trip);
  if (!journey || journey.finishedAt !== null) return null;
  return day.safety.find((s) => s.route === rider.route && s.trip === rider.trip && s.student === rider.student) ?? null;
}

/**
 * How far a journey has come: `waiting` before Start; `boarding` on the way
 * home, while the children get on at the school; `on_way`; `finished`.
 */
export type Phase = "waiting" | "boarding" | "on_way" | "finished";

export function phaseOf(journey: JourneyToday | undefined, trip: Trip): Phase {
  if (!journey) return "waiting";
  if (journey.finishedAt !== null) return "finished";
  return trip === "to_home" && journey.leftAt === null ? "boarding" : "on_way";
}

/** Whether a child's last tap can still be taken back: only while the journey is on. */
export const canUndo = (rider: Pick<Rider, "mark">, phase: Phase) => rider.mark !== null && (phase === "boarding" || phase === "on_way");

/** What the marshal can tap for one child now: the usual taps, and the rarer ones that stand under the child's name. */
export function tapsFor(rider: Rider, phase: Phase): { usual: ChildTap[]; rarer: ChildTap[] } {
  if (phase === "waiting" || phase === "finished") return { usual: [], rarer: [] };
  if (!isOnBoard(rider)) {
    // Gone home with their family already: the page drops the name at its next read.
    if (rider.whyNot === "collected") return { usual: [], rarer: [] };
    if (rider.state === null) return { usual: rider.whyNot === null ? ["on", "not_here"] : ["on"], rarer: [] };
    return { usual: rider.state === "not_here" ? ["on"] : [], rarer: [] };
  }
  if (rider.trip === "to_school") return { usual: ["off"], rarer: [] };
  // Before the bus leaves, a parent can still take the child at the school.
  if (phase === "boarding") return { usual: [], rarer: rider.student === null ? [] : ["handed"] };
  if (rider.state === "nobody_came") return { usual: rider.student === null ? ["back_at_school"] : ["handed", "back_at_school"], rarer: [] };
  if (rider.student === null) return { usual: ["off"], rarer: ["back_at_school"] };
  if (rider.needsPerson) return { usual: ["handed", "nobody_came"], rarer: ["back_at_school"] };
  return { usual: ["off"], rarer: ["handed", "nobody_came", "back_at_school"] };
}

/** Whether a child who gets off, or is handed over, at this stop needs a reason written down; null is the school. */
export function needsWhy(rider: Rider, what: ChildTap, stop: string | null): boolean {
  if (what !== "off" && what !== "handed") return false;
  if (rider.trip === "to_school") return stop !== null;
  return rider.student === null || (stop !== null && rider.stop !== null && stop !== rider.stop);
}

/**
 * The stop a tap is saved with when the marshal says no other: the child's own.
 * On the way home a child gets on at the school, and on the way there gets off
 * at it. A child with no stop of their own is asked about (undefined).
 */
export function usualStop(rider: Rider, what: ChildTap, phase: Phase): string | null | undefined {
  const atSchool = rider.trip === "to_school" ? what === "off" : what === "on" || phase === "boarding" || what === "back_at_school";
  if (atSchool || what === "not_here") return null;
  return rider.stop ?? undefined;
}

/** Whether the marshal can say at which stop: not where the school or the child's own stop is the only answer Rahat keeps. */
export function asksStop(rider: Rider, what: ChildTap, phase: Phase): boolean {
  if (what === "on") return rider.trip === "to_school";
  if (what === "off") return true;
  if (what === "handed") return phase !== "boarding";
  return what === "nobody_came" && rider.stop === null;
}

/** Whether a tap needs a word more than the tap itself: to whom, at which stop, or why. */
export function needsForm(rider: Rider, what: ChildTap, phase: Phase): boolean {
  if (what === "handed" || what === "back_at_school") return true;
  const stop = usualStop(rider, what, phase);
  return stop === undefined || needsWhy(rider, what, stop);
}

/**
 * Where a child's taps stand: `row`, to press in one go, and `under` the
 * child's name. A tap in the row that can also be made at another stop stands
 * under the name once more, as "Other stop". In the morning everyone gets off
 * at the school, so at a stop Got off is a rare one.
 */
export function tapsInPlace(rider: Rider, phase: Phase, atStop: boolean): { row: ChildTap[]; under: { what: ChildTap; otherStop: boolean }[] } {
  const { usual, rarer } = tapsFor(rider, phase);
  const row = usual.filter((what) => !(what === "off" && rider.trip === "to_school" && atStop));
  const again = row.filter((what) => asksStop(rider, what, phase) && !needsForm(rider, what, phase));
  const rare = [...usual.filter((what) => !row.includes(what)), ...rarer];
  return { row, under: [...again.map((what) => ({ what, otherStop: true })), ...rare.map((what) => ({ what, otherStop: false }))] };
}

/** The children for whom the bus cannot leave the school yet, or is not empty yet. */
export function holdsUp(riders: readonly Rider[], what: "left" | "empty"): Rider[] {
  return riders.filter((r) => hasNoTap(r) || (what === "empty" && isOnBoard(r)));
}

export type StopWithRiders = { id: string; name: string; at: string; riders: Rider[] };
/** One route on one journey: its stops in the order the bus reaches them, each with its children. */
export type RouteToday = {
  id: string;
  name: string;
  trip: Trip;
  phase: Phase;
  journey: JourneyToday | undefined;
  stops: StopWithRiders[];
  /** On this bus with no stop of its own: a child who was not on the list. */
  others: Rider[];
  /** Everyone of the journey by name, for the school gate, where they come in no order. */
  byName: Rider[];
};

/**
 * The routes the bus runs one way, the earlier first. On a route where every
 * child is new (a school's first week, or a bus that takes over another's
 * route) nobody is marked New, because there the mark tells nothing.
 */
export function routesOf(day: BusDay, trip: Trip): RouteToday[] {
  const inOrder = day.stops
    .flatMap((s) => (s[trip] === null ? [] : [{ ...s, at: shortTime(s[trip]) }]))
    .sort((a, b) => a.at.localeCompare(b.at) || a.name.localeCompare(b.name, "en-IN"));
  return [...new Map(inOrder.map((s) => [s.route, s.routeName]))].map(([id, name]) => {
    const journey = day.journeys.find((j) => j.route === id && j.trip === trip);
    const on = day.riders.filter((r) => r.route === id && r.trip === trip);
    const allNew = on.every((r) => r.isNew || r.notListed);
    const byName = on.map((r) => (allNew ? { ...r, isNew: false } : r)).sort((a, b) => a.name.localeCompare(b.name, "en-IN"));
    const stops = inOrder.filter((s) => s.route === id).map((s) => ({ id: s.id, name: s.name, at: s.at, riders: byName.filter((r) => r.stop === s.id) }));
    const others = byName.filter((r) => !stops.some((s) => s.id === r.stop));
    return { id, name, trip, phase: phaseOf(journey, trip), journey, stops, others, byName };
  });
}

/** How long after its last stop the way to school is still the one shown. */
const ARRIVING_MINUTES = 60;

const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

/**
 * The journey the page opens on at a time of day in India, "HH:MM": the one
 * the bus is on; else the way to school until an hour after its last stop,
 * then the way home.
 */
export function tripAt(day: Pick<BusDay, "stops" | "journeys">, clock: string): Trip {
  const on = day.journeys.filter((j) => j.finishedAt === null).sort((a, b) => b.startedAt - a.startedAt)[0];
  if (on) return on.trip;
  const [pickUps, drops] = TRIPS.map((trip) => day.stops.flatMap((s) => (s[trip] === null ? [] : [minutes(s[trip])])));
  if (drops!.length === 0) return "to_school";
  return pickUps!.length > 0 && minutes(clock) <= Math.max(...pickUps!) + ARRIVING_MINUTES ? "to_school" : "to_home";
}
