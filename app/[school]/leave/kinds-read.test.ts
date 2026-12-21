import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readLeaveKinds } from "./read";

// The kinds of leave the Rahat bar offers when someone asks for leave: each says
// whether it uses her paid days, which is the only kind a training she chose
// herself can go with (audit F-178, docs/leave.md).

describe("the kinds of leave the Rahat bar offers", () => {
  it("marks a paid kind with days as using her paid days, and leaves out a retired kind", async () => {
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "leave_types.select": {
          data: [
            { id: "casual", name: "Casual leave", counts: "school_days", sort_order: 1, retired_at: null, paid: true, allowance: "year" },
            { id: "lwp", name: "Leave without pay", counts: "school_days", sort_order: 2, retired_at: null, paid: false, allowance: "none" },
            { id: "old", name: "Old leave", counts: "all_days", sort_order: 3, retired_at: "2026-01-01", paid: true, allowance: "year" },
          ],
        },
      },
    });
    expect(await readLeaveKinds(supabase as never, "school")).toEqual([
      { id: "casual", name: "Casual leave", counts: "school_days", paidDays: true },
      { id: "lwp", name: "Leave without pay", counts: "school_days", paidDays: false },
    ]);
  });
});
