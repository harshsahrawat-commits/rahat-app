/**
 * The Class teacher's read of her Section's children against the attendance
 * rules: which children a rule counts once its day has passed, and that a
 * warning kept under an earlier save of a rule still counts for the rule in
 * force (docs/attendance-rules.md).
 */
import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readSectionRules } from "./attendance-rules-read";

const SECTION = "sec-10b";
const SECTION_ROW = {
  id: SECTION,
  name: "B",
  session_id: "ses",
  class_level_id: "cl-10",
  class_levels: { name: "Class 10", short_name: "10", standard_level: 10 },
  academic_sessions: { starts_on: "2026-04-01", ends_on: "2027-03-31" },
};
const BOARD = { id: "rule-now", set_by: "board", min_percent: 75, counted_until: "2027-01-01", close_days: 5, source: null, removed_at: null };
const days = (present: number, absent: number) => ({ present, absent, approved_leave: 0, medical_leave: 0 });

function actorWith(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses: { "sections.select": { data: SECTION_ROW }, ...responses } });
  // attendance_rule_counts() is narrowed like a table read (.in()), so the mock answers it as one, keeping its arguments.
  const rpcArgs: unknown[] = [];
  supabase.rpc = ((fn: string, args: unknown) => {
    rpcArgs.push(args);
    return supabase.from(`rpc.${fn}`);
  }) as never;
  return { supabase, rpcArgs, actor: { supabase, schoolId: "sch" } as never };
}

describe("readSectionRules", () => {
  it("once the rule's day has passed, counts the children of today's Section who were in the Class that day", async () => {
    const { supabase, rpcArgs, actor } = actorWith({
      "attendance_rules.select": { data: [BOARD] },
      // Today 10-B holds Aarav, moved from 10-A after the rule's day, and Riya, who joined the Class after it.
      "enrollments.select": { data: [{ student_id: "aarav", students: { full_name: "Aarav Sharma" } }, { student_id: "riya", students: { full_name: "Riya Patel" } }] },
      // The whole Class on the rule's day: Aarav (then in 10-A) and Kabir, who is in 10-A still.
      "rpc.attendance_rule_counts.select": { data: [{ student_id: "aarav", ...days(70, 30) }, { student_id: "kabir", ...days(90, 10) }] },
    });
    const read = await readSectionRules(actor, SECTION, "2027-01-10", []);

    expect(rpcArgs[0]).toEqual({ p_rule: "rule-now" });
    // Narrowed to this Section's children today on the server.
    expect(supabase.callsFor("rpc.attendance_rule_counts").find((c) => c.method === "in")?.args).toEqual(["student_id", ["aarav", "riya"]]);
    expect(read?.rules[0].children.map((c) => [c.studentId, c.standing.band])).toEqual([["aarav", "below"]]);
  });

  it("before the rule's day, asks for this Section only", async () => {
    const { rpcArgs, actor } = actorWith({
      "attendance_rules.select": { data: [BOARD] },
      "enrollments.select": { data: [{ student_id: "aarav", students: { full_name: "Aarav Sharma" } }] },
      "rpc.attendance_rule_counts.select": { data: [{ student_id: "aarav", ...days(80, 20) }] },
    });
    await readSectionRules(actor, SECTION, "2026-12-01", []);

    expect(rpcArgs[0]).toEqual({ p_rule: "rule-now", p_section: SECTION });
  });

  it("counts a warning kept under an earlier save of the same kind of rule for the rule in force", async () => {
    const { supabase, actor } = actorWith({
      "attendance_rules.select": {
        data: [
          { ...BOARD, id: "rule-before", removed_at: "2026-12-01T05:00:00Z" },
          BOARD,
          { ...BOARD, id: "school-before", set_by: "school", min_percent: 85, removed_at: "2026-11-01T05:00:00Z" },
        ],
      },
      "enrollments.select": { data: [{ student_id: "aarav", students: { full_name: "Aarav Sharma" } }] },
      "rpc.attendance_rule_counts.select": { data: [{ student_id: "aarav", ...days(76, 24) }] },
      "attendance_warnings.select": (chain: CallRecord[]) => {
        const asked = chain.find((c) => c.method === "in" && c.args[0] === "rule_id")?.args[1] as string[];
        const kept = [
          { rule_id: "rule-before", student_id: "aarav", band: "close", sent_at: "2026-11-20T06:00:00Z" },
          { rule_id: "school-before", student_id: "aarav", band: "below", sent_at: "2026-10-20T06:00:00Z" },
        ];
        return { data: kept.filter((w) => asked.includes(w.rule_id)) };
      },
    });
    const read = await readSectionRules(actor, SECTION, "2026-12-02", []);

    expect(read?.rules.map((r) => r.id)).toEqual(["rule-now"]);
    expect(read?.rules[0].children[0].warned).toEqual({ band: "close", on: "2026-11-20" });
    // A removed rule of another kind, with no rule of its kind in force, is not asked about.
    const inAsked = supabase.callsFor("attendance_warnings").find((c) => c.method === "in" && c.args[0] === "rule_id");
    expect(inAsked?.args[1]).toEqual(["rule-before", "rule-now"]);
  });
});
