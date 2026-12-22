import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readFeesTile } from "./not-paid-read";

/**
 * The principal's fees tile (docs/fees.md, part 8; the fees plan's check 9):
 * numbers only, for the principal and the admin, once the school keeps fees
 * in Rahat. Who may read the whole school's fees is fee_school_months()'s and
 * fee_family_links()'s rule, proven in the tenant-isolation suite; here, who
 * is asked, what is added up, and that a failed read is said, not hidden.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const SESSION = "00000000-0000-4000-8000-0000000000e1";
const TODAY = "2026-12-11";

function actor(role: string, responses: MockResponses) {
  return { supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL, role };
}

const month = (student_id: string, m: string, due: number, paid = 0) => ({
  student_id,
  month: `2026-${m}-01`,
  due,
  due_on: `2026-${m}-10`,
  paid,
  waiting: 0,
});

// Kabir and Meera share Sunita; Rohan has paid nothing since October.
const SCHOOL_FEES: MockResponses = {
  "schools.select": { data: { current_session_id: SESSION } },
  "academic_sessions.select": { data: { id: SESSION, name: "2026-27" } },
  "rpc.fee_school_months": {
    data: [month("kabir", "11", 7000, 7000), month("kabir", "12", 7000), month("meera", "12", 5000), month("rohan", "11", 5000), month("rohan", "12", 5000)],
  },
  "rpc.fee_family_links": {
    data: [
      { student_id: "kabir", guardian_id: "sunita" },
      { student_id: "meera", guardian_id: "sunita" },
      { student_id: "rohan", guardian_id: "rohans-mother" },
    ],
  },
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readFeesTile", () => {
  it("asks nothing for anyone but the principal and the admin", async () => {
    const a = actor("custom", SCHOOL_FEES);
    expect(await readFeesTile(a, TODAY)).toBeNull();
    expect((a.supabase as unknown as { calls: unknown[] }).calls).toHaveLength(0);
  });

  it("check 9: the principal reads ₹7,000 of ₹29,000 paid and 2 families late, Kabir and Meera counted once", async () => {
    const tile = await readFeesTile(actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [SCHOOL] } }), TODAY);
    expect(tile).toEqual({ paid: 7000, due: 29000, late: 2 });
  });

  it("gives the admin the same tile once she keeps fees at the school", async () => {
    const tile = await readFeesTile(actor("admin", { ...SCHOOL_FEES, "rpc.schools_i_keep_fees": { data: [SCHOOL] } }), TODAY);
    expect(tile).toEqual({ paid: 7000, due: 29000, late: 2 });
  });

  it("check 10: no tile at a school without the fees module", async () => {
    expect(await readFeesTile(actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: false }, "rpc.schools_i_principal": { data: [SCHOOL] } }), TODAY)).toBeNull();
    expect(await readFeesTile(actor("admin", { ...SCHOOL_FEES, "rpc.schools_i_keep_fees": { data: [] } }), TODAY)).toBeNull();
  });

  it("no tile for a principal's account the database does not count as the principal, nor while nothing is charged", async () => {
    expect(await readFeesTile(actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [] } }), TODAY)).toBeNull();
    expect(
      await readFeesTile(actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [SCHOOL] }, "rpc.fee_school_months": { data: [] } }), TODAY),
    ).toBeNull();
  });

  it("says the read failed rather than showing a number", async () => {
    const tile = await readFeesTile(
      actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [SCHOOL] }, "rpc.fee_family_links": { error: { message: "down" } } }),
      TODAY,
    );
    expect(tile).toEqual({ failed: true });
  });
});
