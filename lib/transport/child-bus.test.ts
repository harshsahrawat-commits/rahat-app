import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChildBus } from "./child-bus";

/**
 * The bus on a child's own pages (docs/transport.md, part 3), with the
 * database mocked. Who may read a child's bus is child_bus()'s, proven in
 * supabase/rls.integration.test.ts ("Transport:").
 */

const AT = { schoolId: "school1", studentId: "aarav", today: "2026-12-22" };
const ON = { "rpc.transport_on": { data: true } };
const down = { data: null, error: { message: "down" } };
const row = (trip: string, over: Record<string, unknown> = {}) => ({ trip, bus: "Bus 4", stop: "Sector 21 market", at: trip === "to_school" ? "07:05:00" : "14:35:00", valid_from: "2026-07-01", valid_to: null, ...over });

function read(responses: MockResponses) {
  const db = createMockSupabase({ user: { id: "sunita" }, responses });
  return { db, answer: readChildBus(db as unknown as SupabaseClient<Database>, AT) };
}

describe("a child's bus on the family's page and the staff's child page", () => {
  it("check 7: Aarav's (6-B) mother sees his bus, his stop and the two times", async () => {
    const { db, answer } = read({ ...ON, "rpc.child_bus": { data: [row("to_school"), row("to_home")] } });
    expect(await answer).toEqual({
      data: {
        to_school: { now: { from: "2026-07-01", to: null, value: { bus: "Bus 4", stop: "Sector 21 market", at: "07:05" } }, next: [] },
        to_home: { now: { from: "2026-07-01", to: null, value: { bus: "Bus 4", stop: "Sector 21 market", at: "14:35" } }, next: [] },
      },
      error: null,
    });
    expect(db.callsFor("rpc.child_bus")[0]!.args[0]).toEqual({ p_school: "school1", p_student: "aarav" });
  });

  it("check 2: before his first day on the bus the page already says when he starts", async () => {
    const { data } = await read({ ...ON, "rpc.child_bus": { data: [row("to_school", { valid_from: "2027-01-04" })] } }).answer;
    expect(data?.to_school).toMatchObject({ now: { to: "2027-01-03", value: null }, next: [{ from: "2027-01-04", value: { bus: "Bus 4" } }] });
  });

  it("check 10: at a school that does not use transport nothing is said, and the child's bus is not even asked for", async () => {
    const { db, answer } = read({ "rpc.transport_on": { data: false }, "rpc.child_bus": down });
    expect(await answer).toEqual({ data: null, error: null });
    expect(db.callsFor("rpc.child_bus")).toEqual([]);
  });

  it("check 6: the Class teacher of 4-A opens Aarav's (6-B) page and reads nothing about his bus", async () => {
    const refused = { data: null, error: { message: "not yours to see", code: "42501", hint: "transport_not_yours" } };
    expect(await read({ ...ON, "rpc.child_bus": refused }).answer).toEqual({ data: null, error: null });
  });

  it("a child on no bus, whose bus has not changed in the last 30 days, has nothing said about buses", async () => {
    const { db, answer } = read({ ...ON, "rpc.child_bus": { data: [] }, "rpc.bus_rides_changed": { data: [] } });
    expect(await answer).toEqual({ data: null, error: null });
    // The 30 days the news of a change stays on the home page, and this child's changes only.
    expect(db.callsFor("rpc.bus_rides_changed").map((c) => [c.method, ...c.args])).toEqual([
      ["rpc", { p_school: "school1", p_since: "2026-11-23T00:00:00+05:30" }],
      ["eq", "student_id", "aarav"],
    ]);
  });

  it("the day after Aarav is taken off the bus, See bus on that news opens a page that says he is on none", async () => {
    const { data } = await read({ ...ON, "rpc.child_bus": { data: [] }, "rpc.bus_rides_changed": { data: [{ student_id: "aarav" }] } }).answer;
    const none = { now: { from: "2026-12-22", to: null, value: null }, next: [] };
    expect(data).toEqual({ to_school: none, to_home: none });
  });

  it("a child on a bus is never asked about again", async () => {
    const { db, answer } = read({ ...ON, "rpc.child_bus": { data: [row("to_school")] } });
    expect((await answer).data?.to_school.now.value).toMatchObject({ bus: "Bus 4" });
    expect(db.callsFor("rpc.bus_rides_changed")).toEqual([]);
  });

  it("a read that failed is an error, never a child on no bus", async () => {
    expect((await read({ "rpc.transport_on": down }).answer).error).toBeTruthy();
    expect((await read({ ...ON, "rpc.child_bus": down }).answer).error).toBeTruthy();
    expect((await read({ ...ON, "rpc.child_bus": { data: [] }, "rpc.bus_rides_changed": down }).answer).error).toBeTruthy();
  });
});
