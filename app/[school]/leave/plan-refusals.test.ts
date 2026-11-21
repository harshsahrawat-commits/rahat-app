import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEAVE_COPY } from "./copy";
import { PLAN_HINTS, planRefusalWords } from "./plan-refusals";

// Apply's hints (migration 20261121150000), each put into words: a new hint
// there is added here, or a refusal would read "try again".
const MIGRATION = readFileSync(path.join(__dirname, "../../../supabase/migrations", "20261121150000_apply_long_leave_plan.sql"), "utf8");
const E = LEAVE_COPY.errors;

describe("Apply's refusals", () => {
  it("knows exactly the plan hints the migration raises", () => {
    const raised = [...MIGRATION.matchAll(/hint = '(plan_[a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(raised)).toEqual(new Set(PLAN_HINTS));
  });

  it("puts every hint, and every guard's refusal Apply can meet, into words of its own", () => {
    const guards = [...MIGRATION.matchAll(/hint = '((?:lesson|class_teacher)_[a-z_]+)'/g)].map((m) => m[1]!);
    for (const hint of [...PLAN_HINTS, ...guards]) {
      // Apply never moves a lesson, rewrites a taught one or ends one before yesterday, and always names the Section.
      if (["lesson_moves", "lesson_started", "lesson_dates", "class_teacher_needs_section"].includes(hint)) continue;
      expect(planRefusalWords({ hint }, E), hint).not.toBe(E.tryAgain);
    }
  });

  it("tells a clash for a colleague apart from a timetable that moved", () => {
    expect(planRefusalWords({ hint: "lesson_teacher_busy" }, E)).toBe(E.planBusy);
    expect(planRefusalWords({ hint: "plan_not_hers" }, E)).toBe(E.planTimetable);
    expect(planRefusalWords({ code: "08006" }, E)).toBe(E.tryAgain);
    expect(planRefusalWords(null, E)).toBe(E.tryAgain);
  });
});
