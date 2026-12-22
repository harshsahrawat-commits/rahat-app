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

import { addBus, changeBus, removeBus, setBusCrew } from "./transport";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const BUS = id(4);
const SURESH = id(41);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "khan" }, responses });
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

/** What a save asked a database function. */
const asked = (supabase: MockSupabase, fn: string) => supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0]);

/** The page a save opens next, without its `n`, a mark new on every save so the page always loads again (#252). */
async function landing(run: Promise<string>): Promise<string> {
  const to = new URL(await run, "https://rahat.test");
  expect(to.searchParams.get("n")).toMatch(/^[0-9a-z]+$/);
  to.searchParams.delete("n");
  return `${to.pathname}${to.search}${to.hash}`;
}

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
    expect(supabase.calls).toHaveLength(0);
  });

  it("each refusal of the database arrives in its own words", async () => {
    for (const [hint, error] of [
      ["bus_crew_begun", "crew_begun"],
      ["bus_crew_not_here", "crew_not_here"],
      ["bus_crew_elsewhere", "crew_elsewhere"],
      ["transport_not_yours", "not_yours"],
      ["transport_removed", "removed"],
      ["bus_day", "day"],
    ]) {
      setup({ "rpc.set_bus_crew": { error: { code: "P0001", message: "x", hint } } });
      expect(await landing(setBusCrew("nextgen", BUS, form({ job: "driver", person: SURESH, from: "2027-01-11" }))), hint).toBe(
        `/nextgen/transport/buses/${BUS}?error=${error}&at=crew#crew`,
      );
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
