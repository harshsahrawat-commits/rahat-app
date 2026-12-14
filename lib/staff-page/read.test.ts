// Check 5 of the memory page plan (Harsh approved it on 14 December 2026,
// /mnt/project-files/planning/memory-page/plan.md): "Every employee who opens
// Mrs Sharma's page sees her Classes, responsibilities and Part B lines, and
// never her pay, leave reasons or address."
//
// Who may open the page is the database's answer (every member of the school's
// staff reads teaching_assignments and responsibility_assignments), proven on a
// real database in ./staff-page.integration.test.ts. This test holds what the
// page reads and shows: her work today, the place for Part B, and nothing from
// pay, leave or a home address, even when a row carries one.

import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

vi.mock("server-only", () => ({}));

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const SHARMA = "22222222-2222-4222-8222-222222222222";
const SECTION_8B = "33333333-3333-4333-8333-333333333333";
const CLASS_8 = "44444444-4444-4444-8444-444444444444";
const SCIENCE = "55555555-5555-4555-8555-555555555555";
const GROUP = "66666666-6666-4666-8666-666666666666";
const SESSION = "77777777-7777-4777-8777-777777777777";
const TODAY = "2026-12-14";

function schoolOfMrsSharma(
  leave: typeof LEAVE = LEAVE,
  schoolDays: (from: string, to: string) => number = (from) => (from === "2026-12-02" ? 3 : from === "2026-12-03" ? 1 : 0),
  leftOn: string | null = null,
) {
  return createMockSupabase({
    user: { id: "guard-user" },
    responses: {
      // A row that also carries what must never show, as a careless select would bring it.
      "staff.select": {
        data: {
          id: SHARMA,
          full_name: "Meena Sharma",
          left_on: leftOn,
          staff_designations: { name: "TGT" },
          staff_kinds: { name: "Teacher" },
          address: "14 Civil Lines, Jaipur",
          salary: 52000,
          phone: "9876543210",
        },
        error: null,
      },
      "vocab.select": {
        data: [
          { code: "class_teacher", label: "Class teacher", school_id: null, sort_order: 1, meta: {}, archived_at: null },
          { code: "exam_in_charge", label: "Exam in charge", school_id: SCHOOL, sort_order: 2, meta: {}, archived_at: null },
        ],
        error: null,
      },
      "teaching_assignments.select": (chain) => ({
        data: chain.some((c) => c.method === "range" && (c.args[0] as number) > 0)
          ? []
          : [{ id: "ta1", staff_id: SHARMA, teaching_group_id: GROUP, valid_from: "2026-04-01", valid_to: null }],
        error: null,
      }),
      "responsibility_assignments.select": (chain) => ({
        data: chain.some((c) => c.method === "range" && (c.args[0] as number) > 0)
          ? []
          : [
              { id: "r1", staff_id: SHARMA, code: "class_teacher", section_id: SECTION_8B, class_level_id: null, subject_id: null, class_level_ids: null, valid_from: "2026-04-01", valid_to: null },
              { id: "r2", staff_id: SHARMA, code: "exam_in_charge", section_id: null, class_level_id: null, subject_id: null, class_level_ids: null, valid_from: "2026-04-01", valid_to: null },
            ],
        error: null,
      }),
      "teaching_groups.select": { data: [{ id: GROUP, name: null, kind: "section", subject_id: SCIENCE, closed_on: null }], error: null },
      "teaching_group_sections.select": { data: [{ teaching_group_id: GROUP, section_id: SECTION_8B }], error: null },
      "sections.select": { data: [{ id: SECTION_8B, name: "B", class_level_id: CLASS_8 }], error: null },
      "class_levels.select": { data: [{ id: CLASS_8, name: "Class VIII", short_name: "8", sort_order: 8 }], error: null },
      "subjects.select": { data: [{ id: SCIENCE, name: "Science" }], error: null },
      // Her Part B lines, as the row rule hands them to any member of staff (open, not deleted).
      "staff_patterns.select": {
        data: [
          { id: "line-2", kind: "register_time", facts: { sectionId: SECTION_8B, minutes: 490, days: 11, firstOn: "2026-11-02", latestOn: "2026-11-13" }, found_on: "2026-11-14" },
          { id: "line-1", kind: "usual_substitution", facts: { groupId: GROUP, times: 4, firstOn: "2026-10-02", latestOn: "2026-11-20" }, found_on: "2026-11-21" },
        ],
        error: null,
      },
      // In the Exam cell, which the school has switched on, and in Sports, which it has switched off.
      "department_members.select": {
        data: [
          { id: "d1", valid_to: null, is_head: false, head_from: null, head_to: null, departments: { name: "Exam cell", is_on: true, sort_order: 1 }, department_member_jobs: [] },
          { id: "d2", valid_to: null, is_head: false, head_from: null, head_to: null, departments: { name: "Sports", is_on: false, sort_order: 2 }, department_member_jobs: [] },
        ],
        error: null,
      },
      "schools.select": { data: { current_session_id: SESSION }, error: null },
      "academic_sessions.select": { data: { starts_on: "2026-04-01", ends_on: "2027-03-31" }, error: null },
      // Two taken this session: one for an absent colleague's lesson, one supervised.
      "substitutions.select": { data: [{ on_date: "2026-12-09" }], count: 2, error: null },
      "rpc.staff_on_leave": (chain) => {
        const { p_from, p_to } = chain[0]!.args[0] as { p_from: string; p_to: string };
        return { data: leave.filter((l) => l.starts_on <= p_to && l.ends_on >= p_from), error: null };
      },
      // School days: 2 to 4 December are three, a half day is half.
      "rpc.leave_days": (chain) => {
        const { p_from, p_to, p_half } = chain[0]!.args[0] as { p_from: string; p_to: string; p_half: string | null };
        return { data: p_half ? 0.5 : schoolDays(p_from, p_to), error: null };
      },
    },
  });
}

/** Approved leave as staff_on_leave() answers for a window: names and dates only, never a reason or a type. */
const LEAVE = [
  { staff_id: SHARMA, full_name: "Meena Sharma", starts_on: "2026-12-02", ends_on: "2026-12-04", half: false },
  { staff_id: SHARMA, full_name: "Meena Sharma", starts_on: "2026-09-10", ends_on: "2026-09-10", half: true },
  { staff_id: "99999999-9999-4999-8999-999999999999", full_name: "Ravi Iyer", starts_on: "2026-12-03", ends_on: "2026-12-03", half: false },
];

describe("Mrs Sharma's page, opened by any employee of her school", () => {
  it("Every employee who opens Mrs Sharma's page sees her Classes, responsibilities and Part B lines, and never her pay, leave reasons or address", async () => {
    const { readStaffPage } = await import("./read");
    const supabase = schoolOfMrsSharma();
    const page = await readStaffPage(supabase as never, SCHOOL, SHARMA, TODAY);
    expect(page).not.toBeNull();

    // Her Classes and responsibilities, as the school's records hold them today.
    const lines = page!.partA.held.map((l) => (l.where ? `${l.what}: ${l.where}` : l.what));
    // A department the school switched off does no work of its own, so it is not on the page.
    expect(lines).toEqual(["TGT", "Class teacher of 8-B", "Subject teacher, Science: 8-B", "Exam in charge", "Exam cell department"]);
    expect(page!.partA.substitutions).toEqual({ count: 2, latestOn: "2026-12-09" });
    // Counted this session only, up to yesterday (a lesson later today is not taken yet), and never one called off.
    const counted = supabase.callsFor("substitutions");
    expect(counted).toContainEqual(expect.objectContaining({ method: "gte", args: ["on_date", "2026-04-01"] }));
    expect(counted).toContainEqual(expect.objectContaining({ method: "lte", args: ["on_date", "2026-12-13"] }));
    expect(counted).toContainEqual(expect.objectContaining({ method: "is", args: ["cancelled_at", null] }));

    // Part B stands on the page with her Part A: her lines in fixed words, each with its proof as counts and dates.
    expect(page!.partB.lines).toEqual([
      { id: "line-1", text: "Usually the substitute for Science, 8-B", proof: "From 4 substitutions, 2 October to 20 November." },
      { id: "line-2", text: "Usually takes 8-B's attendance register around 8:10 am", proof: "From 11 days of that attendance register, 2 to 13 November." },
    ]);
    // Her lines only, and never the records behind them.
    const learned = supabase.callsFor("staff_patterns");
    expect(learned).toContainEqual(expect.objectContaining({ method: "eq", args: ["staff_id", SHARMA] }));
    expect(String(learned.find((c) => c.method === "select")!.args[0])).not.toMatch(/_ids/);

    // Never her pay, her leave or a home address: not read, and not passed through.
    const read = supabase.calls.map((c) => c.table);
    for (const table of ["payslips", "pay_batches", "staff_leaves", "staff_absences", "leave_staff_days", "leave_emergencies"]) {
      expect(read).not.toContain(table);
    }
    const staffSelect = supabase.callsFor("staff").find((c) => c.method === "select")!;
    expect(String(staffSelect.args[0])).not.toMatch(/address|salary|pay|phone|email|reason/);
    const shown = JSON.stringify(page);
    expect(shown).not.toMatch(/Civil Lines|52000|9876543210/);
  });

  it("After Mrs Sharma's last day her page shows no Part B lines, since the nightly checks no longer look at her records", async () => {
    const { readStaffPage } = await import("./read");
    const supabase = schoolOfMrsSharma(LEAVE, undefined, "2026-12-01");
    const page = await readStaffPage(supabase as never, SCHOOL, SHARMA, TODAY);
    expect(page!.partB.lines).toEqual([]);
    expect(supabase.callsFor("staff_patterns")).toEqual([]);
    // On her last day itself she is still at the school, and her lines show.
    const lastDay = await readStaffPage(schoolOfMrsSharma(LEAVE, undefined, TODAY) as never, SCHOOL, SHARMA, TODAY);
    expect(lastDay!.partB.lines).toHaveLength(2);
  });

  it("Every employee sees how many days Mrs Sharma was on leave this session, and never why", async () => {
    const { readStaffPage } = await import("./read");
    const supabase = schoolOfMrsSharma();
    const page = await readStaffPage(supabase as never, SCHOOL, SHARMA, TODAY);
    // Her two leaves, each once although a window edge may cross one. Mr Iyer's 3 December is a school day, and is not hers.
    expect(page!.partA.leave).toEqual({ days: 3.5, latestFrom: "2026-12-02", latestTo: "2026-12-04" });
    // Read in windows staff_on_leave() answers (at most 63 days), from the session's first day to today, with no gap.
    const windows = supabase.calls
      .filter((c) => c.table === "rpc.staff_on_leave")
      .map((c) => c.args[0] as { p_school: string; p_from: string; p_to: string });
    expect(windows[0]!.p_from).toBe("2026-04-01");
    expect(windows.at(-1)!.p_to).toBe(TODAY);
    for (const [i, w] of windows.entries()) {
      expect(w.p_school).toBe(SCHOOL);
      expect((Date.parse(w.p_to) - Date.parse(w.p_from)) / 86_400_000).toBeLessThanOrEqual(62);
      if (i > 0) expect(Date.parse(w.p_from) - Date.parse(windows[i - 1]!.p_to)).toBe(86_400_000);
    }
    // Counted in school days, as the leave rules count them.
    const counted = supabase.calls.filter((c) => c.table === "rpc.leave_days").map((c) => c.args[0]);
    expect(counted).toContainEqual({ p_school: SCHOOL, p_counts: "school_days", p_from: "2026-12-02", p_to: "2026-12-04", p_half: null });
    expect(JSON.stringify(page)).not.toMatch(/reason|Medical|Casual/i);
  });

  it("Two leaves on one day both count, a leave across a window's edge counts once, and a leave still running shows its own last day", async () => {
    const { readStaffPage } = await import("./read");
    const leave = [
      // A half day off in the morning, and the sick afternoon that made it a whole day: two rows, one day.
      { staff_id: SHARMA, full_name: "Meena Sharma", starts_on: "2026-09-10", ends_on: "2026-09-10", half: true },
      { staff_id: SHARMA, full_name: "Meena Sharma", starts_on: "2026-09-10", ends_on: "2026-09-10", half: true },
      // 5 to 8 October crosses the edge between the windows of 5 August to 6 October and 7 October to 8 December.
      { staff_id: SHARMA, full_name: "Meena Sharma", starts_on: "2026-10-05", ends_on: "2026-10-08", half: false },
      // From 12 to 18 December, still running on the 14th.
      { staff_id: SHARMA, full_name: "Meena Sharma", starts_on: "2026-12-12", ends_on: "2026-12-18", half: false },
    ];
    const days = (from: string, to: string) => (from === "2026-10-05" && to === "2026-10-08" ? 4 : from === "2026-12-12" && to === "2026-12-14" ? 1 : 0);
    const supabase = schoolOfMrsSharma(leave, days);
    const page = await readStaffPage(supabase as never, SCHOOL, SHARMA, TODAY);
    // 0.5 + 0.5 + 4 + 1 (12 and 13 December are a weekend; counted up to today only).
    expect(page!.partA.leave).toEqual({ days: 6, latestFrom: "2026-12-12", latestTo: "2026-12-18" });
    // The October leave was counted once, from its first day to its last.
    const october = supabase.calls.filter((c) => c.table === "rpc.leave_days" && (c.args[0] as { p_from: string }).p_from === "2026-10-05");
    expect(october).toHaveLength(1);
  });

  it("A leave only on days the school was closed reads as none", async () => {
    const { readStaffPage } = await import("./read");
    const leave = [{ staff_id: SHARMA, full_name: "Meena Sharma", starts_on: "2026-08-15", ends_on: "2026-08-15", half: false }];
    const page = await readStaffPage(schoolOfMrsSharma(leave, () => 0) as never, SCHOOL, SHARMA, TODAY);
    expect(page!.partA.leave).toEqual({ days: 0, latestFrom: null, latestTo: null });
  });

  it("A person who is not on the school's staff is not found", async () => {
    const { readStaffPage } = await import("./read");
    const supabase = createMockSupabase({ responses: { "staff.select": { data: null, error: null } } });
    expect(await readStaffPage(supabase as never, SCHOOL, SHARMA, TODAY)).toBeNull();
  });
});
