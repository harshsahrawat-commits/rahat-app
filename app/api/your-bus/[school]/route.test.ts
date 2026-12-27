import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The address the marshal's phone sends her taps to and reads the day from
// (docs/transport.md, "The marshal's page"), with the session mocked. Whose
// taps are taken and who reads which child is the database's answer alone
// (supabase/rls.integration.test.ts, "The boarding record").

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { ACCOUNT_HEADER } from "@/lib/transport/bus-taps";
import { GET, POST } from "./route";

const SCHOOL = "11111111-2222-3333-4444-555555555555";
const down = { data: null, error: { message: "down" } };
const row = (over: object = {}) => ({ bus_id: "bus4", route_id: "r1", trip: "to_home", passenger_id: "diya", student_id: "diya", child: "Diya Test", section: "1-A", not_listed: false, stop_id: "s6", why_not: null, is_new: false, needs_person: true, mark_id: "m1", state: "on", state_at: "2027-01-04T08:35:00+00:00", state_stop: null, to_name: null, note: null, ...over });
const journey = (over: object = {}) => ({ bus_id: "bus4", route_id: "r1", trip: "to_home", started_at: "2027-01-04T08:30:00+00:00", left_at: null, finished_at: null, ...over });
const WHOLE: MockResponses = {
  "rpc.my_bus_stops": { data: [{ bus_id: "bus4", route_id: "r1", route: "Rohini", stop_id: "s6", stop: "Sector 6", to_school: "07:05:00", to_home: "14:35:00" }] },
  "rpc.my_bus_journeys": { data: [journey({ trip: "to_school", finished_at: "2027-01-04T02:20:00+00:00" }), journey()] },
  "rpc.my_bus_day": { data: [row()] },
  "rpc.bus_safety": { data: [{ student_id: "diya", blood_group: "B+", allergies: "Peanuts", phones: [{ name: "Asha Test", relation: "mother", phone: "98100 00000" }], may_collect: [{ guardian: "g1", person: null, name: "Asha Test", relation: "mother" }, { guardian: null, person: "p1", name: "Meena Verma", relation: "grandmother" }] }] },
};
const TAP = { id: "tap-1", route: "r1", trip: "to_home", day: "2027-01-04", what: "on", who: "diya", ago: 12 };

let account = "";
function signedIn(responses: MockResponses = {}, userId = `u-${Math.random()}`) {
  account = userId;
  const supabase = createMockSupabase({ user: { id: userId }, responses: { ...WHOLE, ...responses } });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
const at = (school = SCHOOL) => ({ params: Promise.resolve({ school }) });
const read = (school?: string, from = account) => GET(new Request("http://localhost/api/your-bus/x", { headers: { [ACCOUNT_HEADER]: from } }), at(school));
const send = (body: unknown, school?: string, from = account) => POST(new Request("http://localhost/api/your-bus/x", { method: "POST", headers: { [ACCOUNT_HEADER]: from }, body: typeof body === "string" ? body : JSON.stringify(body) }), at(school));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the day on Kavita's (marshal of Bus 4) phone", () => {
  it("holds the stops, the journeys and each child with the last tap, and nobody keeps a copy on the way", async () => {
    signedIn();
    const res = await read();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const { day } = await res.json();
    expect(day.stops).toEqual([{ route: "r1", routeName: "Rohini", id: "s6", name: "Sector 6", to_school: "07:05:00", to_home: "14:35:00" }]);
    expect(day.riders).toEqual([expect.objectContaining({ id: "diya", name: "Diya Test", section: "1-A", needsPerson: true, state: "on", mark: "m1", at: Date.parse("2027-01-04T14:05:00+05:30") })]);
    expect(day.journeys.map((j: { trip: string; finishedAt: number | null }) => [j.trip, j.finishedAt !== null])).toEqual([["to_school", true], ["to_home", false]]);
  });

  it("asks who may collect a child and for the family's phones only for the journey that is on", async () => {
    const supabase = signedIn();
    const { day } = await (await read()).json();
    expect(supabase.callsFor("rpc.bus_safety").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL, p_route: "r1", p_trip: "to_home" }]);
    expect(day.safety).toEqual([
      {
        route: "r1", trip: "to_home", student: "diya", bloodGroup: "B+", allergies: "Peanuts", phones: [{ name: "Asha Test", relation: "mother", phone: "98100 00000" }],
        mayCollect: [{ kind: "guardian", id: "g1", name: "Asha Test", relation: "mother" }, { kind: "person", id: "p1", name: "Meena Verma", relation: "grandmother" }],
      },
    ]);
  });

  it("a read that failed is an error, never a bus with a child missing from it", async () => {
    for (const name of Object.keys(WHOLE)) {
      signedIn({ [name]: down });
      expect((await read()).status, name).toBe(502);
    }
  });

  it("nobody signed in, and an address of no school, get nothing", async () => {
    signedIn();
    expect((await read("sunrise")).status).toBe(404);
    mockResolveApiSession.mockResolvedValue(null);
    expect((await read()).status).toBe(401);
    expect((await send({ taps: [TAP] })).status).toBe(401);
  });
});

describe("the marshal's taps on their way to Rahat", () => {
  it("are saved for the school in the address, and each is answered with the day as it now stands", async () => {
    const supabase = signedIn({ "rpc.record_bus_taps": { data: [{ tap: "tap-1", done: true, answer: "saved" }] } });
    const res = await send({ taps: [{ ...TAP, school: "another" }] });
    expect(supabase.callsFor("rpc.record_bus_taps")[0]!.args[0]).toEqual({ p_school: SCHOOL, p_taps: [TAP] });
    const body = await res.json();
    expect(body.answers).toEqual([{ tap: "tap-1", done: true, answer: "saved" }]);
    expect(body.day.riders).toHaveLength(1);
  });

  it("are never saved under Lata's (marshal of Bus 7) name when she signed in on the same phone meanwhile, nor is her bus shown on Kavita's page", async () => {
    const supabase = signedIn({}, "lata");
    expect((await send({ taps: [TAP] }, SCHOOL, "kavita")).status).toBe(401);
    expect((await read(SCHOOL, "kavita")).status).toBe(401);
    expect(supabase.callsFor("rpc.record_bus_taps")).toHaveLength(0);
    expect(supabase.callsFor("rpc.my_bus_day")).toHaveLength(0);
  });

  it("that could not be saved are an error, so the phone keeps them", async () => {
    signedIn({ "rpc.record_bus_taps": down });
    expect((await send({ taps: [TAP] })).status).toBe(502);
  });

  it("that were saved are answered for, even when the day cannot be read again, so they are not sent twice", async () => {
    signedIn({ "rpc.record_bus_taps": { data: [{ tap: "tap-1", done: true, answer: "saved" }] }, "rpc.my_bus_day": down });
    const res = await send({ taps: [TAP] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ answers: [{ tap: "tap-1", done: true, answer: "saved" }], day: null });
  });

  it("anything that is not a list of taps reaches no record", async () => {
    const supabase = signedIn();
    for (const body of ["{half", { taps: [] }, { taps: [{ ...TAP, id: undefined }] }]) expect((await send(body)).status).toBe(400);
    expect(supabase.callsFor("rpc.record_bus_taps")).toHaveLength(0);
  });

  it("one phone cannot ask without end, and a failure on Rahat's side is not counted against it", async () => {
    signedIn({}, "u-many");
    for (let i = 0; i < 240; i++) expect((await read()).status).toBe(200);
    const res = await read();
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    signedIn({ "rpc.my_bus_day": down }, "u-down");
    for (let i = 0; i < 250; i++) expect((await read()).status).toBe(502);
  });
});
