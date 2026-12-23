import { describe, expect, it } from "vitest";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { mayWriteAgain } from "./read";

/**
 * Whether "Withdraw & edit" may be offered on a sent notice (#1683): only while
 * the sender may still write to every family it went to. Otherwise the notice
 * would be taken back with no way to send the corrected one.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";

function actor(responses: MockResponses, codes: string[] = ["notices.send"]) {
  const supabase = createMockSupabase({ user: { id: "sharma" }, responses });
  return { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s-sharma", userId: "sharma", role: "teacher", fullName: "Meena Sharma", codes } as unknown as StaffActor;
}

const may = (rows: [string, string | null][]) => ({
  "rpc.notice_audiences": { data: rows.map(([audience, target_id]) => ({ audience, target_id, label: target_id ?? audience, sort_order: 0 })) },
});

describe("whether Mrs Sharma may write her notice again", () => {
  it("yes, while she may still write to that teaching group", async () => {
    await expect(mayWriteAgain(actor(may([["group", "english-3a"]])), { audience: "group", targets: ["english-3a"] })).resolves.toBe(true);
  });

  it("no, once the group has closed or the admin has taken the sending of notices away from her", async () => {
    await expect(mayWriteAgain(actor(may([["section", "3-b"]])), { audience: "group", targets: ["english-3a"] })).resolves.toBe(false);
    await expect(mayWriteAgain(actor(may([]), []), { audience: "group", targets: ["english-3a"] })).resolves.toBe(false);
  });

  it("no, when one of the two Classes it went to is no longer hers to write to", async () => {
    await expect(mayWriteAgain(actor(may([["classes", "iii"]])), { audience: "classes", targets: ["iii", "iv"] })).resolves.toBe(false);
  });

  it("yes for the whole school's parents while she may still write to them, and no afterwards", async () => {
    await expect(mayWriteAgain(actor(may([["school", null]])), { audience: "school", targets: [] })).resolves.toBe(true);
    await expect(mayWriteAgain(actor(may([["section", "3-a"]])), { audience: "school", targets: [] })).resolves.toBe(false);
  });

  it("for one child's parents, yes only while that child is still within her reach", async () => {
    const reach = { ...may([["section", "3-a"]]), "rpc.children_in_scope": { data: ["aarav"] } };
    await expect(mayWriteAgain(actor(reach), { audience: "child", targets: ["aarav"] })).resolves.toBe(true);
    await expect(mayWriteAgain(actor(reach), { audience: "child", targets: ["kavya"] })).resolves.toBe(false);
  });
});
