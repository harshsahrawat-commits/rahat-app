import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readWaysChanges } from "./ways-changes-read";

// The kept changes to a school's ways to pay (migration 20261223020000): the
// Online payments page lists every one, its first UPI ID among them, and the
// "For your information" list takes at most the number it asks for (review
// of #1555: the page said "Every change" and showed the newest 20).

const SCHOOL = "11111111-1111-1111-1111-111111111111";

function reader() {
  const supabase = createMockSupabase({
    user: { id: "u" },
    responses: { "fee_pay_ways_changes.select": { data: [], error: null } },
  });
  return { supabase, actor: { supabase: supabase as never, schoolId: SCHOOL } };
}

describe("reading the changes to the UPI and bank details", () => {
  it("reads every change when no limit is asked for, as the Online payments page does", async () => {
    const { supabase, actor } = reader();
    await readWaysChanges(actor);
    expect(supabase.callsFor("fee_pay_ways_changes").map((c) => c.method)).not.toContain("limit");
  });

  it("reads at most the number asked for, as For your information does", async () => {
    const { supabase, actor } = reader();
    await readWaysChanges(actor, { limit: 50 });
    expect(supabase.callsFor("fee_pay_ways_changes")).toContainEqual(expect.objectContaining({ method: "limit", args: [50] }));
  });
});
