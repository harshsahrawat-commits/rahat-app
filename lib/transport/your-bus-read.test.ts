import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// Your bus is the one page of the school a driver and a marshal have. Which
// bus is theirs today and which children are on it is the database's answer
// alone (supabase/rls.integration.test.ts, "Transport"); what is tested here
// is who gets the page at all, and that a read that failed is never shown as
// a bus with nobody on it. The day itself is bus-day.test.ts.

const { mockStaffForPage, mockMyBusSchools, mockCreateClient } = vi.hoisted(() => ({
  mockStaffForPage: vi.fn(),
  mockMyBusSchools: vi.fn(),
  mockCreateClient: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));
vi.mock("@/lib/supabase/access", () => ({ myBusSchools: mockMyBusSchools }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));

import { busPersonForPage, busTurnsSoon, readYourBus } from "./your-bus-read";

const SCHOOL = "11111111-1111-1111-1111-111111111111";
const TODAY = "2026-12-22";
const RAMESH = { id: SCHOOL, slug: "sunrise", name: "Sunrise", role: "driver", fullName: "Ramesh Kumar", leftOn: null, hasLeft: false };

function client(responses: MockResponses) {
  return createMockSupabase({ user: { id: "u" }, responses });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockMyBusSchools.mockResolvedValue([]);
  mockStaffForPage.mockResolvedValue(null);
});

describe("who may open Your bus", () => {
  it("Ramesh (driver of Bus 4) at his own school, without being asked for as one of its staff", async () => {
    const supabase = client({});
    mockCreateClient.mockResolvedValue(supabase);
    mockMyBusSchools.mockResolvedValue([RAMESH]);
    expect(await busPersonForPage("sunrise")).toEqual({ supabase, schoolId: SCHOOL });
    expect(mockStaffForPage).not.toHaveBeenCalled();
  });

  it("not at another school, and not after his last day", async () => {
    mockMyBusSchools.mockResolvedValue([RAMESH, { ...RAMESH, slug: "oldtown", leftOn: "2026-12-20", hasLeft: true }]);
    expect(await busPersonForPage("moonrise")).toBeNull();
    expect(await busPersonForPage("oldtown")).toBeNull();
  });

  it("Mrs Iyer (teacher), who can be put on a bus for a day, while her school uses transport", async () => {
    const using = client({ "rpc.transport_on": { data: true } });
    mockStaffForPage.mockResolvedValue({ supabase: using, schoolId: SCHOOL, staffId: "st-2" });
    expect(await busPersonForPage("iyer-a")).toEqual({ supabase: using, schoolId: SCHOOL });

    mockStaffForPage.mockResolvedValue({ supabase: client({ "rpc.transport_on": { data: false } }), schoolId: SCHOOL, staffId: "st-2" });
    expect(await busPersonForPage("iyer-b")).toBeNull();
  });

  it("a parent, and anyone who is nobody at the school, does not", async () => {
    expect(await busPersonForPage("parent-a")).toBeNull();
  });

  it("a failed answer about the school's transport shows an error, never a missing page", async () => {
    mockStaffForPage.mockResolvedValue({ supabase: client({ "rpc.transport_on": { error: { message: "down" } } }), schoolId: SCHOOL, staffId: "st-2" });
    await expect(busPersonForPage("iyer-c")).rejects.toThrow();
  });
});

const turn = (over: object) => ({ bus_id: "bus4", bus: "Bus 4", number_plate: "DL 1P C 4321", job: "driver", valid_from: "2026-12-01", valid_to: null, is_today: true, with_name: "Kavita Devi", ...over });
const NOBODY: MockResponses = { "rpc.my_bus_stops": { data: [] }, "rpc.my_bus_journeys": { data: [] }, "rpc.my_bus_day": { data: [] }, "rpc.my_bus_joining_leaving": { data: [] } };

describe("what Your bus reads", () => {
  it("today's bus with the other of its two people, and the days still to come apart from it", async () => {
    const supabase = client({
      "rpc.my_bus_turns": { data: [turn({}), turn({ bus_id: "bus7", bus: "Bus 7", number_plate: null, valid_from: "2026-12-24", valid_to: "2026-12-24", is_today: false, with_name: null })] },
      ...NOBODY,
    });
    const { today, coming } = await readYourBus({ supabase: supabase as never, schoolId: SCHOOL });
    expect(today).toMatchObject({ bus: "Bus 4", numberPlate: "DL 1P C 4321", job: "driver", other: "Kavita Devi" });
    expect(coming).toEqual([{ busId: "bus7", bus: "Bus 7", numberPlate: null, job: "driver", from: "2026-12-24", to: "2026-12-24" }]);
    for (const read of ["my_bus_turns", "my_bus_stops", "my_bus_journeys", "my_bus_day", "my_bus_joining_leaving"]) {
      expect(supabase.callsFor(`rpc.${read}`)[0]!.args).toEqual([{ p_school: SCHOOL }]);
    }
  });

  it("asks for no child at all on a day the person is on no bus", async () => {
    const supabase = client({ "rpc.my_bus_turns": { data: [turn({ valid_from: "2026-12-24", is_today: false })] } });
    const { today, coming } = await readYourBus({ supabase: supabase as never, schoolId: SCHOOL });
    expect(today).toBeNull();
    expect(coming).toHaveLength(1);
    expect(supabase.callsFor("rpc.my_bus_day")).toHaveLength(0);
    expect(supabase.callsFor("rpc.my_bus_stops")).toHaveLength(0);
  });

  it("Diya (1-A) stands on the day's list with her stop, and in Joining and leaving with the day she joined", async () => {
    const supabase = client({
      ...NOBODY,
      "rpc.my_bus_turns": { data: [turn({})] },
      "rpc.my_bus_stops": { data: [{ bus_id: "bus4", route_id: "r1", route: "Rohini", stop_id: "s6", stop: "Sector 6", to_school: "07:05:00", to_home: null }] },
      "rpc.my_bus_day": { data: [{ bus_id: "bus4", route_id: "r1", trip: "to_school", passenger_id: "diya", student_id: "diya", child: "Diya Rao", section: "1-A", not_listed: false, stop_id: "s6", why_not: null, is_new: true, needs_person: true, mark_id: null, state: null, state_at: null, state_stop: null, to_name: null, note: null }] },
      "rpc.my_bus_joining_leaving": { data: [{ bus_id: "bus4", student_id: "diya", child: "Diya Rao", section: "1-A", trip: "to_school", what: "joins", on_day: TODAY, until: null, stop: "Sector 6", at: "07:05:00", was_stop: null }] },
    });
    const { today } = await readYourBus({ supabase: supabase as never, schoolId: SCHOOL });
    expect(today!.day.riders).toEqual([expect.objectContaining({ id: "diya", name: "Diya Rao", stop: "s6", isNew: true })]);
    expect(today!.moves.map((m) => [m.what, m.days, m.children.map((c) => c.name)])).toEqual([["joins", "From 22 December 2026", ["Diya Rao"]]]);
  });

  it("Bus 4 is removed while its children are on the way home: Kavita (marshal) opens the page again and keeps the list to tap, and Ramesh (driver) keeps it to read, although neither has a bus today any more", async () => {
    const out: MockResponses = {
      ...NOBODY,
      "rpc.my_bus_turns": { data: [] },
      "rpc.my_bus_stops": { data: [{ bus_id: "bus4", route_id: "r1", route: "Rohini", stop_id: "s6", stop: "Sector 6", to_school: null, to_home: "14:30:00" }] },
      "rpc.my_bus_journeys": { data: [{ bus_id: "bus4", route_id: "r1", trip: "to_home", started_at: "2026-12-22T08:30:00Z", left_at: "2026-12-22T08:40:00Z", finished_at: null }] },
    };
    const safety = { "rpc.bus_safety": { data: [{ student_id: "diya", blood_group: "B+", allergies: null, phones: [], may_collect: [] }] } };
    const kavita = await readYourBus({ supabase: client({ ...out, ...safety }) as never, schoolId: SCHOOL });
    expect(kavita.today).toBeNull();
    expect(kavita.stillOut).toMatchObject({ job: "marshal", day: { stops: [{ name: "Sector 6" }], journeys: [{ trip: "to_home", finishedAt: null }] } });
    // The driver is answered nothing about what keeps a child safe.
    expect((await readYourBus({ supabase: client(out) as never, schoolId: SCHOOL })).stillOut).toMatchObject({ job: "driver", day: { stops: [{ name: "Sector 6" }] } });
  });

  it("the removed bus is empty: the page shows no bus, and a read that failed shows an error instead", async () => {
    const none: MockResponses = { ...NOBODY, "rpc.my_bus_turns": { data: [] } };
    expect((await readYourBus({ supabase: client(none) as never, schoolId: SCHOOL })).stillOut).toBeNull();
    await expect(readYourBus({ supabase: client({ ...none, "rpc.my_bus_journeys": { data: null, error: { message: "down" } } }) as never, schoolId: SCHOOL })).rejects.toThrow();
  });

  it("a read that failed shows an error, never a bus with nobody on it", async () => {
    const whole: MockResponses = { "rpc.my_bus_turns": { data: [turn({})] }, ...NOBODY };
    for (const read of Object.keys(whole)) {
      const supabase = client({ ...whole, [read]: { data: null, error: { message: "down" } } });
      await expect(readYourBus({ supabase: supabase as never, schoolId: SCHOOL }), read).rejects.toThrow();
    }
  });
});

describe("the way to Your bus from the home page of a teacher put on a bus", () => {
  it("is there on her day and in the week before it, not earlier, and not for a day the bus is not hers", async () => {
    const TURNS = [
      turn({ job: "marshal", valid_from: TODAY, valid_to: TODAY }),
      turn({ bus_id: "bus5", valid_from: TODAY, is_today: false }), // the database says it is not hers today
      turn({ bus_id: "bus7", valid_from: "2026-12-29", is_today: false }),
      turn({ bus_id: "bus9", valid_from: "2026-12-30", is_today: false }),
    ];
    const soon = (turns: unknown[]) => busTurnsSoon({ supabase: client({ "rpc.my_bus_turns": { data: turns } }) as never, schoolId: SCHOOL }, TODAY);
    expect((await soon(TURNS)).map((t) => t.busId)).toEqual(["bus4", "bus7"]);
    expect(await soon([])).toEqual([]);
    await expect(busTurnsSoon({ supabase: client({ "rpc.my_bus_turns": { data: null, error: { message: "down" } } }) as never, schoolId: SCHOOL }, TODAY)).rejects.toThrow();
  });
});
