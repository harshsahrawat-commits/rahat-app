import { describe, expect, it } from "vitest";
import { asksStop, hasNoTap, holdsUp, isOnBoard, needsForm, needsWhy, phaseOf, routesOf, safetyOf, tapsFor, tapsInPlace, tripAt, usualStop, withSaved, withTaps, type BusDay, type KeptTap, type Rider, type Safety } from "./bus-day";

// What Kavita (marshal of Bus 4) sees and can tap on one day (docs/transport.md,
// "The marshal's page"; checks 9 to 14 of the plan). Whether Rahat takes each
// of these taps is the database's answer (supabase/rls.integration.test.ts,
// "the marshal's page offers only taps that Rahat takes").

const DAY = "2027-01-04";
const at = (clock: string) => Date.parse(`${DAY}T${clock}:00+05:30`);
const stop = (id: string, name: string, to_school: string | null, to_home: string | null, route = "r1") => ({ route, routeName: route === "r1" ? "Rohini Sector 21" : "Pitampura", id, name, to_school, to_home });
const rider = (id: string, over: Partial<Rider> = {}): Rider => ({
  id, route: "r1", trip: "to_home", student: id, name: `${id[0]!.toUpperCase()}${id.slice(1)} Test`, section: "6-B", notListed: false, stop: "market", whyNot: null, isNew: false,
  needsPerson: false, state: null, mark: null, at: null, atStop: null, to: null, note: null, ...over,
});
const journey = (over: Partial<BusDay["journeys"][number]> = {}) => ({ route: "r1", trip: "to_home" as const, startedAt: at("14:00"), leftAt: null, finishedAt: null, ...over });
const day = (over: Partial<BusDay> = {}): BusDay => ({
  day: DAY, readAt: at("14:01"), stops: [stop("market", "Sector 21 market", "07:05:00", "14:40:00"), stop("temple", "Shiv temple", "07:15:00", "14:30:00")], journeys: [], riders: [], safety: [], ...over,
});
let made = 0;
const tap = (what: KeptTap["what"], over: Partial<KeptTap> = {}): KeptTap => ({ id: `tap-${++made}`, route: "r1", trip: "to_home", day: DAY, what, madeAt: at("14:05"), ...over });
const one = (d: BusDay, id: string) => d.riders.find((r) => r.id === id);

describe("a tap shows on the marshal's page before it has been sent", () => {
  it("Kavita (marshal) starts the journey and taps Aarav at 7:06 at Sector 21 market with no signal: he is on board, and the page knows it is not sent", () => {
    const morning = day({ riders: [rider("aarav", { trip: "to_school" })] });
    const start = tap("start", { trip: "to_school", madeAt: at("07:00") });
    const on = tap("on", { trip: "to_school", who: "aarav", stop: "market", madeAt: at("07:06") });
    const after = withTaps(morning, [start, on]);
    expect(phaseOf(after.journeys[0], "to_school")).toBe("on_way");
    expect(one(after, "aarav")).toMatchObject({ state: "on", mark: on.id, at: at("07:06"), atStop: "Sector 21 market", notSent: true });
  });

  it("a phone whose clock is four minutes slow still shows the right time", () => {
    const after = withTaps(day({ journeys: [journey()], riders: [rider("aarav")] }), [tap("on", { who: "aarav", madeAt: at("14:01") })], 4 * 60_000);
    expect(one(after, "aarav")!.at).toBe(at("14:05"));
  });

  it("a tap of the way to school changes nothing on the way home, and one left over from another day nothing at all", () => {
    const list = day({ journeys: [journey()], riders: [rider("aarav"), rider("aarav", { trip: "to_school" })] });
    const after = withTaps(list, [tap("on", { who: "aarav", trip: "to_school", stop: "market" }), tap("on", { who: "aarav", day: "2027-01-03" })]);
    expect(after.riders.map((r) => [r.trip, r.state])).toEqual([["to_home", null], ["to_school", "on"]]);
  });

  it("Not here in the morning is at the child's own stop, as Rahat saves it, and on the way home at none", () => {
    const list = day({ riders: [rider("aarav", { trip: "to_school" }), rider("diya")] });
    const after = withTaps(list, [tap("not_here", { who: "aarav", trip: "to_school" }), tap("not_here", { who: "diya" })]);
    expect(after.riders.map((r) => [r.id, r.state, r.atStop])).toEqual([["aarav", "not_here", "Sector 21 market"], ["diya", "not_here", null]]);
  });

  it("a child who was not on the list is on the bus by the name Kavita wrote, and not twice once Rahat knows it", () => {
    const unknown = tap("not_listed", { note: "Rohan, 4-B" });
    const after = withTaps(day({ journeys: [journey()] }), [unknown]);
    expect(one(after, unknown.id)).toMatchObject({ name: "Rohan, 4-B", student: null, notListed: true, state: "not_listed" });
    expect(isOnBoard(one(after, unknown.id)!)).toBe(true);
    expect(withTaps(after, [unknown]).riders).toHaveLength(1);
  });

  it("the way home leaves the school and is finished only when Kavita says so", () => {
    const left = tap("left", { madeAt: at("14:10") });
    const empty = tap("empty", { madeAt: at("15:00") });
    const list = day({ journeys: [journey()] });
    expect(phaseOf(list.journeys[0], "to_home")).toBe("boarding");
    expect(phaseOf(withTaps(list, [left]).journeys[0], "to_home")).toBe("on_way");
    expect(phaseOf(withTaps(list, [left, empty]).journeys[0], "to_home")).toBe("finished");
    expect(phaseOf(undefined, "to_home")).toBe("waiting");
  });

  it("once Rahat has them saved, nothing is marked as not sent", () => {
    const after = withSaved(day({ journeys: [journey()], riders: [rider("aarav")] }), [tap("on", { who: "aarav" })]);
    expect(one(after, "aarav")).toMatchObject({ state: "on", notSent: false });
  });
});

describe("what a child's name opens for Kavita (marshal of Bus 4): blood group, allergies, phones and who may collect", () => {
  const HOME = "to_home" as const;
  const SCHOOL = "to_school" as const;
  const safe = (student: string, trip: "to_school" | "to_home", allergies: string, collector: string, route = "r1"): Safety => ({
    route, trip, student, bloodGroup: "B+", allergies, phones: [{ name: `${student}'s mother`, relation: "mother", phone: "9800000001" }], mayCollect: [{ kind: "person", id: `may-${student}`, name: collector, relation: null }],
  });
  const all = [safe("diya", HOME, "Peanuts", "Meena Verma"), safe("aarav", HOME, "Dust", "Ravi Verma"), safe("diya", SCHOOL, "Peanuts, morning", "Nobody"), safe("aarav", SCHOOL, "Dust, morning", "Nobody"), safe("diya", HOME, "Peanuts, second route", "Asha Sharma", "r2")];
  const both = ["diya", "aarav", "kabir"].flatMap((id) => [rider(id), rider(id, { trip: SCHOOL })]);
  const list = day({ journeys: [journey(), journey({ trip: SCHOOL }), journey({ route: "r2" })], riders: [...both, rider("diya", { route: "r2" })], safety: all });
  const opened = (d: BusDay) => d.riders.map((r) => [r.student, r.route, r.trip, safetyOf(d, r)?.allergies ?? null]);

  it("each child's own, on each journey and route, and nothing for Kabir, for whom Rahat gave nothing", () => {
    expect(opened(list)).toEqual([
      ["diya", "r1", HOME, "Peanuts"], ["diya", "r1", SCHOOL, "Peanuts, morning"],
      ["aarav", "r1", HOME, "Dust"], ["aarav", "r1", SCHOOL, "Dust, morning"],
      ["kabir", "r1", HOME, null], ["kabir", "r1", SCHOOL, null],
      ["diya", "r2", HOME, "Peanuts, second route"],
    ]);
    expect(safetyOf(list, rider("aarav"))).toEqual(all[1]);
    expect(safetyOf(list, rider("someone", { student: null, notListed: true }))).toBeNull();
  });

  it("nothing any more once she taps Bus empty with no signal, nor when Rahat saved it and the list could not be read again; the other journeys keep theirs", () => {
    const handed = tap("handed", { who: "diya", person: "may-diya", madeAt: at("14:30") });
    const empty = tap("empty", { madeAt: at("15:00") });
    for (const after of [withTaps(list, [handed, empty]), withSaved(list, [handed, empty]), withTaps(withSaved(list, [handed]), [empty])]) {
      expect(phaseOf(after.journeys[0], HOME)).toBe("finished");
      expect(opened(after).filter(([, route, trip]) => route === "r1" && trip === HOME)).toEqual([["diya", "r1", HOME, null], ["aarav", "r1", HOME, null], ["kabir", "r1", HOME, null]]);
      expect(opened(after).flatMap(([, , , allergies]) => allergies ?? [])).toEqual(["Peanuts, morning", "Dust, morning", "Peanuts, second route"]);
      // Who took Diya still stands beside her name.
      expect(one(after, "diya")).toMatchObject({ state: "handed", to: "Meena Verma" });
    }
  });
});

describe("Undo on the marshal's page", () => {
  const list = (over: Partial<Rider>) => day({ journeys: [journey({ leftAt: at("14:10") })], riders: [rider("aarav", over)] });

  it("takes back a tap that has not been sent yet", () => {
    const on = tap("on", { who: "aarav" });
    expect(one(withTaps(list({}), [on, tap("undo", { mark: on.id })]), "aarav")).toMatchObject({ state: null, mark: null });
  });

  it("of the last tap leaves the one before it standing", () => {
    const on = tap("on", { who: "aarav" });
    const off = tap("off", { who: "aarav", stop: "market" });
    expect(one(withTaps(list({}), [on, off, tap("undo", { mark: off.id })]), "aarav")).toMatchObject({ state: "on", mark: on.id });
  });

  it("of a saved tap puts a child who got off back on the bus, and one who got on back to no tap", () => {
    const undo = tap("undo", { mark: "m1" });
    expect(one(withTaps(list({ state: "off", mark: "m1", atStop: "Sector 21 market" }), [undo]), "aarav")).toMatchObject({ state: "on", mark: null, atStop: null });
    expect(one(withTaps(list({ state: "handed", mark: "m1", to: "Meena Verma" }), [undo]), "aarav")).toMatchObject({ state: "on", to: null });
    expect(one(withTaps(list({ state: "on", mark: "m1" }), [undo]), "aarav")).toMatchObject({ state: null });
    expect(one(withTaps(list({ state: "not_here", mark: "m1" }), [undo]), "aarav")).toMatchObject({ state: null });
  });

  it("of a child written down as not on the list takes the child off the page, and an undo of an older tap changes nothing", () => {
    expect(withTaps(list({ state: "not_listed", notListed: true, student: null, mark: "m1" }), [tap("undo", { mark: "m1" })]).riders).toEqual([]);
    expect(one(withTaps(list({ state: "off", mark: "m2" }), [tap("undo", { mark: "m1" })]), "aarav")).toMatchObject({ state: "off", mark: "m2" });
  });
});

describe("what the marshal can tap for a child", () => {
  const usual = (over: Partial<Rider>, phase: "waiting" | "boarding" | "on_way" | "finished") => tapsFor(rider("diya", over), phase).usual;

  it("nothing before Start, and nothing once the bus is empty", () => {
    expect(tapsFor(rider("diya"), "waiting")).toEqual({ usual: [], rarer: [] });
    expect(tapsFor(rider("diya", { state: "on" }), "finished")).toEqual({ usual: [], rarer: [] });
  });

  it("On board or Not here for a child who should be on the bus; only On board for one who is not riding, or was not here", () => {
    expect(usual({}, "boarding")).toEqual(["on", "not_here"]);
    expect(usual({ whyNot: "not_riding" }, "boarding")).toEqual(["on"]);
    expect(usual({ state: "not_here" }, "on_way")).toEqual(["on"]);
  });

  it("nothing for a child whose family collected them early, because Rahat takes no On board for one who has gone home", () => {
    expect(usual({ whyNot: "collected" }, "boarding")).toEqual([]);
    expect(usual({ whyNot: "collected", state: "not_here" }, "boarding")).toEqual([]);
    expect(tapsFor(rider("diya", { whyNot: "collected", state: "on", needsPerson: true }), "on_way").usual).toEqual(["handed", "nobody_came"]);
  });

  it("Got off at the school for whoever is on board in the morning", () => {
    expect(tapsFor(rider("diya", { trip: "to_school", state: "on" }), "on_way")).toEqual({ usual: ["off"], rarer: [] });
    expect(tapsFor(rider("diya", { trip: "to_school", state: "not_listed", student: null }), "on_way")).toEqual({ usual: ["off"], rarer: [] });
  });

  it("a small child is handed to a person or nobody came, never simply off the bus", () => {
    expect(tapsFor(rider("diya", { state: "on", needsPerson: true }), "on_way")).toEqual({ usual: ["handed", "nobody_came"], rarer: ["back_at_school"] });
    expect(usual({ state: "on" }, "on_way")).toEqual(["off"]);
  });

  it("a child for whom nobody came is handed over later or back at school, and cannot be marked as got off", () => {
    const { usual: now, rarer } = tapsFor(rider("aarav", { state: "nobody_came" }), "on_way");
    expect([...now, ...rarer]).toEqual(["handed", "back_at_school"]);
  });

  it("before the bus leaves, a child on board can only be handed to a parent at the school", () => {
    expect(tapsFor(rider("diya", { state: "on" }), "boarding")).toEqual({ usual: [], rarer: ["handed"] });
  });

  it("a child who got off, was handed over or is back at school has nothing left to tap", () => {
    for (const state of ["off", "handed", "back_at_school"] as const) expect(tapsFor(rider("diya", { state }), "on_way"), state).toEqual({ usual: [], rarer: [] });
  });

  it("only a child who should be on the bus and has no tap holds it up", () => {
    expect(hasNoTap(rider("diya"))).toBe(true);
    expect(hasNoTap(rider("diya", { whyNot: "absent" }))).toBe(false);
    expect(hasNoTap(rider("diya", { state: "not_here" }))).toBe(false);
  });
});

describe("the stop of a tap, and when it needs a reason", () => {
  it("a child gets off at their own stop with no reason, and at another stop only with one", () => {
    const aarav = rider("aarav", { state: "on" });
    expect(usualStop(aarav, "off", "on_way")).toBe("market");
    expect(needsWhy(aarav, "off", "market")).toBe(false);
    expect(needsWhy(aarav, "off", "temple")).toBe(true);
    expect(needsWhy(aarav, "handed", "temple")).toBe(true);
    expect(needsWhy(aarav, "nobody_came", "temple")).toBe(false);
  });

  it("in the morning a child gets on at a stop and off at the school; anywhere before it needs a reason", () => {
    const aarav = rider("aarav", { trip: "to_school", state: "on" });
    expect(usualStop(aarav, "on", "on_way")).toBe("market");
    expect(usualStop(aarav, "off", "on_way")).toBeNull();
    expect(needsWhy(aarav, "off", null)).toBe(false);
    expect(needsWhy(aarav, "off", "market")).toBe(true);
  });

  it("on the way home a child gets on at the school, and one with no stop of their own is asked about", () => {
    expect(usualStop(rider("aarav"), "on", "boarding")).toBeNull();
    expect(usualStop(rider("aarav", { state: "on" }), "handed", "boarding")).toBeNull();
    const unknown = rider("tap", { student: null, stop: null, notListed: true, state: "not_listed" });
    expect(usualStop(unknown, "off", "on_way")).toBeUndefined();
    expect(needsWhy(unknown, "off", "market")).toBe(true);
  });
});

describe("when one tap is not enough", () => {
  it("one tap does On board, Not here, Nobody came and Got off at the child's own stop", () => {
    const aarav = rider("aarav", { state: "on" });
    expect(needsForm(rider("aarav"), "on", "boarding")).toBe(false);
    expect(needsForm(rider("aarav"), "not_here", "boarding")).toBe(false);
    expect(needsForm(aarav, "nobody_came", "on_way")).toBe(false);
    expect(needsForm(aarav, "off", "on_way")).toBe(false);
    expect(needsForm(rider("aarav", { trip: "to_school" }), "on", "on_way")).toBe(false);
  });

  it("Kavita says to whom a child is handed, who took one back at the school, and where one with no stop of their own gets on or off", () => {
    const aarav = rider("aarav", { state: "on" });
    expect(needsForm(aarav, "handed", "on_way")).toBe(true);
    expect(needsForm(aarav, "back_at_school", "on_way")).toBe(true);
    expect(needsForm(rider("tap", { student: null, stop: null, notListed: true, state: "not_listed" }), "off", "on_way")).toBe(true);
    expect(needsForm(rider("kabir", { trip: "to_school", stop: null }), "on", "on_way")).toBe(true);
  });

  it("the stop can be changed for a child who gets on in the morning, and for one who gets off or is handed over on the way home, and nowhere else", () => {
    const home = rider("aarav", { state: "on" });
    const morning = rider("aarav", { trip: "to_school" });
    expect((["off", "handed", "nobody_came", "back_at_school"] as const).filter((what) => asksStop(home, what, "on_way"))).toEqual(["off", "handed"]);
    expect(asksStop(home, "handed", "boarding")).toBe(false);
    expect(asksStop(rider("aarav"), "on", "boarding")).toBe(false);
    expect(asksStop(morning, "on", "on_way")).toBe(true);
    expect(asksStop(morning, "not_here", "on_way")).toBe(false);
    expect(asksStop(rider("kabir", { state: "on", stop: null }), "nobody_came", "on_way")).toBe(true);
  });
});

describe("where a child's taps stand", () => {
  const inPlace = (over: Partial<Rider>, phase: "boarding" | "on_way", atStop = true) => {
    const { row, under } = tapsInPlace(rider("aarav", over), phase, atStop);
    return [row, under.map((u) => (u.otherStop ? `${u.what} at another stop` : u.what))];
  };

  it("in the morning On board and Not here are one press, and On board at another stop is under the name", () => {
    expect(inPlace({ trip: "to_school" }, "on_way")).toEqual([["on", "not_here"], ["on at another stop"]]);
  });

  it("Got off in the morning is under the name while the child stands at a stop, and one press at the school, where a stop before it can still be named", () => {
    expect(inPlace({ trip: "to_school", state: "on" }, "on_way")).toEqual([[], ["off"]]);
    expect(inPlace({ trip: "to_school", state: "on" }, "on_way", false)).toEqual([["off"], ["off at another stop"]]);
  });

  it("on the way home a bigger child gets off in one press, and at another stop, to a person or back at school under the name", () => {
    expect(inPlace({ state: "on" }, "on_way")).toEqual([["off"], ["off at another stop", "handed", "nobody_came", "back_at_school"]]);
  });

  it("Hand over asks for the stop itself, so a small child has no second Hand over under the name", () => {
    expect(inPlace({ state: "on", needsPerson: true }, "on_way")).toEqual([["handed", "nobody_came"], ["back_at_school"]]);
    expect(inPlace({}, "boarding", false)).toEqual([["on", "not_here"], []]);
  });
});

describe("what still holds the bus up", () => {
  const list = [rider("aarav", { state: "on" }), rider("diya"), rider("kabir", { state: "not_here" }), rider("meera", { whyNot: "absent" }), rider("rohan", { state: "handed" })];

  it("Set off waits for each child who should be on the bus and has no tap", () => {
    expect(holdsUp(list, "left").map((r) => r.id)).toEqual(["diya"]);
  });

  it("Bus empty waits for them and for each child still on board", () => {
    expect(holdsUp(list, "empty").map((r) => r.id)).toEqual(["aarav", "diya"]);
    expect(holdsUp(list.filter((r) => r.id !== "aarav" && r.id !== "diya"), "empty")).toEqual([]);
  });
});

describe("the bus's routes on one day", () => {
  it("stops stand in the order the bus reaches them, each way, with their children by name and whoever has no stop apart", () => {
    const riders = [rider("diya", { stop: "temple" }), rider("aarav"), rider("bina", { stop: "temple" }), rider("x", { stop: null, notListed: true, state: "not_listed", name: "Rohan, 4-B" })];
    const [route] = routesOf(day({ riders, journeys: [journey()] }), "to_home");
    expect(route!.stops.map((s) => [s.name, s.at, s.riders.map((r) => r.id)])).toEqual([["Shiv temple", "14:30", ["bina", "diya"]], ["Sector 21 market", "14:40", ["aarav"]]]);
    expect(route!.others.map((r) => r.name)).toEqual(["Rohan, 4-B"]);
    expect(route!.byName.map((r) => r.id)).toEqual(["aarav", "bina", "diya", "x"]);
    expect(route!.phase).toBe("boarding");
    expect(routesOf(day({ riders }), "to_school")[0]!.stops.map((s) => s.name)).toEqual(["Sector 21 market", "Shiv temple"]);
  });

  it("a bus that runs two routes shows them apart, the earlier first, and none on a journey it does not make", () => {
    const stops = [...day().stops, stop("lake", "Lake view", "06:30:00", null, "r2")];
    expect(routesOf(day({ stops }), "to_school").map((r) => r.name)).toEqual(["Pitampura", "Rohini Sector 21"]);
    expect(routesOf(day({ stops }), "to_home").map((r) => r.name)).toEqual(["Rohini Sector 21"]);
  });

  it("New stands beside a child who is new to the route, and beside nobody when everyone is", () => {
    const news = (...riders: Rider[]) => routesOf(day({ riders }), "to_home")[0]!.byName.filter((r) => r.isNew).map((r) => r.id);
    expect(news(rider("aarav"), rider("diya", { isNew: true }))).toEqual(["diya"]);
    expect(news(rider("aarav", { isNew: true }), rider("diya", { isNew: true }))).toEqual([]);
  });
});

describe("the journey Your bus opens on", () => {
  it("the way to school until an hour after its last stop, then the way home", () => {
    expect(tripAt(day(), "06:40")).toBe("to_school");
    expect(tripAt(day(), "08:15")).toBe("to_school");
    expect(tripAt(day(), "08:16")).toBe("to_home");
  });

  it("the journey the bus is on, however late it runs, and not one that is finished", () => {
    const morning = { ...journey(), trip: "to_school" as const, startedAt: at("07:00") };
    expect(tripAt(day({ journeys: [morning] }), "09:30")).toBe("to_school");
    expect(tripAt(day({ journeys: [{ ...morning, finishedAt: at("07:40") }] }), "08:16")).toBe("to_home");
    expect(tripAt(day({ journeys: [morning, journey()] }), "14:05")).toBe("to_home");
  });

  it("the only way there is when the bus runs one way", () => {
    expect(tripAt(day({ stops: [stop("a", "A", "07:00:00", null)] }), "15:00")).toBe("to_school");
    expect(tripAt(day({ stops: [stop("a", "A", null, "14:00:00")] }), "06:00")).toBe("to_home");
  });
});
