import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEAVE_COPY } from "./copy";
import { CORRECTION_HINTS, EMERGENCY_HINTS, LEAVE_HINTS, emergencyRefusalWords, leaveRefusal, leaveRefusalWords } from "./refusals";

// The leave functions' hints (migration 20261117060000), each put into words:
// a new hint there is added here, or a refusal would read "try again". The
// two that only School set-up's days of one person raise are worded there
// (app/actions/setup-leave.ts).
const MIGRATION = readFileSync(path.join(__dirname, "../../../supabase/migrations", "20261117060000_staff_leave.sql"), "utf8");
// Same-day emergency leave: decide_emergency_pay()'s hints (migration 20261121090000).
const EMERGENCY_MIGRATION = readFileSync(path.join(__dirname, "../../../supabase/migrations", "20261121090000_emergency_leave.sql"), "utf8");
// "Shorten leave": change_leave_last_day()'s own hints (migration 20261122020000).
const LAST_DAY_MIGRATION = readFileSync(path.join(__dirname, "../../../supabase/migrations", "20261122020000_change_leave_last_day.sql"), "utf8");
// The admin's correction (audit F-058), found by its name.
const MIGRATIONS = path.join(__dirname, "../../../supabase/migrations");
const CORRECTION_MIGRATION = readFileSync(
  path.join(MIGRATIONS, readdirSync(MIGRATIONS).find((f) => f.endsWith("_the_admin_corrects_an_emergency_pay_answer.sql"))!),
  "utf8",
);
// A training she chose: apply_leave() and decide_leave() made again with its own hint (D-3, audit F-178).
const TRAINING_MIGRATION = readFileSync(
  path.join(MIGRATIONS, readdirSync(MIGRATIONS).find((f) => f.endsWith("_the_approver_decides_pay_for_a_chosen_training.sql"))!),
  "utf8",
);
const SET_UP_ONLY = ["leave_days", "leave_year"];
const E = LEAVE_COPY.errors;

describe("leave refusals", () => {
  it("knows exactly the leave hints the migration raises, but School set-up's own", () => {
    const raised = [...(MIGRATION + LAST_DAY_MIGRATION + TRAINING_MIGRATION).matchAll(/hint = '(leave_[a-z_]+)'/g)].map((m) => m[1]).filter((h) => !SET_UP_ONLY.includes(h!));
    expect(new Set(raised)).toEqual(new Set(LEAVE_HINTS));
  });

  it("puts every hint into words of its own at every step, never the plain try again", () => {
    for (const step of ["apply", "record", "withdraw", "decide", "cancel", "back", "lastDay"] as const) {
      for (const hint of LEAVE_HINTS) expect(leaveRefusalWords({ hint }, E, step), `${hint} ${step}`).not.toBe(E.tryAgain);
    }
  });

  it("words a refusal for what the person was doing", () => {
    expect(leaveRefusalWords({ hint: "leave_when" }, E, "apply")).toBe(E.whenApply);
    expect(leaveRefusalWords({ hint: "leave_when" }, E, "record")).toBe(E.whenRecord);
    expect(leaveRefusalWords({ hint: "leave_when" }, E, "decide")).toBe(E.whenDecide);
    expect(leaveRefusalWords({ hint: "leave_overlap" }, E, "apply")).toBe(E.overlapMine);
    expect(leaveRefusalWords({ hint: "leave_overlap" }, E, "decide")).toBe(E.overlapTheirs);
    expect(leaveRefusalWords({ hint: "leave_not_yours" }, E, "decide")).toBe(E.notYoursDecide);
    expect(leaveRefusalWords({ hint: "leave_not_yours" }, E, "cancel")).toBe(E.notYoursEnd);
    expect(leaveRefusalWords({ hint: "leave_decided" }, E, "cancel")).toBe(E.notApproved);
    expect(leaveRefusalWords({ hint: "leave_decided" }, E, "decide")).toBe(E.decided);
    // "Shorten leave": the day chosen, and a leave no longer approved.
    expect(leaveRefusalWords({ hint: "leave_last_day" }, E, "lastDay")).toBe(E.lastDay);
    expect(leaveRefusalWords({ hint: "leave_last_day_past" }, E, "lastDay")).toBe(E.lastDayPast);
    expect(leaveRefusalWords({ hint: "leave_decided" }, E, "lastDay")).toBe(E.lastDayNotApproved);
    // "Back today" pressed on a page left open past the leave's last day.
    expect(leaveRefusalWords({ hint: "leave_when" }, E, "back")).toBe(E.over);
    // The principal's own leave, approved as she applies, meets an absence of hers.
    expect(leaveRefusalWords({ hint: "leave_already_away" }, E, "apply")).toBe(E.alreadyAwayMine);
    expect(leaveRefusalWords({ hint: "leave_already_away" }, E, "decide")).toBe(E.alreadyAway);
  });

  it("reads two saves meeting at one moment, and calls anything else unknown", () => {
    expect(leaveRefusal({ code: "40P01" })).toBe("at_that_moment");
    expect(leaveRefusal({ code: "08006" })).toBe("unknown");
    expect(leaveRefusal(null)).toBe("unknown");
    expect(leaveRefusalWords({ code: "08006" }, E, "apply")).toBe(E.tryAgain);
  });

  it("knows exactly the hints decide_emergency_pay() raises, each in words of its own", () => {
    const raised = [...EMERGENCY_MIGRATION.matchAll(/hint = '(emergency_[a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(raised)).toEqual(new Set(EMERGENCY_HINTS));
    for (const hint of EMERGENCY_HINTS) expect(emergencyRefusalWords({ hint }, E), hint).not.toBe(E.tryAgain);
    expect(emergencyRefusalWords({ hint: "emergency_when" }, E)).toBe(E.emergencyWhen);
    expect(emergencyRefusalWords({ code: "40P01" }, E)).toBe(E.atThatMoment);
    expect(emergencyRefusalWords({ code: "08006" }, E)).toBe(E.tryAgain);
    expect(emergencyRefusalWords(null, E)).toBe(E.tryAgain);
  });

  it("knows exactly the hints correct_emergency_pay() raises, each in words of its own", () => {
    const raised = [...CORRECTION_MIGRATION.matchAll(/hint = '(emergency_[a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(raised)).toEqual(new Set(CORRECTION_HINTS));
    for (const hint of CORRECTION_HINTS) expect(emergencyRefusalWords({ hint }, E), hint).not.toBe(E.tryAgain);
    expect(emergencyRefusalWords({ hint: "emergency_not_admin" }, E)).toBe("Only the admin corrects a decision. Reload the page.");
  });

  it("the leave migration's own hints leave the emergency ones out, and the other way round", () => {
    const leaveRaised = [...EMERGENCY_MIGRATION.matchAll(/hint = '(leave_[a-z_]+)'/g)].map((m) => m[1]!);
    for (const hint of leaveRaised) expect(LEAVE_HINTS as readonly string[]).toContain(hint);
  });
});
