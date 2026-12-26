import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The Transport pages open only for whoever keeps transport at the school of
// the address, as the database answers it (schools_i_keep_transport(), which
// asks for the transport module too); everyone else finds the page not there.
// And a school whose buses could not be read is never shown as one with none.

const { mockStaffForPage } = vi.hoisted(() => ({ mockStaffForPage: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));

import { keepsTransportAt, readBuses, readBusStaff, readChanges, readChildNames, readChildren, readChildRides, readHere, readInEmergency, readPlaces, readRoutes, readRoutesWithStops, transportForPage } from "./reads";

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

  /** The stops are read twice, once for how many each route has. */
  const twice = (answer: { data: unknown[] }) => {
    let asked = 0;
    return () => (asked++ < 2 ? answer : { data: [] });
  };
  const everything = () => ({ "bus_routes.select": routes, "bus_route_buses.select": once(runs), "bus_stops.select": twice(stops), "bus_stop_times.select": once(times) });

  it("a stop says when the bus is there on the way to school and on the way home", async () => {
    const [route] = await readRoutesWithStops(actorWith(everything()), TODAY);
    expect(route!.route.name).toBe("Rohini Sector 21");
    const [stop] = route!.stops;
    expect([stop!.name, stop!.times.to_school.now.value, stop!.times.to_home.now.value]).toEqual(["Sector 21 market", "07:05", "14:35"]);
  });

  it("routes, stops or times that could not be read are an error, never a school with none", async () => {
    const all = () => ({ "bus_routes.select": routes, "bus_route_buses.select": once(runs), "bus_stops.select": once(stops) });
    for (const table of ["bus_routes.select", "bus_route_buses.select", "bus_stops.select"]) {
      await expect(readRoutes(actorWith({ ...all(), [table]: down }), TODAY), table).rejects.toThrow();
    }
    for (const table of ["bus_routes.select", "bus_route_buses.select", "bus_stops.select", "bus_stop_times.select"]) {
      await expect(readRoutesWithStops(actorWith({ ...everything(), [table]: down }), TODAY), table).rejects.toThrow();
    }
  });

  it("a route lists its own stops alone, and none that was removed", async () => {
    // Two reads of the stops: one counts them for the cards, one names them.
    const two = { data: [{ id: "market", route_id: ROUTE, name: "Sector 21 market" }, { id: "gate", route_id: "pitampura", name: "Temple gate" }] };
    const actor = actorWith({ ...everything(), "bus_stops.select": (chain) => ((chain.find((c) => c.method === "range")?.args[0] ?? 0) === 0 ? two : { data: [] }) });
    const [route] = await readRoutesWithStops(actor, TODAY);
    expect(route!.stops.map((s) => s.name)).toEqual(["Sector 21 market"]);
    const asked = (method: string) => actor.mock.callsFor("bus_stops").filter((c) => c.method === method).map((c) => c.args);
    expect(asked("is")).toHaveLength(asked("select").length);
    for (const of of asked("is")) expect(of).toEqual(["removed_at", null]);
    for (const of of asked("eq")) expect(of).toEqual(["school_id", SCHOOL]);
  });

  it("a removed route or stop is never asked for", async () => {
    const actor = actorWith({ "bus_routes.select": routes, "bus_route_buses.select": once(runs), "bus_stops.select": once(stops) });
    await readRoutes(actor, TODAY);
    for (const table of ["bus_routes", "bus_stops"]) expect(actor.mock.callsFor(table), table).toContainEqual({ table, method: "is", args: ["removed_at", null] });
  });
});

describe("the children on the buses", () => {
  const down = { error: { message: "down" } };
  const row = (n: number) => ({ id: `place${n}`, student_id: `child${n}`, stop_id: "market", trip: "to_school", valid_from: "2026-07-01", valid_to: null });
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `child${i}`);

  it("the places of a route's children are read for its stops, today's and those to come", async () => {
    let asked = 0;
    const actor = actorWith({ "bus_places.select": () => (asked++ === 0 ? { data: [row(1)] } : { data: [] }) });
    expect(await readPlaces(actor, { stops: ["market", "metro"] }, TODAY)).toEqual([{ studentId: "child1", stopId: "market", trip: "to_school", from: "2026-07-01", to: null }]);
    const calls = actor.mock.callsFor("bus_places");
    expect(calls).toContainEqual({ table: "bus_places", method: "in", args: ["stop_id", ["market", "metro"]] });
    expect(calls).toContainEqual({ table: "bus_places", method: "or", args: [`valid_to.is.null,valid_to.gte.${TODAY}`] });
    // No stops, so no children, and nothing to ask.
    expect(await readPlaces(actorWith({ "bus_places.select": down }), { stops: [] }, TODAY)).toEqual([]);
  });

  it("many children are asked for fifty at a time, so the address never grows too long (#442)", async () => {
    const actor = actorWith({ "bus_places.select": { data: [] } });
    await readPlaces(actor, { children: ids(120) }, TODAY);
    const asked = actor.mock.callsFor("bus_places").filter((c) => c.method === "in").map((c) => (c.args[1] as string[]).length);
    expect(asked.sort((a, b) => b - a)).toEqual([50, 50, 20]);
  });

  it("a child who is not of this school is not in the answer, so the child's page is not found", async () => {
    const actor = actorWith({ "students.select": { data: [] }, "enrollments.select": { data: [] } });
    expect((await readChildren(actor, ["child1"], TODAY)).has("child1")).toBe(false);
    expect(actor.mock.callsFor("students")).toContainEqual({ table: "students", method: "eq", args: ["school_id", SCHOOL] });
  });

  it("around the new school year a child is in the Section of the day: 6-B up to 31 March, 7-B from 1 April", async () => {
    // The database answers the places that have begun; an open one lasts at most to its school year's last day (enrollments_guard()).
    const stint = (id: string, name: string, level: string, from: string, ends: string) => ({
      student_id: id, valid_from: from, valid_to: null,
      sections: { name, class_levels: { name: `Class ${level}`, short_name: level }, academic_sessions: { ends_on: ends } },
    });
    const all = [
      stint("aarav", "B", "7", "2027-04-01", "2028-03-31"),
      stint("aarav", "B", "6", "2026-04-01", "2027-03-31"),
      // Diya has no place for the new year yet.
      stint("diya", "A", "4", "2026-04-01", "2027-03-31"),
    ];
    const on = async (day: string) => {
      const actor = actorWith({
        "students.select": { data: [{ id: "aarav", full_name: "Aarav Sharma" }, { id: "diya", full_name: "Diya Nair" }] },
        "enrollments.select": { data: all.filter((p) => p.valid_from <= day) },
      });
      const children = await readChildren(actor, ["aarav", "diya"], day);
      return [children.get("aarav")!.section, children.get("diya")!.section];
    };
    expect(await on("2027-03-31")).toEqual(["6-B", "4-A"]);
    expect(await on("2027-04-01")).toEqual(["7-B", null]);
    expect(await on("2027-04-05")).toEqual(["7-B", null]);
  });

  it("check 2: Aarav's page says what his family is told: no bus up to 3 January, and Bus 4 at 7:05 from the 4th", async () => {
    const actor = actorWith({ "rpc.child_bus": { data: [{ trip: "to_school", bus: "Bus 4", stop: "Sector 21 market", at: "07:05:00", valid_from: "2027-01-04", valid_to: null }] } });
    const rides = await readChildRides(actor, "child1", TODAY);
    expect(rides.to_school).toEqual({
      now: { from: TODAY, to: "2027-01-03", value: null },
      next: [{ from: "2027-01-04", to: null, value: { bus: "Bus 4", stop: "Sector 21 market", at: "07:05" } }],
    });
    expect(rides.to_home).toEqual({ now: { from: TODAY, to: null, value: null }, next: [] });
    expect(actor.mock.callsFor("rpc.child_bus")[0]!.args[0]).toEqual({ p_school: SCHOOL, p_student: "child1" });
  });

  it("the Bus list has each child's blood group and the family's main contact, and nothing else of the emergency box", async () => {
    const boxes: Record<string, unknown[]> = {
      aarav: [{ blood_group: "B+", conditions: "Asthma", allergies: "Peanuts", medicines: "Inhaler", contact_name: "Sunita Verma", contact_relation: "mother", contact_phone: "98100 00000", emergency_contacts: [] }],
      diya: [{ blood_group: null, conditions: null, allergies: null, medicines: null, contact_name: null, contact_relation: null, contact_phone: null, emergency_contacts: [] }],
    };
    const actor = actorWith({ "rpc.child_emergency_card": ([call]) => ({ data: boxes[(call!.args[0] as { p_student: string }).p_student] }) });
    const read = await readInEmergency(actor, ["aarav", "diya"]);
    expect(read.get("aarav")).toEqual({ bloodGroup: "B+", contact: "Sunita Verma (mother)", phone: "98100 00000" });
    expect(read.get("diya")).toEqual({ bloodGroup: null, contact: null, phone: null });
  });

  it("places, children or a child's bus that could not be read are an error, never a child on no bus", async () => {
    await expect(readPlaces(actorWith({ "bus_places.select": down }), { children: ["child1"] }, TODAY)).rejects.toThrow();
    await expect(readChildren(actorWith({ "students.select": down, "enrollments.select": { data: [] } }), ["child1"], TODAY)).rejects.toThrow();
    await expect(readChildren(actorWith({ "students.select": { data: [] }, "enrollments.select": down }), ["child1"], TODAY)).rejects.toThrow();
    await expect(readChildRides(actorWith({ "rpc.child_bus": down }), "child1", TODAY)).rejects.toThrow();
    // A blank blood group on paper would read as "not given".
    await expect(readInEmergency(actorWith({ "rpc.child_emergency_card": down }), ["child1"])).rejects.toThrow();
  });
});

describe("check 19: whom a school's sheet is matched to", () => {
  /** A table read page by page answers its rows on the first page only (everyRow()). */
  const paged = (rows: unknown[]) => (chain: { method: string; args: unknown[] }[]) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? rows : [] });
  const nothing: MockResponses = Object.fromEntries(
    ["buses.select", "rpc.bus_crew_of", "bus_routes.select", "bus_route_buses.select", "bus_stops.select", "bus_stop_times.select", "bus_places.select"].map((key) => [key, { data: [] }]),
  );
  const inSection = (id: string, name: string, level: string, to: string | null, ends: string) => ({
    student_id: id, valid_to: to, students: { full_name: name, admission_no: `N-${id}` },
    sections: { name: "B", class_levels: { name: `Class ${level}`, short_name: level }, academic_sessions: { ends_on: ends } },
  });

  it("the colleagues who work here today and the children in a Section today are asked for: no admin, nobody who left or is yet to come, nobody of another school, no child entered in error", async () => {
    const actor = actorWith({ ...nothing, "staff.select": paged([{ id: "ramesh", full_name: "Ramesh Kumar", email: null }]), "enrollments.select": paged([inSection("aarav", "Aarav Sharma", "6", null, "2027-03-31")]) });
    const here = await readHere(actor, TODAY);
    expect(here.staff).toEqual([{ id: "ramesh", name: "Ramesh Kumar", email: null }]);
    expect(here.children).toEqual([{ id: "aarav", name: "Aarav Sharma", admissionNo: "N-aarav", section: "6-B" }]);
    const filters = (table: string) => actor.mock.callsFor(table).filter((c) => !["select", "order", "range"].includes(c.method)).map((c) => [c.method, ...c.args]);
    // The rows are asked for a page at a time, each page with the same filters.
    expect(filters("staff").slice(0, 4)).toEqual([
      ["eq", "school_id", SCHOOL],
      ["neq", "role", "admin"],
      ["or", `joined_on.is.null,joined_on.lte.${TODAY}`],
      ["or", `left_on.is.null,left_on.gte.${TODAY}`],
    ]);
    expect(filters("enrollments").slice(0, 4)).toEqual([
      ["eq", "school_id", SCHOOL],
      ["neq", "status", "entered_in_error"],
      ["lte", "valid_from", TODAY],
      ["or", `valid_to.is.null,valid_to.gte.${TODAY}`],
    ]);
  });

  it("around the new school year each child is matched once, in the Section of the day, and a child with no place for the new year is not matched", async () => {
    const rows = [
      inSection("aarav", "Aarav Sharma", "6", null, "2027-03-31"),
      inSection("aarav", "Aarav Sharma", "7", null, "2028-03-31"),
      inSection("diya", "Diya Nair", "4", null, "2027-03-31"),
    ];
    const on = async (day: string, begun: unknown[]) =>
      (await readHere(actorWith({ ...nothing, "staff.select": paged([]), "enrollments.select": paged(begun) }), day)).children.map((c) => `${c.name} ${c.section}`);
    expect(await on("2027-03-31", [rows[0], rows[2]])).toEqual(["Aarav Sharma 6-B", "Diya Nair 4-B"]);
    expect(await on("2027-04-01", rows)).toEqual(["Aarav Sharma 7-B"]);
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
