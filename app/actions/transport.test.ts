import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses, type MockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * The Transport pages' saves (docs/transport.md, part 2), with Supabase and
 * "who is asking" mocked. The database's own rules (who may write, seats that
 * never fall below the children riding, one person on one bus) are proven in
 * the tenant-isolation suite ("Transport:"); here: what is asked of the
 * database, what is refused before asking, and the words each answer brings.
 */

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// A school day before the changes below.
vi.mock("@/lib/attendance/register", () => ({ todayInIndia: () => "2026-12-22" }));

import { addBus, addRoute, addStop, changeBus, changeRoute, changeStop, moveChildren, placeChild, removeBus, removeRoute, removeStop, setBusCrew, setRouteBus, setStopTimes, takeChildOff } from "./transport";
import { TRANSPORT_ERRORS, TRANSPORT_WORDS } from "@/lib/transport/words";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const BUS = id(4);
const BUS_9 = id(9);
const ROUTE = id(21);
const STOP = id(31);
const SURESH = id(41);
const AARAV = id(51);
const DIYA = id(52);
const RIYA = id(53);

/** Bus 4 and its route are still in use, unless a test says otherwise: a refused save looks (answerOn). */
const IN_USE: MockResponses = { "buses.select": { data: [{ id: BUS }] }, "bus_routes.select": { data: [{ id: ROUTE }] } };

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "khan" }, responses: { ...IN_USE, ...responses } });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, userId: "khan", slug: "nextgen" } });
  return supabase;
}

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

/** What a save asked a table to write: the values of each insert or update. */
const written = (supabase: MockSupabase, table: string, method: "insert" | "update") =>
  supabase.callsFor(table).filter((c) => c.method === method).map((c) => c.args[0]);

/** Every write and every database function a save asked for; the look whether its bus or route is still in use is none. */
const changesAsked = (supabase: MockSupabase) => supabase.calls.filter((c) => c.table.startsWith("rpc.") || ["insert", "update", "upsert", "delete"].includes(c.method));

/** What a save asked a database function. */
const asked = (supabase: MockSupabase, fn: string) => supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0]);

/** The page a save opens next, without its `n`, a mark new on every save so the page always loads again (#252). */
async function landing(run: Promise<string>): Promise<string> {
  const to = new URL(await run, "https://rahat.test");
  expect(to.searchParams.get("n")).toMatch(/^[0-9a-z]+$/);
  to.searchParams.delete("n");
  return `${to.pathname}${to.search}${to.hash}`;
}

const MARKET = { name: "Sector 21 market", to_school: "07:05", to_home: "14:35", from: "2027-01-04" };
const BUS_4 = { name: " Bus 4 ", plate: "dl 1p c 4321", seats: "48" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Mr Khan (Transport in-charge) keeps the school's buses", () => {
  it("check 1: he writes down Bus 4 with 48 seats, and its page opens", async () => {
    const supabase = setup({ "buses.insert": { data: { id: BUS } } });
    expect(await landing(addBus("nextgen", form(BUS_4)))).toBe(`/nextgen/transport/buses/${BUS}?saved=1`);
    expect(written(supabase, "buses", "insert")).toEqual([{ school_id: SCHOOL, name: "Bus 4", number_plate: "DL 1P C 4321", seats: 48 }]);
  });

  it("a bus with no name, or with no seats written down, is refused before anything is saved", async () => {
    const supabase = setup();
    expect(await landing(addBus("nextgen", form({ ...BUS_4, name: "  " })))).toBe("/nextgen/transport?error=bus_name");
    expect(await landing(addBus("nextgen", form({ ...BUS_4, seats: "" })))).toBe("/nextgen/transport?error=seats");
    expect(await landing(addBus("nextgen", form({ ...BUS_4, seats: "0" })))).toBe("/nextgen/transport?error=seats");
    expect(supabase.calls).toHaveLength(0);
  });

  it("a second Bus 4 is refused in words", async () => {
    setup({ "buses.insert": { error: { code: "23505", message: "duplicate" } } });
    expect(await landing(addBus("nextgen", form(BUS_4)))).toBe("/nextgen/transport?error=name_taken");
  });

  it("check 4: setting Bus 4 to 40 seats while 48 children ride it is refused in words", async () => {
    setup({ "buses.update": { error: { code: "P0001", message: "x", hint: "bus_full" } } });
    expect(await landing(changeBus("nextgen", BUS, form({ ...BUS_4, seats: "40" })))).toBe(`/nextgen/transport/buses/${BUS}?error=seats_taken`);
  });

  it("a new number plate is saved on this school's bus only", async () => {
    const supabase = setup({ "buses.update": { data: [{ id: BUS }] } });
    expect(await landing(changeBus("nextgen", BUS, form(BUS_4)))).toBe(`/nextgen/transport/buses/${BUS}?saved=1`);
    const filters = supabase.callsFor("buses").filter((c) => c.method === "eq").map((c) => c.args);
    expect(filters).toEqual([
      ["id", BUS],
      ["school_id", SCHOOL],
    ]);
  });

  it("a change that reached no bus says it is not theirs to change, never that it was saved", async () => {
    setup({ "buses.update": { data: [] } });
    expect(await landing(changeBus("nextgen", BUS, form(BUS_4)))).toBe(`/nextgen/transport/buses/${BUS}?error=not_yours`);
  });

  it("removing Bus 4 marks the day it was removed and erases nothing; with a route left it is refused", async () => {
    const supabase = setup({ "buses.update": { data: [{ id: BUS }] } });
    expect(await landing(removeBus("nextgen", BUS))).toBe("/nextgen/transport?saved=1");
    expect(written(supabase, "buses", "update")).toEqual([{ removed_at: expect.any(String) }]);
    // This school's bus only.
    expect(supabase.callsFor("buses").filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["id", BUS], ["school_id", SCHOOL]]);
    expect(supabase.calls.some((c) => c.method === "delete")).toBe(false);

    setup({ "buses.update": { error: { code: "P0001", message: "x", hint: "bus_has_routes" } } });
    expect(await landing(removeBus("nextgen", BUS))).toBe(`/nextgen/transport/buses/${BUS}?error=has_routes`);
  });
});

describe("a bus's driver and marshal", () => {
  it("check 1: Suresh (driver) takes over Bus 4 from 11 January", async () => {
    const supabase = setup({ "rpc.set_bus_crew": { data: null } });
    expect(await landing(setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "2027-01-11" })))).toBe(
      `/nextgen/transport/buses/${BUS}?saved=1&at=crew#crew`,
    );
    expect(asked(supabase, "set_bus_crew")).toEqual([{ p_bus: BUS, p_job: "driver", p_staff: SURESH, p_from: "2027-01-11", p_until: undefined, p_reason: undefined }]);
  });

  it("Suresh (driver) drives Bus 4 from 11 to 15 January while Ramesh (driver) is away, with the reason for the log", async () => {
    const supabase = setup({ "rpc.set_bus_crew": { data: null } });
    await landing(setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "2027-01-11", until: "2027-01-15", reason: " Ramesh is away " })));
    expect(asked(supabase, "set_bus_crew")).toEqual([
      { p_bus: BUS, p_job: "driver", p_staff: SURESH, p_from: "2027-01-11", p_until: "2027-01-15", p_reason: "Ramesh is away" },
    ]);
  });

  it("Nobody ends the job from that day", async () => {
    const supabase = setup({ "rpc.set_bus_crew": { data: null } });
    await landing(setBusCrew("nextgen", BUS, form({ job: "marshal", person: "nobody", from: "2027-01-11" })));
    expect(asked(supabase, "set_bus_crew")).toMatchObject([{ p_job: "marshal", p_staff: null }]);
  });

  it("with nobody chosen, no first day, a last day before it, or a job a bus does not have, nothing is asked of the database", async () => {
    const supabase = setup();
    const at = (error: string) => `/nextgen/transport/buses/${BUS}?error=${error}&at=crew#crew`;
    expect(await landing(setBusCrew("nextgen", BUS, form({ job: "driver", person: "", from: "2027-01-11" })))).toBe(at("person"));
    expect(await landing(setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "" })))).toBe(at("day"));
    expect(await landing(setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "2027-01-11", until: "2027-01-10" })))).toBe(at("until"));
    expect(await landing(setBusCrew("nextgen", BUS, form({ job: "conductor", person: SURESH, from: "2027-01-11" })))).toBe(at("try_again"));
    expect(changesAsked(supabase)).toHaveLength(0);
  });

  it("each refusal of the database arrives in its own words", async () => {
    for (const [hint, error] of [
      ["bus_crew_begun", "crew_begun"],
      ["bus_crew_not_here", "crew_not_here"],
      ["bus_crew_elsewhere", "crew_elsewhere"],
      ["transport_not_yours", "not_yours"],
      ["bus_day", "day"],
    ]) {
      setup({ "rpc.set_bus_crew": { error: { code: "P0001", message: "x", hint } } });
      expect(await landing(setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "2027-01-11" }))), hint).toBe(
        `/nextgen/transport/buses/${BUS}?error=${error}&at=crew#crew`,
      );
    }
  });
});

describe("a route and the bus that runs it", () => {
  const at = (query: string) => `/nextgen/transport/routes/${ROUTE}?${query}&at=bus#bus`;

  it("check 1: the route Rohini Sector 21, run by Bus 4 from 4 January, is added and its page opens for its stops", async () => {
    const supabase = setup({ "rpc.add_bus_route": { data: ROUTE } });
    expect(await landing(addRoute("nextgen", form({ name: " Rohini  Sector 21", bus: BUS, from: "2027-01-04" })))).toBe(`/nextgen/transport/routes/${ROUTE}?saved=1`);
    expect(asked(supabase, "add_bus_route")).toEqual([
      { p_school: SCHOOL, p_name: "Rohini Sector 21", p_bus: BUS, p_from: "2027-01-04", p_until: undefined, p_reason: undefined },
    ]);
  });

  it("a route with no name, no bus or no first day is refused before anything is saved, and a name already used in words", async () => {
    const supabase = setup();
    const back = (error: string) => `/nextgen/transport?error=${error}&at=routes#routes`;
    expect(await landing(addRoute("nextgen", form({ name: "", bus: BUS, from: "2027-01-04" })))).toBe(back("place_name"));
    expect(await landing(addRoute("nextgen", form({ name: "Rohini", bus: "", from: "2027-01-04" })))).toBe(back("bus"));
    expect(await landing(addRoute("nextgen", form({ name: "Rohini", bus: BUS, from: "" })))).toBe(back("day"));
    expect(supabase.calls).toHaveLength(0);
    setup({ "rpc.add_bus_route": { error: { code: "23505", message: "duplicate" } } });
    expect(await landing(addRoute("nextgen", form({ name: "Rohini", bus: BUS, from: "2027-01-04" })))).toBe(back("name_taken"));
  });

  it("Bus 9 runs the route from 11 to 15 January while Bus 4 is in the workshop, with the reason", async () => {
    const supabase = setup({ "rpc.set_route_bus": { data: null } });
    expect(await landing(setRouteBus("nextgen", ROUTE, form({ bus: BUS_9, from: "2027-01-11", until: "2027-01-15", reason: "Bus 4 is in the workshop" })))).toBe(at("saved=1"));
    expect(asked(supabase, "set_route_bus")).toEqual([
      { p_route: ROUTE, p_bus: BUS_9, p_from: "2027-01-11", p_until: "2027-01-15", p_reason: "Bus 4 is in the workshop" },
    ]);
  });

  it("No bus leaves the route without one from that day, and no choice at all is refused", async () => {
    const supabase = setup({ "rpc.set_route_bus": { data: null } });
    await landing(setRouteBus("nextgen", ROUTE, form({ bus: "none", from: "2027-01-11" })));
    expect(asked(supabase, "set_route_bus")).toMatchObject([{ p_bus: null }]);
    expect(await landing(setRouteBus("nextgen", ROUTE, form({ bus: "", from: "2027-01-11" })))).toBe(at("error=bus"));
    expect(asked(supabase, "set_route_bus")).toHaveLength(1);
  });

  it("a bus with too few seats, or no bus while children ride, is refused in its own words", async () => {
    for (const [hint, error] of [
      ["bus_full", "route_full"],
      ["bus_route_in_use", "route_in_use"],
      // The days typed were checked before asking, so what is left is a first day already past.
      ["bus_day", "past_day"],
      ["transport_removed", "removed"],
    ]) {
      // The route itself is still in use, so "removed" is the bus that was chosen.
      setup({ "rpc.set_route_bus": { error: { code: "P0001", message: "x", hint } } });
      expect(await landing(setRouteBus("nextgen", ROUTE, form({ bus: BUS_9, from: "2027-01-11" }))), hint).toBe(at(`error=${error}`));
    }
  });

  it("changing a route's name changes this school's route only, and removing it marks the day and erases nothing", async () => {
    const supabase = setup({ "bus_routes.update": { data: [{ id: ROUTE }] } });
    expect(await landing(changeRoute("nextgen", ROUTE, form({ name: "Rohini Sector 22" })))).toBe(`/nextgen/transport/routes/${ROUTE}?saved=1`);
    expect(await landing(removeRoute("nextgen", ROUTE))).toBe("/nextgen/transport?saved=1&at=routes#routes");
    expect(written(supabase, "bus_routes", "update")).toEqual([{ name: "Rohini Sector 22" }, { removed_at: expect.any(String) }]);
    const eq = supabase.callsFor("bus_routes").filter((c) => c.method === "eq").map((c) => c.args);
    expect(eq).toEqual([["id", ROUTE], ["school_id", SCHOOL], ["id", ROUTE], ["school_id", SCHOOL]]);
    expect(supabase.calls.some((c) => c.method === "delete")).toBe(false);
  });

  it("a route with children on it is not removed, and its page says to move them to another route, not to another stop", async () => {
    setup({ "bus_routes.update": { error: { code: "P0001", message: "x", hint: "bus_stop_in_use" } } });
    expect(await landing(removeRoute("nextgen", ROUTE))).toBe(`/nextgen/transport/routes/${ROUTE}?error=route_ridden`);
    expect(TRANSPORT_ERRORS.route_ridden).toBe("Children ride this route, now or from a coming day. Move them to another route first.");
  });
});

describe("a route's stops and their times", () => {
  const at = (query: string) => `/nextgen/transport/routes/${ROUTE}?${query}&at=stops#stops`;
  const SHOWN = { shown_to_school: "07:05", shown_to_home: "14:35" };

  it("check 1: the stop Sector 21 market is added, picked up at 7:05 and dropped at 2:35", async () => {
    const supabase = setup({ "rpc.add_bus_stop": { data: STOP } });
    expect(await landing(addStop("nextgen", ROUTE, form(MARKET)))).toBe(at("saved=1"));
    expect(asked(supabase, "add_bus_stop")).toEqual([
      { p_route: ROUTE, p_name: "Sector 21 market", p_to_school: "07:05", p_to_home: "14:35", p_from: "2027-01-04", p_until: undefined, p_reason: undefined },
    ]);
  });

  it("a stop used one way only keeps one time; with neither time it is refused", async () => {
    const supabase = setup({ "rpc.add_bus_stop": { data: STOP } });
    await landing(addStop("nextgen", ROUTE, form({ ...MARKET, to_home: "" })));
    expect(asked(supabase, "add_bus_stop")).toMatchObject([{ p_to_school: "07:05", p_to_home: null }]);
    expect(await landing(addStop("nextgen", ROUTE, form({ ...MARKET, to_school: "", to_home: "" })))).toBe(at("error=time"));
    expect(asked(supabase, "add_bus_stop")).toHaveLength(1);
  });

  it("a road is closed from 11 to 15 January: the pick-up moves to 6:55 for those days, and the drop is left alone", async () => {
    const supabase = setup({ "rpc.set_bus_stop_times": { data: null } });
    const typed = { ...SHOWN, to_school: "06:55", to_home: "14:35", from: "2027-01-11", until: "2027-01-15", reason: "Road closed" };
    expect(await landing(setStopTimes("nextgen", ROUTE, STOP, form(typed)))).toBe(at("saved=1"));
    expect(asked(supabase, "set_bus_stop_times")).toEqual([
      { p_stop: STOP, p_times: { to_school: "06:55" }, p_from: "2027-01-11", p_until: "2027-01-15", p_reason: "Road closed" },
    ]);
  });

  it("taking back the pick-up planned from 11 January leaves the drop planned from 20 January as it is", async () => {
    const supabase = setup({ "rpc.set_bus_stop_times": { data: null } });
    await landing(setStopTimes("nextgen", ROUTE, STOP, form({ ...SHOWN, to_school: "07:05", to_home: "14:35", keep_to_school: "1", from: "2027-01-11" })));
    expect(asked(supabase, "set_bus_stop_times")).toMatchObject([{ p_times: { to_school: "07:05" } }]);
    expect(asked(supabase, "set_bus_stop_times")[0]).not.toHaveProperty("p_times.to_home");
  });

  it("saving with neither time changed nor taken back says so, and changes nothing that is planned", async () => {
    const supabase = setup();
    expect(await landing(setStopTimes("nextgen", ROUTE, STOP, form({ ...SHOWN, to_school: "07:05", to_home: "14:35", from: "2027-01-11" })))).toBe(at("error=same_times"));
    expect(changesAsked(supabase)).toHaveLength(0);
  });

  it("Sector 22 park, planned from 4 January, is opened today at the same 7:10: Keep under the time sends it as it stands", async () => {
    const supabase = setup({ "rpc.set_bus_stop_times": { data: null } });
    const planned = { shown_to_school: "07:10", shown_to_home: "", to_school: "07:10", to_home: "", from: "2026-12-22" };
    expect(await landing(setStopTimes("nextgen", ROUTE, STOP, form({ ...planned, keep_to_school: "1" })))).toBe(at("saved=1"));
    expect(asked(supabase, "set_bus_stop_times")).toMatchObject([{ p_times: { to_school: "07:10" }, p_from: "2026-12-22" }]);
  });

  it("emptying the only time of a stop no child uses takes it back, for good or from 11 to 15 January; a time that is none is refused", async () => {
    const supabase = setup({ "rpc.set_bus_stop_times": { data: null } });
    const only = { shown_to_school: "07:10", shown_to_home: "", to_school: "", to_home: "" };
    expect(await landing(setStopTimes("nextgen", ROUTE, STOP, form({ ...only, from: "2026-12-22" })))).toBe(at("saved=1"));
    expect(await landing(setStopTimes("nextgen", ROUTE, STOP, form({ ...only, from: "2027-01-11", until: "2027-01-15" })))).toBe(at("saved=1"));
    expect(asked(supabase, "set_bus_stop_times")).toMatchObject([
      { p_times: { to_school: null }, p_from: "2026-12-22" },
      { p_times: { to_school: null }, p_from: "2027-01-11", p_until: "2027-01-15" },
    ]);
    expect(await landing(setStopTimes("nextgen", ROUTE, STOP, form({ ...only, to_school: "25:00", from: "2026-12-22" })))).toBe(at("error=bad_time"));
    expect(asked(supabase, "set_bus_stop_times")).toHaveLength(2);
  });

  it("a first day already past is refused in words that say which days can be chosen", async () => {
    setup({ "rpc.set_bus_stop_times": { error: { code: "23514", message: "x", hint: "bus_day" } } });
    expect(await landing(setStopTimes("nextgen", ROUTE, STOP, form({ ...SHOWN, to_school: "06:55", to_home: "14:35", from: "2026-12-21" })))).toBe(at("error=past_day"));
    expect(TRANSPORT_WORDS.badPastDay).toBe("Choose today or a later day.");
  });

  it("a stop children use is not left without a time, nor removed, and the page says so", async () => {
    const refusal = { error: { code: "P0001", message: "x", hint: "bus_stop_in_use" } };
    setup({ "rpc.set_bus_stop_times": refusal, "bus_stops.update": refusal });
    expect(await landing(setStopTimes("nextgen", ROUTE, STOP, form({ ...SHOWN, to_school: "07:05", to_home: "", from: "2027-01-11" })))).toBe(at("error=stop_in_use"));
    expect(await landing(removeStop("nextgen", ROUTE, STOP))).toBe(at("error=stop_in_use"));
  });

  it("changing a stop's name changes this school's stop only, and removing it marks the day and erases nothing", async () => {
    const supabase = setup({ "bus_stops.update": { data: [{ id: STOP }] } });
    expect(await landing(changeStop("nextgen", ROUTE, STOP, form({ name: "Sector 22 market" })))).toBe(at("saved=1"));
    expect(await landing(removeStop("nextgen", ROUTE, STOP))).toBe(at("saved=1"));
    expect(written(supabase, "bus_stops", "update")).toEqual([{ name: "Sector 22 market" }, { removed_at: expect.any(String) }]);
    const eq = supabase.callsFor("bus_stops").filter((c) => c.method === "eq").map((c) => c.args);
    expect(eq).toEqual([["id", STOP], ["school_id", SCHOOL], ["id", STOP], ["school_id", SCHOOL]]);
    expect(supabase.calls.some((c) => c.method === "delete")).toBe(false);
  });
});

describe("a save on a bus or a route that a colleague has just removed", () => {
  const gone = { error: { code: "23514", message: "x", hint: "transport_removed" } };
  const refusals = { "buses.update": gone, "bus_routes.update": gone, "bus_stops.update": gone, "rpc.set_bus_crew": gone, "rpc.set_route_bus": gone, "rpc.add_bus_stop": gone, "rpc.set_bus_stop_times": gone };
  const onBus = () => [
    changeBus("nextgen", BUS, form(BUS_4)),
    removeBus("nextgen", BUS),
    setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "2027-01-11" })),
  ];
  const onRoute = () => [
    changeRoute("nextgen", ROUTE, form({ name: "Rohini Sector 22" })),
    removeRoute("nextgen", ROUTE),
    setRouteBus("nextgen", ROUTE, form({ bus: BUS_9, from: "2027-01-11" })),
    addStop("nextgen", ROUTE, form(MARKET)),
    changeStop("nextgen", ROUTE, STOP, form({ name: "Sector 22 market" })),
    setStopTimes("nextgen", ROUTE, STOP, form({ to_school: "06:55", to_home: "14:35", shown_to_school: "07:05", shown_to_home: "14:35", from: "2027-01-11" })),
    removeStop("nextgen", ROUTE, STOP),
    // Aarav was given another route before this one could go, so he is not found on it.
    moveChildren("nextgen", ROUTE, form({ child: AARAV, to_school: STOP, to_home: "", from: "2027-01-11" })),
  ];

  it("opens the Transport page, which says that the bus or the route is gone, never its own page, which is not found any more", async () => {
    setup({ ...refusals, "buses.select": { data: [] }, "bus_routes.select": { data: [] } });
    for (const save of onBus()) expect(await landing(save)).toBe("/nextgen/transport?error=bus_gone");
    for (const save of onRoute()) expect(await landing(save)).toBe("/nextgen/transport?error=route_gone&at=routes#routes");
    expect(TRANSPORT_ERRORS.bus_gone).toBe("That bus was removed meanwhile, so nothing was saved.");
    expect(TRANSPORT_ERRORS.route_gone).toBe("That route was removed meanwhile, so nothing was saved.");
  });

  it("says so too when the save is refused for another reason first: no time changed, a last day before the first, a day already past, no seats typed", async () => {
    const past = { error: { code: "23514", message: "x", hint: "bus_day" } };
    setup({ "buses.select": { data: [] }, "bus_routes.select": { data: [] }, "rpc.set_bus_stop_times": past, "rpc.set_route_bus": past, "rpc.set_bus_crew": { error: { code: "P0001", message: "x", hint: "bus_crew_begun" } } });
    const times = { to_school: "07:05", to_home: "14:35", shown_to_school: "07:05", shown_to_home: "14:35", from: "2027-01-11" };
    const onRouteToo = [
      setStopTimes("nextgen", ROUTE, STOP, form(times)),
      setStopTimes("nextgen", ROUTE, STOP, form({ ...times, until: "2027-01-10" })),
      setStopTimes("nextgen", ROUTE, STOP, form({ ...times, to_school: "06:55", from: "2026-12-21" })),
      setRouteBus("nextgen", ROUTE, form({ bus: BUS_9, from: "2026-12-21" })),
      setRouteBus("nextgen", ROUTE, form({ bus: "", from: "2027-01-11" })),
      changeRoute("nextgen", ROUTE, form({ name: "" })),
      addStop("nextgen", ROUTE, form({ ...MARKET, name: "" })),
      changeStop("nextgen", ROUTE, STOP, form({ name: "" })),
    ];
    for (const save of onRouteToo) expect(await landing(save)).toBe("/nextgen/transport?error=route_gone&at=routes#routes");
    const onBusToo = [
      changeBus("nextgen", BUS, form({ ...BUS_4, seats: "0" })),
      setBusCrew("nextgen", BUS, form({ job: "driver", person: "", from: "2027-01-11" })),
      setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "2027-01-11" })),
    ];
    for (const save of onBusToo) expect(await landing(save)).toBe("/nextgen/transport?error=bus_gone");
  });

  it("a bus or a route counts as there only at this school and while it is not removed", async () => {
    const supabase = setup(refusals);
    expect(await landing(removeStop("nextgen", ROUTE, STOP))).toBe(`/nextgen/transport/routes/${ROUTE}?error=removed&at=stops#stops`);
    expect(await landing(setBusCrew("nextgen", BUS, form({ job: "driver", person: "", from: "2027-01-11" })))).toBe(`/nextgen/transport/buses/${BUS}?error=person&at=crew#crew`);
    const looked = (table: string) => supabase.callsFor(table).filter((c) => c.method !== "select").map((c) => [c.method, ...c.args]);
    expect(looked("bus_routes")).toEqual([["eq", "id", ROUTE], ["eq", "school_id", SCHOOL], ["is", "removed_at", null]]);
    expect(looked("buses")).toEqual([["eq", "id", BUS], ["eq", "school_id", SCHOOL], ["is", "removed_at", null]]);
  });

  it("when Rahat cannot read whether it is still there, the Transport page opens, which always is, with the save's own words", async () => {
    const down = { error: { message: "down" } };
    setup({ ...refusals, "buses.select": down, "bus_routes.select": down });
    expect(await landing(removeStop("nextgen", ROUTE, STOP))).toBe("/nextgen/transport?error=removed&at=routes#routes");
    expect(await landing(changeRoute("nextgen", ROUTE, form({ name: "" })))).toBe("/nextgen/transport?error=place_name&at=routes#routes");
    expect(await landing(changeBus("nextgen", BUS, form({ ...BUS_4, seats: "0" })))).toBe("/nextgen/transport?error=seats");
  });
});

describe("a child's place on a bus", () => {
  const at = (query: string) => `/nextgen/transport/children/${AARAV}?${query}`;
  const onRoute = (query: string) => `/nextgen/transport/routes/${ROUTE}?${query}&at=children#children`;
  const BOTH = { to_school: STOP, to_home: STOP, from: "2027-01-04" };

  it("check 2: Mr Khan puts Aarav on the stop Sector 21 market from 4 January, to school and home", async () => {
    const supabase = setup({ "rpc.place_children_on_buses": { data: null } });
    expect(await landing(placeChild("nextgen", AARAV, form(BOTH)))).toBe(at("saved=1"));
    expect(asked(supabase, "place_children_on_buses")).toEqual([
      { p_school: SCHOOL, p_places: [{ student: AARAV, stop: STOP, trips: ["to_school", "to_home"] }], p_from: "2027-01-04", p_until: undefined, p_reason: undefined },
    ]);
  });

  /** The route's stops, and a child's rows at one of them, as the database answers them. */
  const MARKET_ROW = id(61);
  const placeRow = (n: number, student_id: string, trip: string, valid_from = "2026-07-01", valid_to: string | null = null) =>
    ({ id: id(n), student_id, stop_id: MARKET_ROW, trip, valid_from, valid_to });
  const routeOf = (...places: ReturnType<typeof placeRow>[]): MockResponses => ({
    "bus_routes.select": { data: [{ id: ROUTE }] },
    "bus_stops.select": { data: [{ id: MARKET_ROW }, { id: STOP }] },
    // Read a page at a time, so only the first page has them.
    "bus_places.select": (chain) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? places : [] }),
    "rpc.place_children_on_buses": { data: null },
  });
  const ticked = (fields: Record<string, string>, ...children: string[]) => {
    const f = form(fields);
    for (const child of children) f.append("child", child);
    return f;
  };

  it("the children ticked on a route move together, in one step, for some days and with the reason", async () => {
    const supabase = setup(routeOf(placeRow(71, AARAV, "to_school"), placeRow(72, DIYA, "to_school")));
    const days = { to_school: STOP, to_home: "", from: "2027-01-11", until: "2027-01-15", reason: "Road closed" };
    expect(await landing(moveChildren("nextgen", ROUTE, ticked(days, AARAV, DIYA, AARAV)))).toBe(onRoute("saved=1"));
    expect(asked(supabase, "place_children_on_buses")).toEqual([
      {
        p_school: SCHOOL,
        p_places: [AARAV, DIYA].map((student) => ({ student, stop: STOP, trips: ["to_school"] })),
        p_from: "2027-01-11",
        p_until: "2027-01-15",
        p_reason: "Road closed",
      },
    ]);
    // Only this route's places at this school were read.
    const eq = supabase.calls.filter((c) => c.method === "eq").map((c) => [c.table, ...c.args]);
    expect(eq).toContainEqual(["bus_stops", "route_id", ROUTE]);
    expect(eq).toContainEqual(["bus_stops", "school_id", SCHOOL]);
    expect(supabase.callsFor("bus_places").find((c) => c.method === "in")?.args).toEqual(["stop_id", [MARKET_ROW, STOP]]);
  });

  it("Riya rides this route only to school: moved with Aarav on both journeys, her way home stays as it is", async () => {
    const supabase = setup(routeOf(placeRow(71, AARAV, "to_school"), placeRow(72, AARAV, "to_home"), placeRow(73, RIYA, "to_school")));
    expect(await landing(moveChildren("nextgen", ROUTE, ticked(BOTH, AARAV, RIYA)))).toBe(onRoute("saved=1"));
    expect(asked(supabase, "place_children_on_buses")).toMatchObject([
      { p_places: [{ student: AARAV, stop: STOP, trips: ["to_school", "to_home"] }, { student: RIYA, stop: STOP, trips: ["to_school"] }] },
    ]);
  });

  it("when a ticked child is to leave the bus on 10 January, moving everyone from the 4th for good is refused, and nobody is moved", async () => {
    const supabase = setup(routeOf(placeRow(71, AARAV, "to_school"), placeRow(72, RIYA, "to_school", "2026-07-01", "2027-01-10")));
    expect(await landing(moveChildren("nextgen", ROUTE, ticked(BOTH, AARAV, RIYA)))).toBe(onRoute("error=not_on_route"));
    expect(asked(supabase, "place_children_on_buses")).toHaveLength(0);
  });

  it("when the children's places can't be read, nobody is moved and it says to try again", async () => {
    const supabase = setup({ ...routeOf(), "bus_places.select": { error: { code: "57014", message: "timeout" } } });
    expect(await landing(moveChildren("nextgen", ROUTE, ticked(BOTH, AARAV)))).toBe(onRoute("error=try_again"));
    expect(asked(supabase, "place_children_on_buses")).toHaveLength(0);
  });

  it("with no child ticked, no stop chosen or no first day, nothing is asked of the database", async () => {
    const supabase = setup();
    expect(await landing(moveChildren("nextgen", ROUTE, form(BOTH)))).toBe(onRoute("error=child"));
    expect(await landing(placeChild("nextgen", AARAV, form({ ...BOTH, to_school: "", to_home: "" })))).toBe(at("error=child_stop"));
    expect(await landing(placeChild("nextgen", AARAV, form({ ...BOTH, from: "" })))).toBe(at("error=day"));
    expect(await landing(placeChild("nextgen", "aarav", form(BOTH)))).toBe("/nextgen/transport/children?error=try_again");
    expect(changesAsked(supabase)).toHaveLength(0);
  });

  it("check 3: Aarav is taken off the bus from 1 February, so 31 January is his last day on it", async () => {
    const supabase = setup({ "rpc.take_child_off_bus": { data: null } });
    expect(await landing(takeChildOff("nextgen", AARAV, form({ journey: "both", from: "2027-02-01" })))).toBe(at("saved=1"));
    await landing(takeChildOff("nextgen", AARAV, form({ journey: "to_home", from: "2027-02-01", until: "2027-02-05", reason: "Dance class" })));
    expect(asked(supabase, "take_child_off_bus")).toEqual([
      { p_student: AARAV, p_trips: ["to_school", "to_home"], p_last: "2027-01-31", p_until: undefined, p_reason: undefined },
      { p_student: AARAV, p_trips: ["to_home"], p_last: "2027-01-31", p_until: "2027-02-05", p_reason: "Dance class" },
    ]);
  });

  it("each refusal of the database arrives in its own words: check 4's full bus, a stop with no time, a child not at the school that day", async () => {
    for (const [hint, error] of [
      ["bus_full", "no_seat"],
      ["bus_stop_no_time", "stop_no_time"],
      ["bus_place_begun", "place_begun"],
      ["bus_child_not_here", "child_not_here"],
      ["bus_route_no_bus", "route_no_bus"],
      ["transport_removed", "removed"],
    ]) {
      setup({ "rpc.place_children_on_buses": { error: { code: "P0001", message: "x", hint } } });
      expect(await landing(placeChild("nextgen", AARAV, form(BOTH))), hint).toBe(at(`error=${error}`));
    }
    for (const [hint, error] of [
      ["bus_no_place", "no_place"],
      ["bus_place_begun", "place_begun"],
    ]) {
      setup({ "rpc.take_child_off_bus": { error: { code: "P0001", message: "x", hint } } });
      expect(await landing(takeChildOff("nextgen", AARAV, form({ journey: "both", from: "2027-02-01" }))), hint).toBe(at(`error=${error}`));
    }
  });
});

describe("who may save", () => {
  it("someone signed out, or not of this school, is told so on every save, and nothing is asked of the database", async () => {
    for (const [refusal, error] of [
      ["sign_in", "sign_in"],
      ["not_staff", "not_yours"],
      ["try_again", "try_again"],
    ]) {
      mockStaffForAction.mockResolvedValue({ ok: false, refusal });
      const saves = [
        addBus("nextgen", form(BUS_4)),
        changeBus("nextgen", BUS, form(BUS_4)),
        removeBus("nextgen", BUS),
        setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "2027-01-11" })),
        addRoute("nextgen", form({ name: "Rohini Sector 21", bus: BUS, from: "2027-01-04" })),
        changeRoute("nextgen", ROUTE, form({ name: "Rohini Sector 21" })),
        removeRoute("nextgen", ROUTE),
        setRouteBus("nextgen", ROUTE, form({ bus: BUS_9, from: "2027-01-11" })),
        addStop("nextgen", ROUTE, form(MARKET)),
        changeStop("nextgen", ROUTE, STOP, form({ name: "Sector 21 market" })),
        setStopTimes("nextgen", ROUTE, STOP, form(MARKET)),
        removeStop("nextgen", ROUTE, STOP),
        placeChild("nextgen", AARAV, form({ to_school: STOP, from: "2027-01-04" })),
        moveChildren("nextgen", ROUTE, form({ child: AARAV, to_school: STOP, from: "2027-01-04" })),
        takeChildOff("nextgen", AARAV, form({ journey: "both", from: "2027-01-04" })),
      ];
      for (const save of saves) expect(await landing(save), refusal).toContain(`?error=${error}`);
    }
  });

  it("a teacher whom the database refuses is told only whoever keeps transport changes the buses", async () => {
    setup({ "buses.insert": { error: { code: "42501", message: "row-level security" } } });
    expect(await landing(addBus("nextgen", form(BUS_4)))).toBe("/nextgen/transport?error=not_yours");
  });

  it("a save the database could not answer says try again, never a wrong refusal", async () => {
    setup({ "buses.insert": { error: { code: "57014", message: "timeout" } } });
    expect(await landing(addBus("nextgen", form(BUS_4)))).toBe("/nextgen/transport?error=try_again");
  });
});
