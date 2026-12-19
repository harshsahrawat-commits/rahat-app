/**
 * The principal's and the admin's read of the school's attendance rules: a
 * warning kept under an earlier save of a rule still counts for the rule in
 * force until the rule changes, as on Your Class (docs/attendance-rules.md,
 * "A warning counts until the rule changes").
 */
import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readSchoolRules, readShortageList, readsRegister, registersRead, todaysRegistersRead } from "./attendance-rules-read";

const BOARD = { id: "board-now", class_level_id: "cl-10", set_by: "board", min_percent: 75, counted_until: "2027-01-01", close_days: 5, source: null, removed_at: null };

const SAVED_BEFORE = [
  { ...BOARD, id: "board-before", removed_at: "2026-12-01T05:00:00Z" },
  BOARD,
  { ...BOARD, id: "school-gone", set_by: "school", min_percent: 85, removed_at: "2026-11-01T05:00:00Z" },
];

function admin(rules: object[] = SAVED_BEFORE) {
  const supabase = createMockSupabase({
    user: { id: "u" },
    responses: {
      "schools.select": { data: { current_session_id: "ses" } },
      "academic_sessions.select": { data: { starts_on: "2026-04-01", ends_on: "2027-03-31" } },
      "attendance_rules.select": { data: rules },
      "class_levels.select": { data: [{ id: "cl-10", name: "Class 10", sort_order: 10, standard_level: 10 }] },
      "sections.select": { data: [{ id: "s10a", name: "A", class_level_id: "cl-10", class_levels: { name: "Class 10", short_name: "10" } }] },
      "rpc.attendance_rule_counts.select": { data: [{ student_id: "aarav", section_id: "s10a", present: 76, absent: 24, approved_leave: 0, medical_leave: 0 }] },
      "students.select": { data: [{ id: "aarav", full_name: "Aarav Sharma" }] },
      "enrollments.select": { data: [{ id: "e1", student_id: "aarav", section_id: "s10a" }] },
      "attendance_warnings.select": (chain: CallRecord[]) => {
        const asked = chain.find((c) => c.method === "in" && c.args[0] === "rule_id")?.args[1] as string[];
        const kept = [
          { id: "w1", rule_id: "board-before", student_id: "aarav", band: "close", sent_at: "2026-11-20T06:00:00Z" },
          { id: "w2", rule_id: "school-gone", student_id: "aarav", band: "below", sent_at: "2026-10-20T06:00:00Z" },
        ];
        return { data: kept.filter((w) => asked.includes(w.rule_id)) };
      },
    },
  });
  // attendance_rule_counts() is paged like a table read (.order().range()), so the mock answers it as one.
  supabase.rpc = ((fn: string) => supabase.from(`rpc.${fn}`)) as never;
  return { supabase, actor: { supabase, schoolId: "sch", role: "admin" } as never };
}

describe("readSchoolRules", () => {
  it("counts a warning kept under an earlier save of the same kind of rule for the rule in force", async () => {
    const { supabase, actor } = admin();
    const read = await readSchoolRules(actor, "2026-12-02", []);

    const rules = read?.classes[0].rules ?? [];
    expect(rules.map((r) => r.id)).toEqual(["board-now"]);
    expect(rules[0].sections[0].children[0].warned).toEqual({ band: "close", on: "2026-11-20" });
    // A removed rule of a kind with no rule in force is not asked about.
    const asked = supabase.callsFor("attendance_warnings").find((c) => c.method === "in" && c.args[0] === "rule_id");
    expect(asked?.args[1]).toEqual(["board-before", "board-now"]);
  });

  it("asks again about a child whose family was warned before the line changed, and says when they were warned (audit F-050)", async () => {
    // The Board's line was 75% when Aarav's family was warned on 20 November; the school raised it to 80% on 1 December
    // (a Board rule never goes under 75%, save_attendance_rule()).
    const { actor } = admin([{ ...BOARD, id: "board-before", removed_at: "2026-12-01T05:00:00Z" }, { ...BOARD, min_percent: 80 }]);
    const read = await readSchoolRules(actor, "2026-12-02", []);

    const aarav = read?.classes[0].rules[0].sections[0].children[0];
    expect(aarav?.warned).toBeNull();
    expect(aarav?.warnedBeforeChange).toEqual({ band: "close", on: "2026-11-20" });
  });

  it("a rule saved with no day of its own, then saved again naming the school year's last day, is no change: Aarav's warning still counts", async () => {
    const { actor } = admin([
      { ...BOARD, id: "board-before", counted_until: null, removed_at: "2026-12-01T05:00:00Z" },
      { ...BOARD, counted_until: "2027-03-31" },
    ]);
    const read = await readSchoolRules(actor, "2026-12-02", []);

    const aarav = read?.classes[0].rules[0].sections[0].children[0];
    expect(aarav?.warned).toEqual({ band: "close", on: "2026-11-20" });
    expect(aarav?.warnedBeforeChange).toBeNull();
  });
});

describe("registersRead", () => {
  it("gives the admin every Section", async () => {
    const { actor } = admin();
    expect(await registersRead(actor)).toBe("all");
  });

  it("gives a principal in charge of some Classes only the Sections whose register they may see or take", async () => {
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "rpc.schools_i_admin": { data: [] },
        "rpc.sections_in_scope_list": { data: ["s1a"] },
      },
    });
    const actor = { supabase, schoolId: "sch", role: "principal" } as never;

    const reads = await registersRead(actor);

    expect(reads).not.toBe("all");
    expect(reads === "all" ? [] : [...reads]).toEqual(["s1a"]);
    expect(supabase.callsFor("rpc.sections_in_scope_list").map((c) => c.args)).toEqual([[{ p_code: "attendance.see" }], [{ p_code: "attendance.mark" }]]);
  });

  it("gives a Class teacher her own Section's register although her kind of account holds neither attendance tick (audit F-046)", async () => {
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "rpc.schools_i_admin": { data: [] },
        "rpc.sections_in_scope_list": { data: [] },
        "rpc.registers_i_keep": { data: ["s3a"] },
      },
    });
    const actor = { supabase, schoolId: "sch", role: "office" } as never;

    const reads = await registersRead(actor);

    expect(reads === "all" ? [] : [...reads]).toEqual(["s3a"]);
  });
});

describe("readsRegister", () => {
  it("reads every Section for the admin and only the listed ones for an in-charge (#987)", () => {
    expect(readsRegister("all", "s10b")).toBe(true);
    expect(readsRegister(new Set(["s1a"]), "s1a")).toBe(true);
    expect(readsRegister(new Set(["s1a"]), "s10b")).toBe(false);
  });
});

describe("todaysRegistersRead", () => {
  it("adds the Section an in-charge covers today, and not one covered on another day", async () => {
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "rpc.schools_i_admin": { data: [] },
        "rpc.sections_in_scope_list": { data: ["s1a"] },
        "rpc.registers_i_cover": { data: [{ section_id: "s8b", day: "2026-11-27" }, { section_id: "s9c", day: "2026-11-26" }] },
      },
    });
    const actor = { supabase, schoolId: "sch", role: "principal" } as never;

    const reads = await todaysRegistersRead(actor, "2026-11-27");

    expect(reads === "all" ? [] : [...reads].sort()).toEqual(["s1a", "s8b"]);
  });
});

describe("readShortageList", () => {
  it("says which children's leaves and warnings an in-charge cannot read, rather than that there are none", async () => {
    const RULE = { id: "board-now", class_level_id: "cl-10", session_id: "ses", set_by: "board", min_percent: 75, counted_until: "2027-01-01", close_days: 5, source: null };
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "attendance_rules.select": (chain: CallRecord[]) =>
          chain.some((c) => c.method === "maybeSingle") ? { data: RULE } : { data: [{ id: "board-now", min_percent: 75 }] },
        "academic_sessions.select": { data: { starts_on: "2026-04-01", ends_on: "2027-03-31" } },
        "class_levels.select": { data: { name: "Class 10" } },
        "sections.select": { data: [{ id: "s10a", name: "A", class_level_id: "cl-10", class_levels: { name: "Class 10", short_name: "10" } }] },
        // In charge of Classes 9 and 10: reads 10-A's register, but not the school's leaves or warnings.
        "rpc.schools_i_admin.select": { data: [] },
        "rpc.schools_i_principal.select": { data: [] },
        "rpc.schools_i_read_child_leaves.select": { data: [] },
        "rpc.sections_in_scope_list.select": { data: ["s10a"] },
        "responsibility_assignments.select": (chain: CallRecord[]) =>
          chain.some((c) => c.method === "eq" && c.args[0] === "code" && c.args[1] === "in_charge") ? { data: [{ class_level_ids: ["cl-9", "cl-10"] }] } : { data: [] },
        // Aarav left the in-charge's Classes after the rule's day; Diya is still in 10-A, with no leave or warning.
        "enrollments.select": {
          data: [
            { student_id: "aarav", section_id: "s11b", sections: { class_level_id: "cl-11" } },
            { student_id: "diya", section_id: "s10a", sections: { class_level_id: "cl-10" } },
          ],
        },
        "rpc.attendance_rule_counts.select": {
          data: [
            { student_id: "aarav", section_id: "s10a", present: 60, absent: 40, approved_leave: 0, medical_leave: 0 },
            { student_id: "diya", section_id: "s10a", present: 70, absent: 30, approved_leave: 0, medical_leave: 0 },
            { student_id: "ravi", section_id: "s10a", present: 90, absent: 10, approved_leave: 0, medical_leave: 0 },
          ],
        },
        "students.select": {
          data: [
            { id: "aarav", full_name: "Aarav Sharma", admission_no: null },
            { id: "diya", full_name: "Diya Rao", admission_no: null },
            { id: "ravi", full_name: "Ravi Iyer", admission_no: null },
          ],
        },
        "student_leaves.select": { data: [] },
        "attendance_warnings.select": { data: [] },
      },
    });
    supabase.rpc = ((fn: string) => supabase.from(`rpc.${fn}`)) as never;
    const actor = { supabase, schoolId: "sch", staffId: "bose", role: "principal" } as never;

    const list = await readShortageList(actor, "0b465b98-0000-4000-8000-000000000001", "2027-01-10");

    expect(list?.below.map((c) => [c.studentId, c.leavesHidden, c.warningsHidden])).toEqual([
      ["aarav", true, true],
      ["diya", false, false],
    ]);
    // Asked about the children under the line alone, never by reading every child she leads: a read stops at 1,000 rows.
    expect(supabase.callsFor("rpc.children_i_read_leave_of")).toEqual([]);
    const asked = supabase.callsFor("enrollments").filter((c) => c.method === "in").map((c) => c.args);
    expect(asked).toEqual([["student_id", ["aarav", "diya"]]]);
    expect(supabase.callsFor("responsibility_assignments").filter((c) => c.method === "eq" && c.args[0] === "staff_id").map((c) => c.args[1])).toEqual(["bose", "bose"]);
  });
});
