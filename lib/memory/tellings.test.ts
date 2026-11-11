import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { judgementFrom, markTellingWrong, readToldToFamily, recordTelling, sendTelling, tellingRefusalFor } from "./tellings";
import type { NoteAnswers } from "./tell-parent";

const ANSWERS: NoteAnswers = { counselling: false, home: false, underReview: false, health: false, otherChild: false, schoolAction: true, judgesChild: false };
const WORDS = "Aarav will sit in the front row from Monday, as he finds the board hard to read.";
const db = (responses: MockResponses) => createMockSupabase({ user: { id: "t-1" }, responses });

describe("a judgement for the record", () => {
  it("keeps the outcome, who answered and the seven answers, and words only for a note that may reach the family", () => {
    expect(judgementFrom({ outcome: "direct", verdict: { outcome: "direct", answers: ANSWERS, model: "jev-1.14.0" } }, "jev", WORDS)).toEqual({
      verdict: "direct",
      checkedBy: "jev-1.14.0",
      answers: ANSWERS,
      words: WORDS,
    });
    expect(judgementFrom({ outcome: "never", verdict: { outcome: "never", answers: { ...ANSWERS, home: true }, model: "claude-sonnet-5-5" } }, "sonnet-low", WORDS)).toMatchObject({
      verdict: "never",
      words: null,
    });
  });

  it("holds a counsellor's note as decided in code, and a check that failed under the name of who was asked", () => {
    expect(judgementFrom({ outcome: "never", verdict: { outcome: "never", answers: null, model: "code", usd: 0 } }, "jev", null)).toEqual({
      verdict: "never",
      checkedBy: "code",
      answers: null,
      words: null,
    });
    expect(judgementFrom({ outcome: "never", failed: "JEV answered 503" }, "jev", WORDS)).toEqual({ verdict: "failed", checkedBy: "jev", answers: null, words: null });
  });
});

describe("the record of who was told", () => {
  it("records a judgement through Rahat's server and answers what became of it", async () => {
    const service = db({ "rpc.tell_parent_record": { data: [{ telling_id: "tl-1", telling_state: "offered" }] } });
    const result = await recordTelling(service as never, "note-1", { verdict: "direct", checkedBy: "jev-1.14.0", answers: ANSWERS, words: WORDS }, true);
    expect(result).toEqual({ ok: true, value: { id: "tl-1", state: "offered" } });
    expect(service.callsFor("rpc.tell_parent_record")[0]!.args[0]).toEqual({
      p_note: "note-1",
      p_verdict: "direct",
      p_checked_by: "jev-1.14.0",
      p_answers: ANSWERS,
      p_words: WORDS,
      p_send: true,
    });
  });

  it("puts the database's refusals into reasons, and anything unknown into try again", async () => {
    const counsellor = db({ "rpc.tell_parent_record": { error: { hint: "telling_counsellor", message: "x" } } });
    expect(await recordTelling(counsellor as never, "n", { verdict: "writer", checkedBy: "jev", answers: ANSWERS, words: WORDS }, false)).toEqual({
      ok: false,
      refusal: "counsellor",
    });
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await recordTelling(db({ "rpc.tell_parent_record": { data: [] } }) as never, "n", { verdict: "never", checkedBy: "code", answers: null, words: null }, false)).toEqual({
      ok: false,
      refusal: "try_again",
    });
    expect(tellingRefusalFor({ code: "XX000", message: "boom" }, "test")).toBe("try_again");
    errors.mockRestore();
    expect(tellingRefusalFor({ code: "42501", message: "permission denied" }, "test")).toBe("not_yours");
    expect(tellingRefusalFor({ hint: "memory_out_of_reach" }, "test")).toBe("out_of_reach");
  });

  it("sends the writer's words and marks a direct send wrong, as the signed-in person", async () => {
    const signedIn = db({ "rpc.telling_should_not_have_gone": { error: { hint: "telling_not_direct" } } });
    expect(await sendTelling(signedIn as never, "tl-1", WORDS)).toEqual({ ok: true, value: null });
    expect(signedIn.callsFor("rpc.send_note_telling")[0]!.args[0]).toEqual({ p_telling: "tl-1", p_words: WORDS });
    expect(await markTellingWrong(signedIn as never, "tl-1")).toEqual({ ok: false, refusal: "not_direct" });
  });

  it("reads what a family was told, and a failed read throws rather than answering nothing", async () => {
    const parent = db({
      "rpc.notes_told_to_my_family": {
        data: [{ telling_id: "tl-1", student_id: "stu-1", words: WORDS, from_rahat: true, sent_by_name: null, section_label: "4-A", sent_at: "2026-11-11T05:00:00Z" }],
      },
    });
    expect(await readToldToFamily(parent as never, "school-1")).toEqual([
      { id: "tl-1", studentId: "stu-1", words: WORDS, fromRahat: true, sentByName: null, sectionLabel: "4-A", sentAt: "2026-11-11T05:00:00Z" },
    ]);
    await expect(readToldToFamily(db({ "rpc.notes_told_to_my_family": { error: { message: "down" } } }) as never, "school-1")).rejects.toThrow();
  });
});
