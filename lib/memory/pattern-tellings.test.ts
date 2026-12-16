import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  markPatternTellingWrong,
  patternTellingRefusalFor,
  readPatternsDue,
  readPatternsToldToFamily,
  recordPatternTelling,
  sendPatternTelling,
  tidyPatternTellings,
} from "./pattern-tellings";

// The calls to the record of pattern lines put to families (migration
// 20261214070000). The rules are the database's, tested in
// supabase/rls.integration.test.ts; here, that each call names the right
// function and arguments and puts the refusals into reasons.

type Answer = { data: unknown; error: { code?: string; message: string; hint?: string } | null };
const dbAnswering = (answer: Answer) => {
  const rpc = vi.fn(async () => answer);
  return { db: { rpc } as never, rpc };
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("the record of pattern lines put to families", () => {
  it("puts every refusal the database names into a reason, a permission error into not_yours, and anything else into try again", () => {
    for (const [hint, reason] of [
      ["pattern_telling_ended", "ended"],
      ["pattern_telling_recent", "recent"],
      ["pattern_telling_words", "words"],
      ["pattern_telling_title", "title"],
      ["pattern_telling_not_shared", "not_shared"],
      ["pattern_telling_no_family", "no_family"],
      ["pattern_telling_no_class_teacher", "no_class_teacher"],
      ["pattern_telling_not_offered", "not_offered"],
      ["pattern_telling_not_yours", "not_yours"],
      ["pattern_telling_decided", "decided"],
      ["pattern_telling_out_of_reach", "out_of_reach"],
      ["pattern_telling_not_marker", "not_marker"],
      ["pattern_telling_not_direct", "not_direct"],
      ["pattern_telling_fixed", "fixed"],
    ] as const) {
      expect(patternTellingRefusalFor({ hint, message: "x" }, "t"), hint).toBe(reason);
    }
    expect(patternTellingRefusalFor({ code: "42501", message: "denied" }, "t")).toBe("not_yours");
    expect(patternTellingRefusalFor({ code: "XX000", message: "boom" }, "t")).toBe("try_again");
  });

  it("records a line with its words, the send flag and the card's title, and answers its id and state", async () => {
    const { db, rpc } = dbAnswering({ data: [{ telling_id: "t1", telling_state: "offered" }], error: null });
    expect(await recordPatternTelling(db, "p1", "English fell", true, "Tell Aarav Mehta's parents what the numbers show")).toEqual({ ok: true, value: { id: "t1", state: "offered" } });
    expect(rpc).toHaveBeenCalledWith("pattern_telling_record", { p_pattern: "p1", p_words: "English fell", p_send: true, p_title: "Tell Aarav Mehta's parents what the numbers show" });
    expect(await recordPatternTelling(dbAnswering({ data: [], error: null }).db, "p1", "w", true, "t")).toEqual({ ok: false, refusal: "try_again" });
  });

  it("lists the lines due with their facts as an object, and tidies first", async () => {
    const { db, rpc } = dbAnswering({
      data: [{ pattern_id: "p1", school_id: "s1", student_id: "c1", kind: "weekday_absence", facts: null, first_name: "Aarav", full_name: "Aarav Mehta" }],
      error: null,
    });
    expect(await readPatternsDue(db, 50, true)).toEqual({
      ok: true,
      value: [{ patternId: "p1", schoolId: "s1", studentId: "c1", kind: "weekday_absence", facts: {}, firstName: "Aarav", fullName: "Aarav Mehta" }],
    });
    expect(rpc).toHaveBeenCalledWith("pattern_tellings_due", { p_limit: 50, p_send: true });
    expect(await tidyPatternTellings(dbAnswering({ data: 3, error: null }).db)).toEqual({ ok: true, value: 3 });
  });

  it("sends the Class teacher's words and marks a direct send wrong through the database's own functions", async () => {
    const a = dbAnswering({ data: null, error: null });
    expect(await sendPatternTelling(a.db, "t1", "Her words")).toEqual({ ok: true, value: null });
    expect(a.rpc).toHaveBeenCalledWith("send_pattern_telling", { p_telling: "t1", p_words: "Her words" });
    const b = dbAnswering({ data: null, error: { code: "42501", message: "x", hint: "pattern_telling_out_of_reach" } });
    expect(await markPatternTellingWrong(b.db, "t1")).toEqual({ ok: false, refusal: "out_of_reach" });
    expect(b.rpc).toHaveBeenCalledWith("pattern_telling_should_not_have_gone", { p_telling: "t1" });
  });

  it("reads what a parent was told, newest first, and throws on a failed read rather than show nothing", async () => {
    const row = (id: string, at: string) => ({ telling_id: id, student_id: "c1", words: "w", from_rahat: true, sent_by_name: null, section_label: "3-A", sent_at: at });
    const { db } = dbAnswering({ data: [row("old", "2026-12-01T05:00:00Z"), row("new", "2026-12-10T05:00:00Z")], error: null });
    expect((await readPatternsToldToFamily(db, "s1")).map((t) => t.id)).toEqual(["new", "old"]);
    await expect(readPatternsToldToFamily(dbAnswering({ data: null, error: { message: "down" } }).db, "s1")).rejects.toThrow();
  });
});
