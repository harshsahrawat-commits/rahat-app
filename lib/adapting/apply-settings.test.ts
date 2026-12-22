import { describe, expect, it } from "vitest";
import { SETTINGS_WORDS, settingsToApply } from "./apply-settings";
import type { RuleLine } from "./plan";

// The exact change Claude Code writes for each line of a plan that names a setting only in words (audit F-246), checked before any is made.

const line = (place: string, words: string): RuleLine => ({ place, words, forKind: null, forCode: null });
const PASS = line("setting.pass_mark_percent", "The pass mark is 40 percent.");
const QUIET = line("setting.quiet_hours", "Nobody is messaged after 8 in the evening.");
const LATE = line("procedure", "Late children report to the office.");
const written = (l: RuleLine, value: unknown) => ({ line: l.words, setting: l.place.slice("setting.".length), value });

describe("the settings a plan names only in words", () => {
  it("takes the exact value written for each line", () => {
    expect(settingsToApply([PASS, LATE, QUIET], [written(PASS, 40), written(QUIET, { from: "20:00", to: "06:00" })])).toEqual({
      ok: true,
      changes: [
        { key: "pass_mark_percent", value: 40, line: PASS.words },
        { key: "quiet_hours", value: { from: "20:00", to: "06:00" }, line: QUIET.words },
      ],
      left: [],
    });
  });

  it("needs nothing where the plan names no setting", () => {
    expect(settingsToApply([LATE], undefined)).toEqual({ ok: true, changes: [], left: [] });
  });

  it("stops the plan and names each line nobody has written a change for", () => {
    const out = settingsToApply([PASS, LATE, QUIET], [written(QUIET, { from: "20:00", to: "06:00" })]);
    expect(out).toEqual({ ok: false, why: SETTINGS_WORDS.missing([PASS]) });
    if (!out.ok) expect(out.why).toContain("pass_mark_percent (the pass mark, as a percentage): The pass mark is 40 percent.");
    expect(settingsToApply([PASS], undefined).ok).toBe(false);
  });

  it("leaves a setting as it is where that is what was written, and says so", () => {
    expect(settingsToApply([PASS], [written(PASS, null)])).toEqual({ ok: true, changes: [], left: [PASS.words] });
  });

  it("refuses a change whose line is not in the plan, or is about another setting", () => {
    expect(settingsToApply([PASS], [written(PASS, 40), { line: "The pass mark is 45 percent.", setting: "pass_mark_percent", value: 45 }])).toEqual({ ok: false, why: SETTINGS_WORDS.notInPlan("pass_mark_percent", "The pass mark is 45 percent.") });
    expect(settingsToApply([PASS], [{ line: PASS.words, setting: "standing_answer_hours", value: 40 }])).toEqual({ ok: false, why: SETTINGS_WORDS.notInPlan("standing_answer_hours", PASS.words) });
    // A line that fits no setting changes none, whatever the file says.
    expect(settingsToApply([LATE], [{ line: LATE.words, setting: "procedure", value: 1 }])).toEqual({ ok: false, why: SETTINGS_WORDS.notInPlan("procedure", LATE.words) });
  });

  it("refuses a value Rahat does not allow for the setting", () => {
    for (const value of [0, 101, "40", 40.5, { percent: 40 }]) expect(settingsToApply([PASS], [written(PASS, value)]), JSON.stringify(value)).toEqual({ ok: false, why: SETTINGS_WORDS.notAllowed("pass_mark_percent", value) });
  });

  it("refuses two different values for one setting, and takes one value two lines share", () => {
    const again = line("setting.pass_mark_percent", "A child passes with 40 out of 100.");
    expect(settingsToApply([PASS, again], [written(PASS, 40), written(again, 33)])).toEqual({ ok: false, why: SETTINGS_WORDS.twice("pass_mark_percent") });
    expect(settingsToApply([PASS, again], [written(PASS, 40), written(again, 40)])).toEqual({ ok: true, changes: [{ key: "pass_mark_percent", value: 40, line: PASS.words }], left: [] });
    // A line about the pass mark that changes nothing stands beside the one that sets it.
    const about = line("setting.pass_mark_percent", "Parents are told when a child is below the pass mark.");
    expect(settingsToApply([PASS, about], [written(about, null), written(PASS, 40)])).toEqual({ ok: true, changes: [{ key: "pass_mark_percent", value: 40, line: PASS.words }], left: [about.words] });
    // The same line written twice is no clearer than two lines.
    expect(settingsToApply([PASS], [written(PASS, 40), written(PASS, null)])).toEqual({ ok: false, why: SETTINGS_WORDS.twice("pass_mark_percent") });
  });

  it("refuses a file that is not a list of changes", () => {
    for (const given of [{}, "x", null, [1], [{ line: PASS.words, setting: "pass_mark_percent" }], [{ ...written(PASS, 40), school: "x" }]]) expect(settingsToApply([PASS], given), JSON.stringify(given)).toEqual({ ok: false, why: SETTINGS_WORDS.shape });
  });

  it("takes one answer for a sentence the plan has twice, as when two people told Rahat the same", () => {
    expect(settingsToApply([PASS, { ...PASS }], [written(PASS, 40)])).toEqual({ ok: true, changes: [{ key: "pass_mark_percent", value: 40, line: PASS.words }], left: [] });
    expect(settingsToApply([PASS, { ...PASS }], [written(PASS, null)])).toEqual({ ok: true, changes: [], left: [PASS.words] });
  });

  it("says that a line is for the Office only, because the setting is one value for the whole school", () => {
    const whoFor = { kinds: [{ id: "kind-office", name: "Office" }], responsibilities: [{ code: "exams", name: "Exams in charge" }] };
    const NOTICE = { ...line("setting.staff_notice_days", "Sixty days' notice is given before leaving."), forKind: "kind-office" };
    const out = settingsToApply([NOTICE], undefined, whoFor);
    expect(out).toEqual({ ok: false, why: expect.stringContaining("Sixty days' notice is given before leaving. For Office only, while the setting is one value for the whole school.") });
    expect(settingsToApply([NOTICE], [written(NOTICE, 60)], whoFor)).toEqual({ ok: true, changes: [{ key: "staff_notice_days", value: 60, line: NOTICE.words, who: "Office" }], left: [] });
    // Said of everyone as well, the value is the whole school's.
    const all = line("setting.staff_notice_days", "Everyone gives sixty days' notice.");
    expect(settingsToApply([NOTICE, all], [written(NOTICE, 60), written(all, 60)], whoFor)).toEqual({ ok: true, changes: [{ key: "staff_notice_days", value: 60, line: NOTICE.words }], left: [] });
    const exams = { ...line("setting.pass_mark_percent", "They keep the pass mark at 40."), forCode: "exams" };
    expect(settingsToApply([exams], [written(exams, 40)], whoFor)).toMatchObject({ changes: [{ who: "Exams in charge" }] });
  });
});
