import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// Your bus is the one page of the school a driver and a marshal have. Which
// bus is theirs today and which children are on it is the database's answer
// alone (supabase/rls.integration.test.ts, "Transport"); what is tested here
// is who gets the page at all, and that a read that failed is never shown as
// a bus with nobody on it.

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
const move = (over: object) => ({ bus_id: "bus4", student_id: "diya", child: "Diya Rao", section: "1-A", trip: "to_school", what: "joins", on_day: TODAY, until: null, stop: "Sector 6", at: "07:05:00", was_stop: null, ...over });

describe("what Your bus reads", () => {
  it("today's bus with the other of its two people, and the days still to come apart from it", async () => {
    const supabase = client({
      "rpc.my_bus_turns": { data: [turn({}), turn({ bus_id: "bus7", bus: "Bus 7", number_plate: null, valid_from: "2026-12-24", valid_to: "2026-12-24", is_today: false, with_name: null })] },
      "rpc.my_bus_stops": { data: [] },
      "rpc.my_bus_children": { data: [] },
      "rpc.my_bus_joining_leaving": { data: [] },
    });
    const { today, coming } = await readYourBus({ supabase: supabase as never, schoolId: SCHOOL }, TODAY);
    expect(today).toMatchObject({ bus: "Bus 4", numberPlate: "DL 1P C 4321", job: "driver", other: "Kavita Devi" });
    expect(coming).toEqual([{ busId: "bus7", bus: "Bus 7", numberPlate: null, job: "driver", from: "2026-12-24", to: "2026-12-24" }]);
    for (const read of ["my_bus_turns", "my_bus_stops", "my_bus_children", "my_bus_joining_leaving"]) {
      expect(supabase.callsFor(`rpc.${read}`)[0]!.args).toEqual([{ p_school: SCHOOL }]);
    }
  });

  it("asks for no child at all on a day the person is on no bus", async () => {
    const supabase = client({ "rpc.my_bus_turns": { data: [turn({ valid_from: "2026-12-24", is_today: false })] } });
    const { today, coming } = await readYourBus({ supabase: supabase as never, schoolId: SCHOOL }, TODAY);
    expect(today).toBeNull();
    expect(coming).toHaveLength(1);
    expect(supabase.callsFor("rpc.my_bus_children")).toHaveLength(0);
    expect(supabase.callsFor("rpc.my_bus_stops")).toHaveLength(0);
  });

  it("marks as new a child who joined this bus or this stop today or in the week before, never one still to come or one who left", async () => {
    const supabase = client({
      "rpc.my_bus_turns": { data: [turn({})] },
      "rpc.my_bus_stops": { data: [{ bus_id: "bus4", route_id: "r1", route: "Rohini", stop_id: "s6", stop: "Sector 6", to_school: "07:05:00", to_home: null }] },
      "rpc.my_bus_children": { data: ["arjun", "diya", "isha", "kabir", "meera"].map((id) => ({ bus_id: "bus4", student_id: id, child: id, section: "1-A", stop_id: "s6", trip: "to_school" })) },
      "rpc.my_bus_joining_leaving": {
        data: [
          move({}),
          move({ student_id: "arjun", what: "moves", on_day: "2026-12-18", was_stop: "Sector 10" }),
          move({ student_id: "meera", what: "moves", on_day: "2026-12-23", was_stop: "Sector 6" }),
          move({ student_id: "kabir", what: "leaves", on_day: "2026-12-20", stop: null, at: null, was_stop: "Sector 6" }),
        ],
      },
    });
    const { today } = await readYourBus({ supabase: supabase as never, schoolId: SCHOOL }, TODAY);
    expect(today!.journeys.to_school[0]!.stops[0]!.children.map((c) => [c.id, c.isNew])).toEqual([["arjun", true], ["diya", true], ["isha", false], ["kabir", false], ["meera", false]]);
  });

  it("a read that failed shows an error, never a bus with nobody on it", async () => {
    const whole: MockResponses = {
      "rpc.my_bus_turns": { data: [turn({})] },
      "rpc.my_bus_stops": { data: [] },
      "rpc.my_bus_children": { data: [] },
      "rpc.my_bus_joining_leaving": { data: [] },
    };
    for (const read of Object.keys(whole)) {
      const supabase = client({ ...whole, [read]: { data: null, error: { message: "down" } } });
      await expect(readYourBus({ supabase: supabase as never, schoolId: SCHOOL }, TODAY), read).rejects.toThrow();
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
