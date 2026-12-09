/**
 * The Class teacher's read of her Section's children against the attendance
 * rules: which children a rule counts once its day has passed, and that a
 * warning kept under an earlier save of a rule still counts for the rule in
 * force (docs/attendance-rules.md).
 */
import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { attendanceRuleItems } from "@/lib/attendance-rules/staff";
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

// Harsh's decision of 5 Dec 2026 (audit F-050): every change of a rule asks again. A change is a new line, a new day
// it is counted up to, or new "close" days; correcting only where the rule comes from is not a change (the
// coordinator's reading 1 of the second set's plan, 8 Dec 2026).
describe("warning again after an attendance rule changes (audit F-050)", () => {
  // Kabir (10-A) is in school on 373 of 500 days: 74.6%. His family was warned on Tuesday 1 December 2026 that he
  // is below Class 10's 75% line.
  const TEN_A = { ...SECTION_ROW, name: "A" };
  const LINE_75 = { ...BOARD, id: "line-75", source: "CBSE circular of 4 Agust 2025" };
  const WARNED_1_DEC = { rule_id: "line-75", student_id: "kabir", band: "below", sent_at: "2026-12-01T06:00:00Z" };

  function tenA(rules: object[], warnings: object[], kabir = days(373, 127)) {
    return actorWith({
      "sections.select": { data: TEN_A },
      "attendance_rules.select": { data: rules },
      "enrollments.select": { data: [{ student_id: "kabir", students: { full_name: "Kabir Rao" } }] },
      "rpc.attendance_rule_counts.select": { data: [{ student_id: "kabir", ...kabir }] },
      "attendance_warnings.select": (chain: CallRecord[]) => {
        const asked = chain.find((c) => c.method === "in" && c.args[0] === "rule_id")?.args[1] as string[];
        return { data: warnings.filter((w) => asked.includes((w as { rule_id: string }).rule_id)) };
      },
    });
  }

  it("Mrs Rao raises Class 10's line from 75% to 80% on 10 December: Ms Pillai gets a new item for Kabir in Waiting for you", async () => {
    const { actor } = tenA(
      [{ ...LINE_75, removed_at: "2026-12-10T05:00:00Z" }, { ...LINE_75, id: "line-80", min_percent: 80 }],
      [WARNED_1_DEC],
    );
    const read = await readSectionRules(actor, SECTION, "2026-12-10", []);
    const kabir = read?.rules[0].children[0];

    expect(kabir?.needsWarning).toBe(true);
    expect(kabir?.warned).toBeNull();
    expect(kabir?.warnedBeforeChange).toEqual({ band: "below", on: "2026-12-01" });
    const items = attendanceRuleItems("dps", "10-A", read?.rules ?? [], "2026-12-10");
    expect(items.map((i) => i.key)).toEqual(["attendance-rule:line-80:kabir:below"]);
    expect(items[0].detail).toMatch(/^10-A: 74\.6%, .* The family was warned on 1 December 2026, before the rule changed\.$/);
  });

  it("Mrs Rao only corrects the words saying where the rule comes from: Ms Pillai gets no new item for Kabir", async () => {
    const { actor } = tenA(
      [{ ...LINE_75, removed_at: "2026-12-10T05:00:00Z" }, { ...LINE_75, id: "line-75-typo-fixed", source: "CBSE circular of 4 August 2025" }],
      [WARNED_1_DEC],
    );
    const read = await readSectionRules(actor, SECTION, "2026-12-10", []);
    const kabir = read?.rules[0].children[0];

    expect(kabir?.needsWarning).toBe(false);
    expect(kabir?.warned).toEqual({ band: "below", on: "2026-12-01" });
    expect(attendanceRuleItems("dps", "10-A", read?.rules ?? [], "2026-12-10")).toEqual([]);
  });

  it("a change of the day the rule is counted up to, or of how many days count as close, asks again too", async () => {
    for (const changed of [{ counted_until: "2027-01-15" }, { close_days: 8 }]) {
      const { actor } = tenA([{ ...LINE_75, removed_at: "2026-12-10T05:00:00Z" }, { ...LINE_75, id: "line-changed", ...changed }], [WARNED_1_DEC]);
      const read = await readSectionRules(actor, SECTION, "2026-12-10", []);
      expect(read?.rules[0].children[0]).toMatchObject({ needsWarning: true, warned: null });
    }
  });

  it("a rule saved with no day of its own, then saved again naming the school year's last day, is no change: Ms Pillai gets no new item for Kabir", async () => {
    const { actor } = tenA(
      [
        { ...LINE_75, counted_until: null, removed_at: "2026-12-10T05:00:00Z" },
        { ...LINE_75, id: "line-75-to-year-end", counted_until: SECTION_ROW.academic_sessions.ends_on },
      ],
      [WARNED_1_DEC],
    );
    const read = await readSectionRules(actor, SECTION, "2026-12-10", []);

    expect(read?.rules[0].children[0]).toMatchObject({ needsWarning: false, warned: { band: "below", on: "2026-12-01" }, warnedBeforeChange: null });
    expect(attendanceRuleItems("dps", "10-A", read?.rules ?? [], "2026-12-10")).toEqual([]);
  });

  it("a family warned under an earlier line is asked about again even when the line later went back to it", async () => {
    const { actor } = tenA(
      [
        { ...LINE_75, removed_at: "2026-12-05T05:00:00Z" },
        { ...LINE_75, id: "line-80", min_percent: 80, removed_at: "2026-12-10T05:00:00Z" },
        { ...LINE_75, id: "line-75-again" },
      ],
      [WARNED_1_DEC],
    );
    const read = await readSectionRules(actor, SECTION, "2026-12-10", []);
    expect(read?.rules[0].children[0]).toMatchObject({ needsWarning: true, warned: null, warnedBeforeChange: { band: "below", on: "2026-12-01" } });
  });

  it("a family warned that Kabir is close to the line is still asked about again once he falls below it, as before", async () => {
    const { actor } = tenA(
      [{ ...LINE_75, removed_at: "2026-12-10T05:00:00Z" }, { ...LINE_75, id: "line-75-typo-fixed", source: "CBSE circular of 4 August 2025" }],
      [{ ...WARNED_1_DEC, band: "close" }],
    );
    const read = await readSectionRules(actor, SECTION, "2026-12-10", []);
    expect(read?.rules[0].children[0]).toMatchObject({ needsWarning: true, warned: { band: "close", on: "2026-12-01" } });
  });
});
