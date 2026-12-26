import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { signedInAs } from "./signed-in-as";

// Who a refused page says the person is signed in as. A driver and a marshal
// (Harsh, 22 December 2026) sign in by an account kept apart from the staff's
// own, so without asking for them they would be told nothing, or that they
// are a parent.

const SCHOOL = "11111111-1111-1111-1111-111111111111";
const RAMESH = { school_id: SCHOOL, slug: "sunrise", name: "Sunrise", staff_id: "st-9", full_name: "Ramesh Kumar", kind: "driver", left_on: null, has_left: false };

function asked(responses: MockResponses) {
  return createMockSupabase({ user: { id: "u1" }, responses }) as never;
}

describe("who a refused page says the person is signed in as", () => {
  it("names Ramesh as the driver he is, although his own child is at the school too", async () => {
    const supabase = asked({ "staff.select": { data: [] }, "rpc.my_bus_schools": { data: [RAMESH] }, "rpc.parent_children_display": { data: [{ student_id: "s1" }] } });
    expect(await signedInAs(supabase, "u1", SCHOOL)).toEqual({ as: "staff", name: "Ramesh Kumar", kind: "Driver" });
  });

  it("names Kavita as the marshal she is", async () => {
    const supabase = asked({ "staff.select": { data: [] }, "rpc.my_bus_schools": { data: [{ ...RAMESH, full_name: "Kavita Devi", kind: "marshal" }] } });
    expect(await signedInAs(supabase, "u1", SCHOOL)).toEqual({ as: "staff", name: "Kavita Devi", kind: "Marshal" });
  });

  it("still says a parent is a parent", async () => {
    const supabase = asked({ "staff.select": { data: [] }, "rpc.my_bus_schools": { data: [] }, "rpc.parent_children_display": { data: [{ student_id: "s1" }] } });
    expect(await signedInAs(supabase, "u1", SCHOOL)).toEqual({ as: "parent" });
  });
});
