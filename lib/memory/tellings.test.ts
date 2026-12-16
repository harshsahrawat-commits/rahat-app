import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { judgementFrom, markTellingWrong, readRahatToldMine, readToldAboutChild, readToldToFamily, recordTelling, sendTelling, tellingRefusalFor } from "./tellings";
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
    expect(tellingRefusalFor({ hint: "telling_not_marker" }, "test")).toBe("not_marker");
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
      { id: "tl-1", studentId: "stu-1", about: "note", words: WORDS, fromRahat: true, sentByName: null, sectionLabel: "4-A", sentAt: "2026-11-11T05:00:00Z" },
    ]);
    await expect(readToldToFamily(db({ "rpc.notes_told_to_my_family": { error: { message: "down" } } }) as never, "school-1")).rejects.toThrow();
  });

  it("reads the pattern lines a family was told with its notes, newest first, and a failed read of either throws", async () => {
    const both = {
      "rpc.notes_told_to_my_family": {
        data: [{ telling_id: "tl-1", student_id: "stu-1", words: WORDS, from_rahat: true, sent_by_name: null, section_label: "4-A", sent_at: "2026-11-11T05:00:00Z" }],
      },
      "rpc.patterns_told_to_my_family": {
        data: [
          { telling_id: "pt-1", student_id: "stu-1", words: "Absent on 4 of the last 6 Mondays", from_rahat: true, sent_by_name: null, section_label: "4-A", sent_at: "2026-11-12T05:00:00Z" },
          { telling_id: "pt-2", student_id: "stu-1", words: "English fell", from_rahat: false, sent_by_name: "Ritu Sharma", section_label: "4-A", sent_at: "2026-11-10T05:00:00Z" },
        ],
      },
    };
    const told = await readToldToFamily(db(both) as never, "school-1");
    expect(told.map((t) => [t.id, t.about])).toEqual([
      ["pt-1", "pattern"],
      ["tl-1", "note"],
      ["pt-2", "pattern"],
    ]);
    expect(told[0]).toEqual({ id: "pt-1", studentId: "stu-1", about: "pattern", words: "Absent on 4 of the last 6 Mondays", fromRahat: true, sentByName: null, sectionLabel: "4-A", sentAt: "2026-11-12T05:00:00Z" });
    await expect(readToldToFamily(db({ ...both, "rpc.patterns_told_to_my_family": { error: { message: "down" } } }) as never, "school-1")).rejects.toThrow();
  });
});

describe("what the staff see of a telling", () => {
  it("puts each telling against the note as it reads now, whichever version the family was told about", async () => {
    const page = db({
      "note_tellings.select": {
        data: [
          { id: "tl-1", chain_id: "ch-1", sent_as: "rahat", sent_by_name: null, section_label: "4-A", sent_at: "2026-11-11T05:00:00Z", wrong_at: null },
          { id: "tl-2", chain_id: "ch-2", sent_as: "writer", sent_by_name: "Ritu Sharma", section_label: "4-A", sent_at: "2026-11-10T05:00:00Z", wrong_at: null },
          // A note removed since: nothing on the page to put it against.
          { id: "tl-3", chain_id: "ch-gone", sent_as: "writer", sent_by_name: "Ritu Sharma", section_label: null, sent_at: "2026-11-09T05:00:00Z", wrong_at: null },
        ],
      },
      "record_notes.select": { data: [{ id: "note-1b", chain_id: "ch-1" }, { id: "note-2", chain_id: "ch-2" }] },
    });
    const told = await readToldAboutChild(page as never, "school-1", "stu-1");
    expect([...told.entries()]).toEqual([
      ["note-1b", { tellingId: "tl-1", byRahat: true, sentByName: null, sectionLabel: "4-A", sentAt: "2026-11-11T05:00:00Z", wrongAt: null }],
      ["note-2", { tellingId: "tl-2", byRahat: false, sentByName: "Ritu Sharma", sectionLabel: "4-A", sentAt: "2026-11-10T05:00:00Z", wrongAt: null }],
    ]);
    expect(page.callsFor("note_tellings")).toContainEqual(expect.objectContaining({ method: "eq", args: ["state", "sent"] }));
    expect(page.callsFor("record_notes")).toContainEqual(expect.objectContaining({ method: "is", args: ["replaced_at", null] }));
  });

  it("reads no notes when nothing was told, and a failed read throws", async () => {
    const none = db({ "note_tellings.select": { data: [] } });
    expect((await readToldAboutChild(none as never, "school-1", "stu-1")).size).toBe(0);
    expect(none.callsFor("record_notes")).toEqual([]);
    await expect(readToldAboutChild(db({ "note_tellings.select": { error: { message: "down" } } }) as never, "school-1", "stu-1")).rejects.toThrow();
  });

  it("reads the writer's notes Rahat told a family about on its own, with each child's name", async () => {
    const writer = db({
      "staff.select": { data: { user_id: "u-ritu" } },
      "note_tellings.select": { data: [{ id: "tl-1", student_id: "stu-1", words: WORDS, sent_at: "2026-11-11T05:00:00Z", wrong_at: null }] },
      "students.select": { data: [{ id: "stu-1", full_name: "Aarav Mehta" }] },
    });
    expect(await readRahatToldMine(writer as never, "school-1", "staff-ritu", "2026-10-13T00:00:00+05:30")).toEqual([
      { tellingId: "tl-1", studentId: "stu-1", childName: "Aarav Mehta", words: WORDS, sentAt: "2026-11-11T05:00:00Z", wrongAt: null },
    ]);
    const asked = writer.callsFor("note_tellings");
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["writer_user_id", "u-ritu"] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["sent_as", "rahat"] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "gte", args: ["sent_at", "2026-10-13T00:00:00+05:30"] }));
  });
});
