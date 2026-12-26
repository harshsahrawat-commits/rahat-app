// Salaries names each person as they were in the month it shows: an admin account handed on renames its staff row,
// so the database names the person before on their own months (pay_names_in_month(), 20261223150000). The rule itself
// is tested on a real database in supabase/rls.integration.test.ts ("the admin account handed on", check 13).
import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readSalaryMonth, readStaffMonth } from "./salaries-reads";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const ACCOUNT = "22222222-2222-4222-8222-222222222222";
const TARUN = "33333333-3333-4333-8333-333333333333";

const staffRows = [
  { id: ACCOUNT, full_name: "Kavita Rao", joined_on: "2024-04-01", left_on: null },
  { id: TARUN, full_name: "Tarun Teacher", joined_on: "2024-04-01", left_on: null },
];

describe("Salaries after the admin account is handed on", () => {
  it("names Anita, not Kavita, on November 2026's list and payslip, since the account was handed on to Kavita on 22 December", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "staff.select": { data: staffRows },
        "payslips.select": { data: [] },
        "rpc.pay_names_in_month": { data: [{ staff_id: ACCOUNT, name: "Anita Rao" }] },
      },
    });
    const { staff } = await readSalaryMonth({ supabase: db as never, schoolId: SCHOOL }, "2026-11-01");
    expect(staff.map((s) => s.full_name)).toEqual(["Anita Rao", "Tarun Teacher"]);
    expect(db.callsFor("rpc.pay_names_in_month")).toEqual([expect.objectContaining({ args: [{ p_school: SCHOOL, p_month: "2026-11-01" }] })]);

    const one = createMockSupabase({
      user: { id: "u" },
      responses: {
        "staff.select": { data: staffRows[0] },
        "payslips.select": { data: [] },
        "rpc.pay_names_in_month": { data: [{ staff_id: ACCOUNT, name: "Anita Rao" }] },
      },
    });
    expect((await readStaffMonth({ supabase: one as never, schoolId: SCHOOL }, ACCOUNT, "2026-11-01"))?.person.full_name).toBe("Anita Rao");
  });

  it("keeps Kavita's own name from January 2027, her first own month, when the database names nobody else", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: { "staff.select": { data: staffRows }, "payslips.select": { data: [] }, "rpc.pay_names_in_month": { data: [] } },
    });
    expect((await readSalaryMonth({ supabase: db as never, schoolId: SCHOOL }, "2027-01-01")).staff.map((s) => s.full_name)).toEqual(["Kavita Rao", "Tarun Teacher"]);
  });

  it("shows couldn't load, never Kavita's name on Anita's months, when the names can't be read", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: { "staff.select": { data: staffRows }, "payslips.select": { data: [] }, "rpc.pay_names_in_month": { data: null, error: { message: "boom" } } },
    });
    await expect(readSalaryMonth({ supabase: db as never, schoolId: SCHOOL }, "2026-11-01")).rejects.toThrow(/boom/);
  });
});
