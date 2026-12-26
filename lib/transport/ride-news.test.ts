import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { busNews, readRideChangesForStaff } from "./ride-news";

// The news of the children's changed buses for the school's staff
// (docs/transport.md, part 3): the home page's "For your information" and the
// day's list. A list that could not be read is an error, never no news.

const SCHOOL = "11111111-1111-1111-1111-111111111111";
const TODAY = "2027-01-08";
const SINCE = "2026-12-10T00:00:00+05:30";

function actorWith(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  return { supabase: supabase as never, schoolId: SCHOOL, mock: supabase };
}

const change = (student_id: string, changed_at = "2027-01-08T04:30:00+00:00") => ({
  student_id,
  changed_at,
  reason: "The road to Sector 21 is dug up",
  trip: "to_school",
  valid_from: "2027-01-11",
  valid_to: "2027-01-15",
  was_bus: "Bus 4",
  was_stop: "Sector 21 market",
  was_at: "07:05:00",
  bus: "Bus 4",
  stop: "Sector 21 market",
  at: "06:55:00",
});
const two = { data: [change("aarav"), change("riya")] };
const down = { error: { message: "down" } };

describe("the staff's news of the children's changed buses", () => {
  it("the principal and Mr Khan (Transport in-charge) read every child's change, with the names", async () => {
    for (const whole of [{ "rpc.schools_i_principal": { data: [SCHOOL] } }, { "rpc.schools_i_keep_transport": { data: [SCHOOL] } }] as MockResponses[]) {
      const actor = actorWith({
        "rpc.bus_rides_changed": two,
        ...whole,
        "students.select": { data: [{ id: "aarav", full_name: "Aarav Sharma" }, { id: "riya", full_name: "Riya Sharma" }] },
      });
      const news = await busNews(actor, SINCE);
      expect(news.changes.map((c) => c.studentId)).toEqual(["aarav", "riya"]);
      expect([...news.names]).toEqual([["aarav", "Aarav Sharma"], ["riya", "Riya Sharma"]]);
      expect(actor.mock.callsFor("rpc.bus_rides_changed")[0]!.args).toEqual([{ p_school: SCHOOL, p_since: SINCE }]);
    }
  });

  it("Mrs Sharma (teacher; Class teacher of 6-B) reads Aarav's (6-B) alone: her own daughter Riya's (4-A) is in the family's app", async () => {
    const actor = actorWith({ "rpc.bus_rides_changed": two, "rpc.children_i_class_teach": { data: ["aarav"] }, "students.select": { data: [{ id: "aarav", full_name: "Aarav Sharma" }] } });
    expect((await busNews(actor, SINCE)).changes.map((c) => c.studentId)).toEqual(["aarav"]);
  });

  it("a mother who keeps transport, or is principal, at another school reads no news of her own daughter Riya's bus as staff here", async () => {
    const OTHER = "22222222-2222-2222-2222-222222222222";
    for (const elsewhere of ["rpc.schools_i_keep_transport", "rpc.schools_i_principal"]) {
      const actor = actorWith({ "rpc.bus_rides_changed": two, [elsewhere]: { data: [OTHER] } });
      expect((await busNews(actor, SINCE)).changes, elsewhere).toEqual([]);
    }
  });

  it("check 10: a school without the transport module asks one question and nothing more", async () => {
    const actor = actorWith({ "rpc.bus_rides_changed": { data: [] } });
    expect(await busNews(actor, SINCE)).toEqual({ changes: [], names: new Map() });
    expect(actor.mock.calls.map((c) => c.table)).toEqual(["rpc.bus_rides_changed"]);
  });

  it("reads past the 1,000 rows one request returns, so no family's change is left out of the school's list", async () => {
    const all = Array.from({ length: 1500 }, (_, i) => change(`child-${i}`));
    const actor = actorWith({ "rpc.bus_rides_changed": { data: all }, "rpc.schools_i_principal": { data: [SCHOOL] } });
    expect(await readRideChangesForStaff(actor, SINCE)).toHaveLength(1500);
  });

  it("the day's list stops at the end of its day", async () => {
    const actor = actorWith({ "rpc.bus_rides_changed": { data: [] } });
    await readRideChangesForStaff(actor, `${TODAY}T00:00:00+05:30`, "2027-01-09T00:00:00+05:30");
    expect(actor.mock.callsFor("rpc.bus_rides_changed").find((c) => c.method === "lt")?.args).toEqual(["changed_at", "2027-01-09T00:00:00+05:30"]);
  });

  it("a failed read is an error, never no news", async () => {
    await expect(busNews(actorWith({ "rpc.bus_rides_changed": down }), SINCE)).rejects.toThrow();
    for (const broken of ["rpc.schools_i_principal", "rpc.schools_i_keep_transport", "rpc.children_i_class_teach"]) {
      await expect(busNews(actorWith({ "rpc.bus_rides_changed": two, [broken]: down }), SINCE), broken).rejects.toThrow();
    }
    await expect(
      busNews(actorWith({ "rpc.bus_rides_changed": two, "rpc.schools_i_principal": { data: [SCHOOL] }, "students.select": down }), SINCE),
    ).rejects.toThrow();
  });
});
