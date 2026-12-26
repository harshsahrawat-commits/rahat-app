// Who holds "Leave approver" today, as School set-up > Leave lists them
// (readLeaveApprovers(); audit F-059: a Leave approver can hold departments,
// so Finance's leave reaches its own approver). The database decides who
// reaches whom (leave_approvers(), tested on a real database in
// supabase/rls.integration.test.ts, "staff leave"); this file holds the page's
// words for where each approver applies to the same rows.

import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readLeaveApprovers } from "./read";

const SCHOOL = "school-1";
const TODAY = "2026-12-22";

/** Answers a paged read with its rows on the first page and nothing after, as the real client does. */
function paged(rows: unknown[]) {
  return (chain: CallRecord[]) => {
    const range = chain.find((c) => c.method === "range");
    return { data: range && (range.args[0] as number) > 0 ? [] : rows };
  };
}

const STAFF = [
  { id: "rao", full_name: "Mr Rao", email: null, role: "teacher", user_id: "u-rao", kind_id: null, designation_id: null, joined_on: null, left_on: null },
  { id: "gupta", full_name: "Mrs Gupta", email: null, role: "teacher", user_id: "u-gupta", kind_id: null, designation_id: null, joined_on: null, left_on: null },
  { id: "verma", full_name: "Mrs Verma", email: null, role: "teacher", user_id: "u-verma", kind_id: null, designation_id: null, joined_on: null, left_on: null },
  { id: "kumar", full_name: "Mr Kumar", email: null, role: "teacher", user_id: "u-kumar", kind_id: null, designation_id: null, joined_on: "2027-01-05", left_on: null },
  { id: "admin", full_name: "School admin", email: null, role: "admin", user_id: "u-admin", kind_id: null, designation_id: null, joined_on: "2027-01-05", left_on: null },
];

function approver(id: string, staffId: string, classLevelIds: string[] | null, departmentIds: string[] | null) {
  return {
    id,
    staff_id: staffId,
    code: "leave_approver",
    section_id: null,
    class_level_id: null,
    subject_id: null,
    class_level_ids: classLevelIds,
    department_ids: departmentIds,
    valid_from: "2026-12-01",
    valid_to: null,
  };
}

function school(held: unknown[]) {
  return createMockSupabase({
    responses: {
      "responsibility_assignments.select": paged(held),
      "staff.select": paged(STAFF),
      "class_levels.select": { data: [{ id: "class-6", name: "Class 6", sort_order: 6 }, { id: "class-2", name: "Class 2", sort_order: 2 }] },
      "departments.select": { data: [{ id: "office", name: "Office", sort_order: 1 }, { id: "finance", name: "Finance", sort_order: 2 }] },
    },
  });
}

describe("who holds Leave approver, as School set-up > Leave lists them", () => {
  it("Mr Rao, Leave approver for Finance alone, is listed for Finance, never for the whole school", async () => {
    const list = await readLeaveApprovers(school([approver("a1", "rao", null, ["finance"])]) as never, SCHOOL, TODAY);
    expect(list).toEqual([{ id: "a1", name: "Mr Rao", places: ["Finance"] }]);
  });

  it("Mrs Gupta, Leave approver for Class 6, Class 2 and the Office, is listed for the Classes in the school's order, then the Office", async () => {
    const list = await readLeaveApprovers(school([approver("a2", "gupta", ["class-6", "class-2"], ["office"])]) as never, SCHOOL, TODAY);
    expect(list).toEqual([{ id: "a2", name: "Mrs Gupta", places: ["Class 2", "Class 6", "Office"] }]);
  });

  it("Mrs Verma, Leave approver with no Classes and no departments, is listed for the whole school", async () => {
    const list = await readLeaveApprovers(school([approver("a3", "verma", null, null)]) as never, SCHOOL, TODAY);
    expect(list).toEqual([{ id: "a3", name: "Mrs Verma", places: null }]);
  });
});

// Before their first day a colleague approves nobody's leave: leave_approvers() passes them by, and the leave
// goes where it would if they held nothing, most often to the principal (#1580, Harsh, 22 December 2026).
// supabase/rls.integration.test.ts compares these lists with leave_approvers() on a real database.
describe("a Leave approver added before their first day", () => {
  it("Mr Kumar, Leave approver for the whole school from his first day on 5 January, approves from that day and not today", async () => {
    const list = await readLeaveApprovers(school([approver("a4", "kumar", null, null)]) as never, SCHOOL, TODAY);
    expect(list).toEqual([{ id: "a4", name: "Mr Kumar", places: null, from: "2027-01-05" }]);
  });

  it("on 5 January, his first day, Mr Kumar approves like any other holder", async () => {
    const list = await readLeaveApprovers(school([approver("a4", "kumar", null, null)]) as never, SCHOOL, "2027-01-05");
    expect(list).toEqual([{ id: "a4", name: "Mr Kumar", places: null }]);
  });

  it("the admin account approves from the day it is set up, whatever its joining day says", async () => {
    const list = await readLeaveApprovers(school([approver("a5", "admin", null, null)]) as never, SCHOOL, TODAY);
    expect(list).toEqual([{ id: "a5", name: "School admin", places: null }]);
  });
});
