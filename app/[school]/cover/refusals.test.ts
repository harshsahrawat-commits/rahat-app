import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { coverCopy } from "./copy";
import { LEAVE_COPY } from "../leave/copy";
import { COVER_HINTS, LEAVE_END_HINTS, RECHECK_HINTS, coverRefusal, recheckRefusalWords, refusalWords } from "./refusals";

// The absence and cover functions' hints (migration 20261115060000;
// report_absence() again in 20261121090000, which gave it the person's own
// words; confirm_cover() again in 20261209120000, which refuses the
// principal while the school says never; report_absence() again in
// 20261216110000, which refuses her own day ahead; and in 20261216150000,
// which insists on her reason and words today), each put into words: a new hint
// there is added here, or a refusal would read "try again".
const MIGRATION = [
  "20261115060000_timetable_and_cover.sql",
  "20261121090000_emergency_leave.sql",
  "20261209120000_the_principal_substitutes_only_when_the_school_allows.sql",
  "20261216110000_own_absence_ahead_is_leave.sql",
  "20261216150000_own_absence_today_needs_reason_and_words.sql",
]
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

// answer_recheck() (migration 20261121150000): its own hints, and the cover
// hints it raises itself, each put into words.
const RECHECK_MIGRATION = readFileSync(path.join(__dirname, "../../../supabase/migrations", "20261121150000_recheck_covers_on_closed_days.sql"), "utf8");
const CLOSED = coverCopy(DEFAULT_TERMS).recheck.closed;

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

  it("no longer refuses her own absence or leave once a substitute is confirmed (F-177)", () => {
    const now = readFileSync(path.join(__dirname, "../../../supabase/migrations", "20261209130000_she_cancels_her_own_absence_or_leave_at_any_time.sql"), "utf8");
    const raised = [...now.matchAll(/hint = '([a-z_]+)'/g)].map((m) => m[1]);
    expect(raised).not.toContain("absence_has_cover");
    expect(raised).not.toContain("leave_has_cover");
    for (const hint of raised) expect([...COVER_HINTS, ...LEAVE_END_HINTS]).toContain(hint);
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
    expect(refusalWords({ hint: "absence_ahead_is_leave" }, E, "report")).toBe(E.aheadIsLeave);
  });

  it("asks for her reason and her words today in the Can't come form's own words when the database refuses them (#914)", () => {
    const EMERGENCY = coverCopy(DEFAULT_TERMS).cantCome.emergency;
    expect(refusalWords({ hint: "absence_emergency_reason" }, E, "report")).toBe(EMERGENCY.pickReason);
    expect(refusalWords({ hint: "absence_emergency_words" }, E, "report")).toBe(EMERGENCY.writeWords);
  });

  it("tells whoever confirms that a chosen period ended to reload, and whoever calls one off only that it is over", () => {
    expect(refusalWords({ hint: "cover_past" }, E, "confirm")).toBe(E.pastChosen);
    // A page opened before the school switched the principal off still offers her (#1238).
    expect(refusalWords({ hint: "cover_staff_principal" }, E, "confirm")).toBe(
      "This school doesn't ask the principal to substitute. Choose someone else.",
    );
    expect(refusalWords({ hint: "cover_past" }, E, "cancel")).toBe(E.past);
  });
});

describe("refusals of an answer to a card Rahat raised", () => {
  it("knows exactly the hints of its own answer_recheck() raises, and the cover hints it raises are known to the Cover page", () => {
    const raised = [...RECHECK_MIGRATION.matchAll(/hint = '([a-z_]+)'/g)].map((m) => m[1]!);
    expect(new Set(raised.filter((h) => h.startsWith("recheck_")))).toEqual(new Set(RECHECK_HINTS));
    for (const hint of raised.filter((h) => !h.startsWith("recheck_"))) expect(COVER_HINTS).toContain(hint);
  });

  it("puts each into words, never the plain try again", () => {
    for (const hint of [...RECHECK_HINTS, ...COVER_HINTS]) expect(recheckRefusalWords({ hint }, E, CLOSED)).not.toBe(E.tryAgain);
    expect(recheckRefusalWords({ hint: "recheck_closed" }, E, CLOSED)).toBe(CLOSED);
    expect(recheckRefusalWords({ hint: "cover_past" }, E, CLOSED)).toBe(E.past);
    expect(recheckRefusalWords({ code: "08006" }, E, CLOSED)).toBe(E.tryAgain);
  });
});
