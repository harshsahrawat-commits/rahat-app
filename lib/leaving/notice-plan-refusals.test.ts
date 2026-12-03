import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NOTICE_PLAN_HINTS, NOTICE_PLAN_WORDS, noticePlanRefusal } from "./notice-plan-refusals";

// Apply's hints (migration 20261201120000), each put into words: a new hint there is added here, or a refusal would
// read "try again".
const MIGRATION = readFileSync(path.join(__dirname, "../../supabase/migrations", "20261201120000_notice_plan_apply.sql"), "utf8");

describe("the admin's Apply on the plan for a leaver's classes: why it was refused, in words", () => {
  it("knows exactly the hints the migration raises", () => {
    const raised = [...MIGRATION.matchAll(/hint = '(notice_plan_[a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(raised)).toEqual(new Set(NOTICE_PLAN_HINTS));
  });

  it("puts every hint, and every timetable check Apply can meet, into words of its own", () => {
    const guards = ["lesson_teacher_busy", "lesson_room_busy", "lesson_section_busy", "lesson_group_closed", "lesson_outside_session", "lesson_teacher_admin", "lesson_teacher_left", "lesson_has_cover", "class_teacher_taken", "group_closed"];
    for (const hint of [...NOTICE_PLAN_HINTS, ...guards]) expect(noticePlanRefusal({ hint }), hint).not.toBe(NOTICE_PLAN_WORDS.tryAgain);
  });

  it("when Mrs Gupta's classes are given to Mr Arora in one go (Give her the rest) and he already teaches in one of those periods, the admin is told to choose someone else and no swap is mentioned", () => {
    const words = noticePlanRefusal({ hint: "lesson_teacher_busy" }, "rest");
    expect(words).toBe(NOTICE_PLAN_WORDS.restBusy);
    expect(words).toContain("Choose someone else");
    expect(words).not.toMatch(/swap/i);
  });

  it("when Apply meets the same clash, the admin is still told to approve the swap Rahat suggests, or choose someone else", () => {
    expect(noticePlanRefusal({ hint: "lesson_teacher_busy" })).toContain("Approve the swap Rahat suggests, or choose someone else.");
    expect(noticePlanRefusal({ hint: "lesson_teacher_busy" }, "apply")).toBe(NOTICE_PLAN_WORDS.busy);
  });

  it("Give her the rest puts every other refusal into the same words as Apply does", () => {
    for (const hint of ["notice_plan_items", "lesson_room_busy", "lesson_has_cover", "class_teacher_taken", "lesson_teacher_left"]) {
      expect(noticePlanRefusal({ hint }, "rest"), hint).toBe(noticePlanRefusal({ hint }));
    }
  });

  // #1185: the admin chosen to take Mrs Gupta's classes read only "not leaving too", which never says why the admin is refused.
  it("when Mrs Gupta's classes are given to the school's admin, the refusal says the admin can't take classes and neither can someone who is leaving", () => {
    for (const action of ["apply", "rest"] as const) {
      const words = noticePlanRefusal({ hint: "notice_plan_colleague" }, action);
      expect(words, action).toBe(NOTICE_PLAN_WORDS.colleague);
      expect(words, action).toContain("The admin can't take classes");
      expect(words, action).toContain("someone who is leaving");
    }
  });

  it("tells a clash for a colleague apart from a page that is out of date, and anything else asks to try again", () => {
    expect(noticePlanRefusal({ hint: "lesson_teacher_busy" })).toBe(NOTICE_PLAN_WORDS.busy);
    expect(noticePlanRefusal({ hint: "notice_plan_items" })).toBe(NOTICE_PLAN_WORDS.changed);
    expect(noticePlanRefusal({ code: "08006" })).toBe(NOTICE_PLAN_WORDS.tryAgain);
    expect(noticePlanRefusal(null)).toBe(NOTICE_PLAN_WORDS.tryAgain);
  });
});
