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

/** What notice_reach() answers: how many a notice would reach today, or its refusal. */
const reach = (count: number) => ({ "rpc.notice_reach": { data: [{ recipient_count: count, no_sign_in_count: 0 }] } });
const refused = (hint: string) => ({ "rpc.notice_reach": { error: { message: "refused", code: "42501", hint } } });

describe("whether Mrs Sharma may write her notice again", () => {
  it("yes, while the database would still send it to that teaching group", async () => {
    await expect(mayWriteAgain(actor({ ...may([["group", "english-3a"]]), ...reach(12) }), { audience: "group", targets: ["english-3a"] })).resolves.toBe(true);
  });

  it("no, once the group has closed or the admin has taken the sending of notices away from her", async () => {
    await expect(mayWriteAgain(actor(may([["section", "3-b"]])), { audience: "group", targets: ["english-3a"] })).resolves.toBe(false);
    await expect(mayWriteAgain(actor(may([]), []), { audience: "group", targets: ["english-3a"] })).resolves.toBe(false);
  });

  it("no, when one of the two Classes it went to is no longer hers to write to", async () => {
    await expect(mayWriteAgain(actor({ ...may([["classes", "iii"]]), ...reach(30) }), { audience: "classes", targets: ["iii", "iv"] })).resolves.toBe(false);
  });

  it("no, when nobody is in that audience any more", async () => {
    await expect(mayWriteAgain(actor({ ...may([["staff_subject", "french"]]), ...reach(0) }), { audience: "staff_subject", targets: ["french"] })).resolves.toBe(false);
  });

  it("yes for the whole school's parents while she may still write to them, and no afterwards", async () => {
    await expect(mayWriteAgain(actor({ ...may([["school", null]]), ...reach(400) }), { audience: "school", targets: [] })).resolves.toBe(true);
    await expect(mayWriteAgain(actor(may([["section", "3-a"]])), { audience: "school", targets: [] })).resolves.toBe(false);
  });

  it("yes for the families of the Chess Club while she is in charge of it, and no once somebody else is", async () => {
    await expect(mayWriteAgain(actor({ ...may([["student_group", "chess-club"]]), ...reach(2) }), { audience: "student_group", targets: ["chess-club"] })).resolves.toBe(true);
    await expect(mayWriteAgain(actor(may([["section", "3-a"]])), { audience: "student_group", targets: ["chess-club"] })).resolves.toBe(false);
  });

  it("for one child's parents, no once the child is beyond her reach or the admission was taken back", async () => {
    const rows = may([["section", "3-a"]]);
    await expect(mayWriteAgain(actor({ ...rows, ...reach(1) }), { audience: "child", targets: ["aarav"] })).resolves.toBe(true);
    await expect(mayWriteAgain(actor({ ...rows, ...refused("notice_out_of_reach") }), { audience: "child", targets: ["aarav"] })).resolves.toBe(false);
  });

  it("a read that fails is an error, not a missing button", async () => {
    const me = actor({ ...may([["section", "3-a"]]), "rpc.notice_reach": { error: { message: "timeout", code: "57014" } } });
    await expect(mayWriteAgain(me, { audience: "section", targets: ["3-a"] })).rejects.toThrow();
  });
});
