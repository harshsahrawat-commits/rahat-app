import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Homework's actions, with Supabase and "who is asking" mocked. The
 * database's own rules (whose class it is, the due day, who reads it) are
 * proven in supabase/rls.integration.test.ts; here: the checks that come
 * first, which function is called with what, and the refusals in words.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { changeHomework, deleteHomework, setHomework } from "./homework";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const KEY = id(1);
const HINDI_4A = id(2);
const HINDI_4B = id(3);
const PIECE = id(4);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: id(9), slug: "sunrise", staffId: id(8), role: "teacher", fullName: "Mrs Rao", codes: [] },
  });
  return supabase;
}

const fresh = { key: KEY, classIds: [HINDI_4A, HINDI_4B], body: "  Write page 12 again ", dueOn: "2027-01-07" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Setting homework", () => {
  it("Mrs Rao sets \"Write page 12 again\" for 4-A and 4-B due on Thursday, with the form's own key and the words trimmed", async () => {
    const supabase = setup({ "rpc.set_homework": { data: [PIECE, id(5)] } });
    expect(await setHomework("sunrise", fresh)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.set_homework")[0]!.args[0]).toEqual({
      p_key: KEY,
      p_groups: [HINDI_4A, HINDI_4B],
      p_body: "Write page 12 again",
      p_due_on: "2027-01-07",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("a class ticked twice is sent once", async () => {
    const supabase = setup({ "rpc.set_homework": { data: [PIECE] } });
    await setHomework("sunrise", { ...fresh, classIds: [HINDI_4A, HINDI_4A] });
    expect((supabase.callsFor("rpc.set_homework")[0]!.args[0] as { p_groups: string[] }).p_groups).toEqual([HINDI_4A]);
  });

  it("no class, no words, too many words, or no due day is refused in plain words before the database is asked", async () => {
    const supabase = setup();
    const refused: [Partial<typeof fresh>, string][] = [
      [{ classIds: [] }, "Pick at least one class."],
      [{ body: "   " }, "Write what the homework is."],
      [{ body: "a".repeat(2001) }, "Homework is up to 2,000 characters. Shorten it a little."],
      [{ dueOn: "" }, "Pick the day it is due."],
      [{ dueOn: "2027-02-30" }, "Pick a school day after today, in this school year."],
    ];
    for (const [change, error] of refused) expect(await setHomework("sunrise", { ...fresh, ...change }), error).toEqual({ ok: false, error });
    expect(supabase.callsFor("rpc.set_homework")).toHaveLength(0);
    // 2,000 characters is the most, and allowed.
    expect(await setHomework("sunrise", { ...fresh, body: "a".repeat(2000) })).toEqual({ ok: true });
  });

  it("a PE teacher who ticks 24 classes is told how many go at a time, and 20 are allowed", async () => {
    const supabase = setup({ "rpc.set_homework": { data: [] } });
    const classes = (n: number) => Array.from({ length: n }, (_, i) => id(100 + i));
    expect(await setHomework("sunrise", { ...fresh, classIds: classes(24) })).toEqual({ ok: false, error: "Pick up to 20 classes at a time." });
    expect(await setHomework("sunrise", { ...fresh, classIds: classes(21) })).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.set_homework")).toHaveLength(0);
    expect(await setHomework("sunrise", { ...fresh, classIds: classes(20) })).toEqual({ ok: true });
  });

  it("each refusal of the database is said in plain words", async () => {
    const hints: [string, string][] = [
      ["homework_not_yours", "Only a teacher of that class sets or changes its homework."],
      ["homework_due_day", "Pick a school day after today, in this school year."],
      ["homework_no_children", "One class has no children on that day, so no family would read it."],
      ["homework_classes", "Pick at least one class."],
    ];
    for (const [hint, error] of hints) {
      setup({ "rpc.set_homework": { error: { message: "refused", hint } } });
      expect(await setHomework("sunrise", fresh), hint).toEqual({ ok: false, error });
    }
    setup({ "rpc.set_homework": { error: { message: "timeout" } } });
    expect(await setHomework("sunrise", fresh)).toEqual({ ok: false, error: "Couldn't save that. Try again." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("a person who can't be read hears \"Couldn't reach Rahat\", never a wrong refusal", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await setHomework("sunrise", fresh)).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await setHomework("sunrise", fresh)).toEqual({ ok: false, error: "Please sign in again." });
  });
});

describe("Changing and deleting homework", () => {
  it("Mrs Rao corrects \"page 12\" to \"page 21\" for one class", async () => {
    const supabase = setup({ "homework.select": { data: { changed_at: null } }, "rpc.change_homework": { data: true } });
    expect(await changeHomework("sunrise", { homeworkId: PIECE, changedAt: null, body: "Write page 21 again", dueOn: "2027-01-07" })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.change_homework")[0]!.args[0]).toEqual({ p_homework: PIECE, p_body: "Write page 21 again", p_due_on: "2027-01-07" });
  });

  it("Mrs Rao's page number does not undo the substitute's move to Monday: a piece changed since her page opened is refused, and nothing is written", async () => {
    const supabase = setup({ "homework.select": { data: { changed_at: "2027-01-05T09:10:00.123456+00:00" } }, "rpc.change_homework": { data: true } });
    const hers = { homeworkId: PIECE, body: "Write page 21 again", dueOn: "2027-01-07" };
    const refused = { ok: false, error: "This homework has changed since you opened it. Reload the page." };
    expect(await changeHomework("sunrise", { ...hers, changedAt: null })).toEqual(refused);
    expect(await changeHomework("sunrise", { ...hers, changedAt: "2027-01-04T08:00:00+00:00" })).toEqual(refused);
    expect(supabase.callsFor("rpc.change_homework")).toHaveLength(0);
    // Opened after that change, it saves.
    expect(await changeHomework("sunrise", { ...hers, changedAt: "2027-01-05T09:10:00.123456+00:00" })).toEqual({ ok: true });
  });

  it("Mrs Rao's own Save went through but its answer was lost: pressing Save again is done, not refused as somebody else's change", async () => {
    // Her first Save moved the time on; the piece already says her words, for her day.
    const saved = { changed_at: "2027-01-05T09:10:00.123456+00:00", body: "Write page 21 again", due_on: "2027-01-07" };
    const hers = { homeworkId: PIECE, changedAt: null, body: "  Write page 21 again\n", dueOn: "2027-01-07" };
    const supabase = setup({ "homework.select": { data: saved }, "rpc.change_homework": { data: false } });
    expect(await changeHomework("sunrise", hers)).toEqual({ ok: true });
    // The page she goes back to is read afresh, as after any save.
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
    // The same words for another day, or other words for the same day, are a colleague's change, and stay.
    const refused = { ok: false, error: "This homework has changed since you opened it. Reload the page." };
    expect(await changeHomework("sunrise", { ...hers, dueOn: "2027-01-08" })).toEqual(refused);
    expect(await changeHomework("sunrise", { ...hers, body: "Write page 12 again" })).toEqual(refused);
    expect(supabase.callsFor("rpc.change_homework")).toHaveLength(0);
  });

  it("when what it says now can't be read, nothing is written and she hears \"Couldn't reach Rahat\"", async () => {
    const supabase = setup({ "homework.select": { error: { message: "timeout" } }, "rpc.change_homework": { data: true } });
    expect(await changeHomework("sunrise", { homeworkId: PIECE, changedAt: null, body: "x", dueOn: "2027-01-07" })).toEqual({
      ok: false,
      error: "Couldn't reach Rahat just now. Try again.",
    });
    expect(supabase.callsFor("rpc.change_homework")).toHaveLength(0);
  });

  it("Mr Khan, who does not teach that class, is told so, and a piece deleted meanwhile says it is gone", async () => {
    setup({ "homework.select": { data: null }, "rpc.change_homework": { error: { message: "refused", hint: "homework_not_yours" } }, "rpc.delete_homework": { error: { message: "gone", hint: "homework_gone" } } });
    expect(await changeHomework("sunrise", { homeworkId: PIECE, changedAt: null, body: "x", dueOn: "2027-01-07" })).toEqual({
      ok: false,
      error: "Only a teacher of that class sets or changes its homework.",
    });
    expect(await deleteHomework("sunrise", PIECE)).toEqual({ ok: false, error: "That homework was already deleted." });
  });

  it("deletes the piece asked about, and nothing for an address that names none", async () => {
    const supabase = setup({ "rpc.delete_homework": { data: null } });
    expect(await deleteHomework("sunrise", "not-an-id")).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.delete_homework")).toHaveLength(0);
    expect(await deleteHomework("sunrise", PIECE)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.delete_homework")[0]!.args[0]).toEqual({ p_homework: PIECE });
  });
});
