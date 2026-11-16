import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { coverCopy } from "./copy";
import { COVER_HINTS, coverRefusal, refusalWords } from "./refusals";

// The absence and cover functions' hints (migration 20261115060000), each put
// into words: a new hint there is added here, or a refusal would read "try again".
const MIGRATION = readFileSync(path.join(__dirname, "../../../supabase/migrations", "20261115060000_timetable_and_cover.sql"), "utf8");
const E = coverCopy(DEFAULT_TERMS).errors;

describe("cover refusals", () => {
  it("knows exactly the absence and cover hints the migration raises", () => {
    const raised = [...MIGRATION.matchAll(/hint = '((?:absence|cover)_[a-z_]+)'/g)].map((m) => m[1]);
    expect(new Set(raised)).toEqual(new Set(COVER_HINTS));
  });

  it("puts every hint into words of its own, never the plain try again", () => {
    for (const hint of COVER_HINTS) expect(refusalWords({ hint }, E, "confirm")).not.toBe(E.tryAgain);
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
