import { describe, expect, it } from "vitest";
import { awayPassed, awayReport, comparable, type AwayResult } from "./away-read";

describe("comparable", () => {
  it("puts keys in order, so two answers with the same content compare equal", () => {
    expect(comparable({ b: 1, a: { d: [2, { f: 3, e: 4 }], c: null } })).toBe(comparable({ a: { c: null, d: [2, { e: 4, f: 3 }] }, b: 1 }));
  });

  it("sets aside a moment of time and a signed link's token, and nothing a person reads", () => {
    const one = comparable({ at: "2026-11-07T10:31:02.123Z", link: "https://x.test/f.pdf?token=abc&x=1", day: "2026-11-07", name: "Aarav" });
    const two = comparable({ at: "2026-11-07T10:31:03+05:30", link: "https://x.test/f.pdf?token=xyz&x=1", day: "2026-11-07", name: "Aarav" });
    expect(one).toBe(two);
    expect(comparable({ day: "2026-11-07" })).not.toBe(comparable({ day: "2026-11-08" }));
    expect(comparable({ name: "Aarav" })).not.toBe(comparable({ name: "Diya" }));
  });
});

describe("awayReport", () => {
  const same: AwayResult = {
    seat: "teacher",
    asker: { same: true },
    tools: 67,
    reads: [{ tool: "section_children", input: { section: "4-A" }, same: true, answered: true }],
    drafts: [{ tool: "add_to_diary", input: {}, same: true, answered: true }],
  };
  const run = { ok: true, note: "recorded as prepared while away" };

  it("passes only when every answer was the same, nothing was written, the clock's run held and the control differed", () => {
    expect(awayPassed(same)).toBe(true);
    const base = { ranAt: "2026-11-07 12:00 UTC", commit: "abc1234", seconds: 6, recordsChanged: "nothing", run, control: true };
    expect(awayReport([same], base)).toContain("**Passed.** 1 of 1 reads and 1 of 1 cards");
    expect(awayReport([same], { ...base, recordsChanged: "attendance: 1 changed (status)" })).toContain("**Not passed.**");
    expect(awayReport([same], { ...base, control: false })).toContain("**answered the same**, so the comparison proves nothing");
    expect(awayReport([same], { ...base, run: { ok: false, why: "held" } })).toContain("**no**: held");
  });

  it("lists each answer that differed", () => {
    const differs: AwayResult = { ...same, reads: [{ tool: "find_child", input: { name: "Meera" }, same: false, why: "under the pass none" }] };
    expect(awayPassed(differs)).toBe(false);
    const md = awayReport([differs], { ranAt: "now", commit: "abc1234", seconds: 6, recordsChanged: "nothing", run, control: true });
    expect(md).toContain("## What differed");
    expect(md).toContain('- teacher: find_child {"name":"Meera"}: under the pass none');
  });
});
