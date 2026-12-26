import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A child's bus for the family, with the session mocked: a stranger's child
 * and a malformed id get the same 404, a failed read is a 502 and never "on no
 * bus". What a family may read is child_bus()'s, proven in the tenant-isolation
 * suite ("Transport:").
 */

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const AARAV = "11111111-2222-3333-4444-555555555555";
const DIYA = "99999999-8888-7777-6666-555555555555";
const OWN = { "rpc.parent_children_display": { data: [{ student_id: AARAV, school_id: "s1", school_name: "Dev School", class_label: "6-B" }] } };
const ON = { "rpc.transport_on": { data: true } };
const ride = (trip: string, at: string) => ({ trip, bus: "Bus 4", stop: "Sector 21 market", at, valid_from: "2026-07-01", valid_to: null });
const down = { data: null, error: { message: "down" } };

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const call = (studentId = AARAV) => GET(new Request(`http://localhost/api/parent/children/${studentId}/bus`), { params: Promise.resolve({ studentId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a child's bus for the family", () => {
  it("nobody signed in is asked to sign in again", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
  });

  it("check 7: Aarav's (6-B) mother reads his bus, his stop and the two times, and nobody keeps a copy on the way", async () => {
    const supabase = signedIn({ ...OWN, ...ON, "rpc.child_bus": { data: [ride("to_school", "07:05:00"), ride("to_home", "14:35:00")] } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const { bus } = await res.json();
    expect(bus.to_school.now.value).toEqual({ bus: "Bus 4", stop: "Sector 21 market", at: "07:05" });
    expect(bus.to_home.now.value).toEqual({ bus: "Bus 4", stop: "Sector 21 market", at: "14:35" });
    // The school is the one the child is at, never one the address names.
    expect(supabase.callsFor("rpc.child_bus")[0]!.args[0]).toEqual({ p_school: "s1", p_student: AARAV });
  });

  it("check 7: another family's child, and an address that names no child, are the same not found", async () => {
    const supabase = signedIn({ ...OWN, ...ON, "rpc.child_bus": { data: [ride("to_school", "07:05:00")] } });
    const stranger = await call(DIYA);
    expect(stranger.status).toBe(404);
    const malformed = await call("not-a-child");
    expect(malformed.status).toBe(404);
    expect(await malformed.json()).toEqual(await stranger.json());
    expect(supabase.callsFor("rpc.child_bus")).toEqual([]);
  });

  it("check 10: at a school that does not use transport the answer is nothing to show", async () => {
    signedIn({ ...OWN, "rpc.transport_on": { data: false } });
    expect(await (await call()).json()).toEqual({ ok: true, bus: null });
  });

  it("a read that failed says so, never that the child is on no bus", async () => {
    for (const responses of [{ "rpc.parent_children_display": down }, { ...OWN, "rpc.transport_on": down }, { ...OWN, ...ON, "rpc.child_bus": down }]) {
      signedIn(responses);
      const res = await call();
      expect(res.status).toBe(502);
      expect((await res.json()).ok).toBe(false);
    }
  });
});
