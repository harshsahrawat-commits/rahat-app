// The office's list of families' open notices (docs/leaving-plan.md, Part 1):
// a notice whose child is no longer admitted, such as an admission the office
// ended as entered in error, brings the office nothing to record.

import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readOpenFamilyNotices, readUdiseWaiting } from "./leaving-notice-reads";

const notice = (id: string, studentId: string) => ({
  id,
  student_id: studentId,
  last_day: "2026-12-15",
  reason: "We are moving to Pune.",
  new_school: null,
  told_by_name: "Priya Mehta",
  told_at: "2026-11-10T04:30:00Z",
});

describe("the office's list of families' notices", () => {
  const adm = (student_id: string, o: Partial<{ left_on: string | null; entered_in_error_at: string | null; admitted_on: string }> = {}) => ({
    student_id,
    left_on: null,
    entered_in_error_at: null,
    admitted_on: "2026-06-01",
    ...o,
  });

  it("Aarav, still admitted, is listed; Meera, whose admission was entered in error, is not", async () => {
    const supabase = createMockSupabase({
      user: { id: "office-1" },
      responses: {
        "rpc.children_i_admit_among": { data: ["aarav", "meera", "kabir"], error: null },
        "child_leaving_notices.select": { data: [notice("n1", "aarav"), notice("n2", "meera")], error: null },
        "student_admissions.select": { data: [adm("aarav"), adm("meera", { left_on: "2026-11-10", entered_in_error_at: "2026-11-10T05:00:00Z" })], error: null },
        "students.select": { data: [{ id: "aarav", full_name: "Aarav Mehta", archived_at: null }, { id: "meera", full_name: "Meera Rao", archived_at: null }], error: null },
      },
    });
    const list = await readOpenFamilyNotices({ supabase: supabase as never, schoolId: "s1" });
    expect(list.map((n) => n.childName)).toEqual(["Aarav Mehta"]);
  });

  it("Mrs Mehta (principal), who admits children for Class VII alone, reads every family's notice but gets no work for Aarav of 3-A, only for Rohan of 7-A", async () => {
    const supabase = createMockSupabase({
      user: { id: "principal-1" },
      responses: {
        "rpc.children_i_admit_among": { data: ["rohan"], error: null },
        "child_leaving_notices.select": { data: [notice("n1", "aarav"), notice("n4", "rohan")], error: null },
        "student_admissions.select": { data: [adm("aarav"), adm("rohan")], error: null },
        "students.select": { data: [{ id: "aarav", full_name: "Aarav Mehta", archived_at: null }, { id: "rohan", full_name: "Rohan Das", archived_at: null }], error: null },
      },
    });
    const list = await readOpenFamilyNotices({ supabase: supabase as never, schoolId: "s1" });
    expect(list.map((n) => n.childName)).toEqual(["Rohan Das"]);
    expect(supabase.calls.find((c) => c.method === "rpc")?.args[0]).toEqual({ p_students: ["aarav", "rohan"] });
  });

  it("Kabir's notice for 15 December 2026 brings no item when his admission begins on 5 January 2027", async () => {
    const supabase = createMockSupabase({
      user: { id: "office-1" },
      responses: {
        "rpc.children_i_admit_among": { data: ["aarav", "meera", "kabir"], error: null },
        "child_leaving_notices.select": { data: [notice("n3", "kabir")], error: null },
        "student_admissions.select": { data: [adm("kabir", { admitted_on: "2027-01-05" })], error: null },
        "students.select": { data: [{ id: "kabir", full_name: "Kabir Singh", archived_at: null }], error: null },
      },
    });
    expect(await readOpenFamilyNotices({ supabase: supabase as never, schoolId: "s1" })).toEqual([]);
  });

  it("when no child with a notice is still admitted, the list is empty", async () => {
    const supabase = createMockSupabase({
      user: { id: "office-1" },
      responses: {
        "child_leaving_notices.select": { data: [notice("n2", "meera")], error: null },
        "student_admissions.select": { data: [], error: null },
        "students.select": { data: [{ id: "meera", full_name: "Meera Rao", archived_at: null }], error: null },
      },
    });
    expect(await readOpenFamilyNotices({ supabase: supabase as never, schoolId: "s1" })).toEqual([]);
  });
});

describe("the office's UDISE+ reminder list", () => {
  it("lists Aarav, whose last day has come, with his TC's number and date, for the school asked about", async () => {
    const supabase = createMockSupabase({
      user: { id: "office-1" },
      responses: {
        "rpc.transfer_udise_waiting": {
          data: [{ student_id: "aarav", full_name: "Aarav Mehta", last_day: "2026-12-15", tc_number: "NGPS/CT/2026-27/0004", tc_issued_on: "2026-12-14" }],
          error: null,
        },
      },
    });
    expect(await readUdiseWaiting({ supabase: supabase as never, schoolId: "s1" })).toEqual([
      { studentId: "aarav", name: "Aarav Mehta", lastDay: "2026-12-15", tcNumber: "NGPS/CT/2026-27/0004", tcIssuedOn: "2026-12-14" },
    ]);
    expect(supabase.calls.find((c) => c.method === "rpc")?.args[0]).toEqual({ p_school: "s1" });
  });

  it("a refused read is an error, never an empty list", async () => {
    const supabase = createMockSupabase({
      user: { id: "office-1" },
      responses: { "rpc.transfer_udise_waiting": { data: null, error: { code: "42501", message: "denied" } } },
    });
    await expect(readUdiseWaiting({ supabase: supabase as never, schoolId: "s1" })).rejects.toThrow();
  });
});
