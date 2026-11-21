import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { coverCopy } from "./copy";
import { LEAVE_COPY } from "../leave/copy";
import { COVER_HINTS, LEAVE_END_HINTS, coverRefusal, refusalWords } from "./refusals";

// The absence and cover functions' hints (migration 20261115060000, and
// report_absence() again in 20261121090000, which gave it the person's own
// words), each put into words: a new hint there is added here, or a refusal
// would read "try again".
const MIGRATION = ["20261115060000_timetable_and_cover.sql", "20261121090000_emergency_leave.sql"]
  .map((file) => readFileSync(path.join(__dirname, "../../../supabase/migrations", file), "utf8"))
  .join("\n");
const E = coverCopy(DEFAULT_TERMS).errors;

// Staff leave replaced withdraw_absence(): an absence an approved leave made
// ends only through leave_end_check(), whose leave hints are worded here too.
const LEAVE_MIGRATION = readFileSync(path.join(__dirname, "../../../supabase/migrations", "20261117060000_staff_leave.sql"), "utf8");
/** One function's body in the leave migration, from its create to its closing $$. */
function body(name: string): string {
  const at = LEAVE_MIGRATION.indexOf(`create or replace function public.${name}(`);
  if (at < 0) throw new Error(`${name} is not in the leave migration`);
  const open = LEAVE_MIGRATION.indexOf("$$", at);
  return LEAVE_MIGRATION.slice(at, LEAVE_MIGRATION.indexOf("$$", open + 2));
}

describe("cover refusals", () => {
  it("knows exactly the absence and cover hints the migration raises", () => {
    const raised = [...MIGRATION.matchAll(/hint = '((?:absence|cover)_[a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(raised)).toEqual(new Set(COVER_HINTS));
  });

  it("puts every hint into words of its own, never the plain try again", () => {
    for (const hint of [...COVER_HINTS, ...LEAVE_END_HINTS]) expect(refusalWords({ hint }, E, "confirm")).not.toBe(E.tryAgain);
  });

  it("knows every hint withdraw_absence() raises since staff leave, the leave ones through leave_end_check()", () => {
    const withdraw = body("withdraw_absence");
    expect(withdraw).toContain("perform public.leave_end_check(");
    const raised = (src: string, kind: string) => [...src.matchAll(new RegExp(`hint = '(${kind}_[a-z_]+)'`, "g"))].map((m) => m[1]);
    for (const hint of raised(withdraw, "absence")) expect(COVER_HINTS).toContain(hint);
    expect(raised(withdraw, "leave")).toEqual([]);
    expect(new Set(raised(body("leave_end_check"), "leave"))).toEqual(new Set(LEAVE_END_HINTS));
  });

  it("says who ends a leave in the Leave page's own words", () => {
    expect(refusalWords({ hint: "leave_not_yours" }, E, "withdraw")).toBe(LEAVE_COPY.errors.notYoursEnd);
    expect(refusalWords({ hint: "leave_has_cover" }, E, "withdraw")).toBe(LEAVE_COPY.errors.hasCover);
    expect(refusalWords({ hint: "leave_sick_day" }, E, "withdraw")).toBe(LEAVE_COPY.errors.sickDay);
  });

  it("reads two saves meeting at one moment, and calls anything else unknown", () => {
    expect(coverRefusal({ code: "40P01" })).toBe("at_that_moment");
    expect(coverRefusal({ code: "40001" })).toBe("at_that_moment");
    expect(coverRefusal({ code: "08006" })).toBe("unknown");
    expect(coverRefusal(null)).toBe("unknown");
    expect(refusalWords({ code: "40P01" }, E, "confirm")).toBe(E.atThatMoment);
    expect(refusalWords({ code: "08006" }, E, "confirm")).toBe(E.tryAgain);
  });

  it("says an absence is over when taking it back finds it ended, and the dates are wrong when reporting it", () => {
    expect(refusalWords({ hint: "absence_when" }, E, "withdraw")).toBe(E.absenceOver);
    expect(refusalWords({ hint: "absence_when" }, E, "report")).toBe(E.when);
  });

  it("tells whoever confirms that a chosen period ended to reload, and whoever calls one off only that it is over", () => {
    expect(refusalWords({ hint: "cover_past" }, E, "confirm")).toBe(E.pastChosen);
    expect(refusalWords({ hint: "cover_past" }, E, "cancel")).toBe(E.past);
  });
});
