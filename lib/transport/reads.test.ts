import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The Transport pages open only for whoever keeps transport at the school of
// the address, as the database answers it (schools_i_keep_transport(), which
// asks for the transport module too); everyone else finds the page not there.
// And a school whose buses could not be read is never shown as one with none.

const { mockStaffForPage } = vi.hoisted(() => ({ mockStaffForPage: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));

import { keepsTransportAt, readBuses, readBusStaff, readChanges, readChildNames, readRoutes, readStops, transportForPage } from "./reads";

const SCHOOL = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
const TODAY = "2026-12-22";

function actorWith(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  return { supabase: supabase as never, schoolId: SCHOOL, mock: supabase };
}

describe("who may open the Transport pages", () => {
  beforeEach(() => mockStaffForPage.mockReset());

  it("Mr Khan (Transport in-charge) opens them at his own school", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_transport": { data: [SCHOOL] } });
    expect(await keepsTransportAt(actor)).toBe(true);
    mockStaffForPage.mockResolvedValue(actor);
    expect(await transportForPage("nextgen-a")).toBe(actor);
  });

  it("check 10: Mrs Iyer (teacher), and everyone at a school without the transport module, finds them not there", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_transport": { data: [] } });
    mockStaffForPage.mockResolvedValue(actor);
    expect(await transportForPage("nextgen-b")).toBeNull();
  });

  it("someone who keeps transport at another school only finds this school's pages not there", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_transport": { data: [OTHER] } });
    mockStaffForPage.mockResolvedValue(actor);
    expect(await transportForPage("nextgen-c")).toBeNull();
  });

  it("someone who is not staff of the school finds them not there, without asking the database", async () => {
    mockStaffForPage.mockResolvedValue(null);
    expect(await transportForPage("nextgen-d")).toBeNull();
  });

  it("a failed answer from the database shows an error, never the pages", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_transport": { error: { message: "down" } } });
    await expect(keepsTransportAt(actor)).rejects.toThrow();
  });
});

describe("the school's buses", () => {
  const buses = {
    data: [
      { id: "bus10", name: "Bus 10", number_plate: null, seats: 40 },
      { id: "bus4", name: "Bus 4", number_plate: "DL 1P C 4321", seats: 48 },
    ],
  };
  const crew = { data: [{ bus_id: "bus4", job: "driver", staff_id: "ramesh", valid_from: "2026-12-01", valid_to: null }] };

  it("Bus 4 comes before Bus 10, with Ramesh (driver) by name", async () => {
    const actor = actorWith({ "buses.select": buses, "rpc.bus_crew_of": crew, "staff.select": { data: [{ id: "ramesh", full_name: "Ramesh Kumar" }] } });
    const school = await readBuses(actor, TODAY);
    expect(school.buses).toEqual([
      { id: "bus4", name: "Bus 4", numberPlate: "DL 1P C 4321", seats: 48 },
      { id: "bus10", name: "Bus 10", numberPlate: null, seats: 40 },
    ]);
    expect(school.turns).toEqual([{ busId: "bus4", job: "driver", staffId: "ramesh", from: "2026-12-01", to: null }]);
    expect(school.names.get("ramesh")).toBe("Ramesh Kumar");
  });

  it("buses, drivers or names that could not be read are an error, never a school with none", async () => {
    const down = { error: { message: "down" } };
    await expect(readBuses(actorWith({ "buses.select": down, "rpc.bus_crew_of": crew }), TODAY)).rejects.toThrow();
    await expect(readBuses(actorWith({ "buses.select": buses, "rpc.bus_crew_of": down }), TODAY)).rejects.toThrow();
    await expect(readBuses(actorWith({ "buses.select": buses, "rpc.bus_crew_of": crew, "staff.select": down }), TODAY)).rejects.toThrow();
    await expect(readBusStaff(actorWith({ "staff.select": down }), { buses: [], turns: [] }, TODAY)).rejects.toThrow();
  });

  it("only this school's buses are asked for, and the turns that still hold today, a last day today among them", async () => {
    // Someone who keeps transport at two schools reads both in the database, so each page asks for its own.
    const actor = actorWith({ "buses.select": buses, "rpc.bus_crew_of": crew, "staff.select": { data: [] } });
    await readBuses(actor, TODAY);
    expect(actor.mock.callsFor("buses")).toContainEqual({ table: "buses", method: "eq", args: ["school_id", SCHOOL] });
    expect(actor.mock.callsFor("rpc.bus_crew_of")).toContainEqual({ table: "rpc.bus_crew_of", method: "or", args: [`valid_to.is.null,valid_to.gte.${TODAY}`] });
  });

  it("a removed bus is never asked for, and the admin is never offered as a driver", async () => {
    const actor = actorWith({ "buses.select": buses, "rpc.bus_crew_of": { data: [] }, "staff.select": { data: [] } });
    await readBusStaff(actor, await readBuses(actor, TODAY), TODAY);
    expect(actor.mock.callsFor("buses")).toContainEqual({ table: "buses", method: "is", args: ["removed_at", null] });
    expect(actor.mock.callsFor("staff")).toContainEqual({ table: "staff", method: "neq", args: ["role", "admin"] });
  });
});

describe("the school's routes and their stops", () => {
  const ROUTE = "rohini";
  const down = { error: { message: "down" } };
  const routes = { data: [{ id: ROUTE, name: "Rohini Sector 21" }] };
  const runs = {
    data: [
      { id: "r1", route_id: ROUTE, bus_id: "bus4", valid_from: "2026-07-01", valid_to: "2027-01-10" },
      { id: "r2", route_id: ROUTE, bus_id: "bus9", valid_from: "2027-01-11", valid_to: null },
    ],
  };
  const stops = { data: [{ id: "market", route_id: ROUTE, name: "Sector 21 market" }] };
  const times = {
    data: [
      { stop_id: "market", trip: "to_school", at: "07:05:00", valid_from: "2026-07-01", valid_to: null },
      { stop_id: "market", trip: "to_home", at: "14:35:00", valid_from: "2026-07-01", valid_to: null },
    ],
  };

  /** A table read page by page answers its rows once, then none (everyRow()). */
  const once = (answer: { data: unknown[] }) => {
    let asked = 0;
    return () => (asked++ === 0 ? answer : { data: [] });
  };

  it("a route says its bus today, the one planned after it, and how many stops it has", async () => {
    const [route] = await readRoutes(actorWith({ "bus_routes.select": routes, "bus_route_buses.select": once(runs), "bus_stops.select": once(stops) }), TODAY);
    expect(route).toEqual({
      id: ROUTE,
      name: "Rohini Sector 21",
      stopCount: 1,
      bus: { now: { from: "2026-07-01", to: "2027-01-10", value: "bus4" }, next: [{ from: "2027-01-11", to: null, value: "bus9" }] },
    });
  });

  it("a stop says when the bus is there on the way to school and on the way home", async () => {
    const [stop] = await readStops(actorWith({ "bus_stops.select": stops, "bus_stop_times.select": times }), ROUTE, TODAY);
    expect([stop.name, stop.times.to_school.now.value, stop.times.to_home.now.value]).toEqual(["Sector 21 market", "07:05", "14:35"]);
  });

  it("routes, stops or times that could not be read are an error, never a school with none", async () => {
    const all = () => ({ "bus_routes.select": routes, "bus_route_buses.select": once(runs), "bus_stops.select": once(stops) });
    for (const table of ["bus_routes.select", "bus_route_buses.select", "bus_stops.select"]) {
      await expect(readRoutes(actorWith({ ...all(), [table]: down }), TODAY), table).rejects.toThrow();
    }
    await expect(readStops(actorWith({ "bus_stops.select": down }), ROUTE, TODAY)).rejects.toThrow();
    await expect(readStops(actorWith({ "bus_stops.select": stops, "bus_stop_times.select": down }), ROUTE, TODAY)).rejects.toThrow();
  });

  it("a route lists its own stops alone, and none that was removed", async () => {
    const actor = actorWith({ "bus_stops.select": stops, "bus_stop_times.select": times });
    await readStops(actor, ROUTE, TODAY);
    const asked = actor.mock.callsFor("bus_stops").filter((c) => c.method !== "select").map((c) => [c.method, ...c.args]);
    expect(asked).toEqual([["eq", "school_id", SCHOOL], ["eq", "route_id", ROUTE], ["is", "removed_at", null]]);
  });

  it("a removed route or stop is never asked for", async () => {
    const actor = actorWith({ "bus_routes.select": routes, "bus_route_buses.select": once(runs), "bus_stops.select": once(stops) });
    await readRoutes(actor, TODAY);
    for (const table of ["bus_routes", "bus_stops"]) expect(actor.mock.callsFor(table), table).toContainEqual({ table, method: "is", args: ["removed_at", null] });
  });
});

describe("the log of every change", () => {
  const down = { error: { message: "down" } };
  const line = (n: number) => ({
    id: `line${n}`, changed_at: "2026-12-22T10:42:10+00:00", changed_by: "khan", what: "route_bus", bus_id: null, route_id: "rohini", stop_id: null, student_id: null,
    valid_from: "2027-01-11", valid_to: null, reason: null,
    was: { bus: [{ bus_id: "bus4", from: "2027-01-11", to: null }] }, becomes: { bus: [{ bus_id: "bus9", from: "2027-01-11", to: null }] },
  });
  const named = {
    "buses.select": { data: [{ id: "bus4", name: "Bus 4" }, { id: "bus9", name: "Bus 9" }] },
    "bus_routes.select": { data: [{ id: "rohini", name: "Rohini Sector 21" }] },
    "staff.select": { data: [{ id: "khan", full_name: "Mr Khan" }] },
  };

  it("a page holds fifty lines with every name in words, and says when there are older ones", async () => {
    const lines = (n: number) => ({ data: Array.from({ length: n }, (_, i) => line(i)) });
    const full = await readChanges(actorWith({ ...named, "bus_changes.select": lines(51) }), null, 1, TODAY);
    expect([full.steps[0]!.lines.length, full.older]).toEqual([50, true]);
    expect(full.steps[0]!.lines[0]).toMatchObject({ thing: "Rohini Sector 21", was: ["Bus 4"], becomes: ["Bus 9"] });
    expect(full.steps[0]!.by).toBe("Mr Khan");
    expect((await readChanges(actorWith({ ...named, "bus_changes.select": lines(50) }), null, 1, TODAY)).older).toBe(false);
  });

  it("the second page begins after the first fifty, newest first", async () => {
    const actor = actorWith({ "bus_changes.select": { data: [] } });
    await readChanges(actor, null, 2, TODAY);
    const calls = actor.mock.callsFor("bus_changes");
    // This school's log alone, also for someone who keeps transport at two schools.
    expect(calls.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["school_id", SCHOOL]]);
    expect(calls.find((c) => c.method === "range")?.args).toEqual([50, 100]);
    expect(calls.find((c) => c.method === "order")?.args).toEqual(["changed_at", { ascending: false }]);
  });

  it("the changes to one bus or one route leave the children's own moves out, and a removed stop's lines stay with its route", async () => {
    const bus = actorWith({ "bus_changes.select": { data: [] } });
    await readChanges(bus, { bus: "bus4" }, 1, TODAY);
    const inside = '"{\\"bus\\":[{\\"bus_id\\":\\"bus4\\"}]}"';
    expect(bus.mock.callsFor("bus_changes")).toContainEqual({ table: "bus_changes", method: "is", args: ["student_id", null] });
    expect(bus.mock.callsFor("bus_changes")).toContainEqual({ table: "bus_changes", method: "or", args: [`bus_id.eq.bus4,was.cs.${inside},becomes.cs.${inside}`] });
    const route = actorWith({ "bus_changes.select": { data: [] }, "bus_stops.select": { data: [{ id: "market" }, { id: "gone" }] } });
    await readChanges(route, { route: "rohini" }, 1, TODAY);
    expect(route.mock.callsFor("bus_changes")).toContainEqual({ table: "bus_changes", method: "is", args: ["student_id", null] });
    expect(route.mock.callsFor("bus_changes")).toContainEqual({ table: "bus_changes", method: "or", args: ["route_id.eq.rohini,stop_id.in.(market,gone)"] });
    expect(route.mock.callsFor("bus_stops").some((c) => c.method === "is")).toBe(false);
  });

  it("a log or a name that could not be read is an error, never a page with nothing on it", async () => {
    const all = { ...named, "bus_changes.select": { data: [line(1)] } };
    for (const table of ["bus_changes.select", "buses.select", "bus_routes.select", "staff.select"]) {
      await expect(readChanges(actorWith({ ...all, [table]: down }), null, 1, TODAY), table).rejects.toThrow();
    }
    await expect(readChanges(actorWith({ "bus_stops.select": down }), { route: "rohini" }, 1, TODAY)).rejects.toThrow();
  });

  it("a child is named with the Section they are in today, so two Aarav Sharmas are told apart", async () => {
    const students = { data: [{ id: "a", full_name: "Aarav Sharma" }, { id: "b", full_name: "Aarav Sharma" }, { id: "c", full_name: "Diya Nair" }] };
    const place = (id: string, name: string, level: string) => ({ student_id: id, sections: { name, class_levels: { name: `Class ${level}`, short_name: level } } });
    const actor = actorWith({ "students.select": students, "enrollments.select": { data: [place("a", "B", "6"), place("b", "A", "4")] } });
    const got = await readChildNames(actor, ["a", "b", "c"], TODAY);
    expect([...got.values()]).toEqual(["Aarav Sharma (6-B)", "Aarav Sharma (4-A)", "Diya Nair"]);
    // Never a Section entered in error, one still to begin or one that has ended.
    const asked = actor.mock.callsFor("enrollments").map((c) => [c.method, ...c.args]);
    for (const only of [["neq", "status", "entered_in_error"], ["lte", "valid_from", TODAY], ["or", `valid_to.is.null,valid_to.gte.${TODAY}`]]) expect(asked).toContainEqual(only);
  });
});
