import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Memory on the staff side, with Supabase, "who is asking" and next/server's
 * after() mocked (after runs its work at once here). The database's own rules
 * are proven in the tenant-isolation suite; here: the checks that come first,
 * which function is called with what, the refusals in words, the copy
 * scheduled after the save, and "couldn't reach" when the person can't be
 * read (#142).
 */

const { mockStaffForAction, mockRevalidatePath, afterWork } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  afterWork: [] as Array<() => unknown>,
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("next/server", () => ({ after: (work: () => unknown) => afterWork.push(work) }));

import {
  closeMemoryEntry,
  forgetMemoryEntry,
  markCommitmentDone,
  markToldShouldNotHaveGone,
  removeNoteOnRecord,
  saveMemoryEntry,
  saveNoteOnRecord,
} from "./memory";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const KEY = id(5);
const ENTRY = id(6);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "teacher", fullName: "Ritu Verma", codes: [] },
  });
  return supabase;
}

const fresh = {
  key: KEY,
  entryId: null,
  kind: "note" as const,
  body: "  Aarav was quiet today; ask about home.  ",
  aboutOn: null,
  dueOn: null,
  studentId: CHILD,
  sectionId: null,
  applicationId: null,
  staffId: null,
  sourcePlace: "/sunrise/students/x",
};

beforeEach(() => {
  vi.clearAllMocks();
  afterWork.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("saveMemoryEntry", () => {
  it("writes a new staff-side entry with the words trimmed, then schedules its copy", async () => {
    const supabase = setup({ "rpc.remember": { data: ENTRY } });
    expect(await saveMemoryEntry("sunrise", fresh)).toEqual({ ok: true, id: ENTRY });
    expect(supabase.callsFor("rpc.remember")[0]!.args[0]).toMatchObject({
      s: SCHOOL,
      p_key: KEY,
      p_side: "staff",
      p_kind: "note",
      p_body: "Aarav was quiet today; ask about home.",
      p_student: CHILD,
      p_source_place: "/sunrise/students/x",
    });
    expect(afterWork).toHaveLength(1);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("corrects the person's own entry rather than writing a second", async () => {
    const supabase = setup({ "rpc.correct_memory": { data: id(8) } });
    expect(await saveMemoryEntry("sunrise", { ...fresh, entryId: ENTRY, body: "Spoke to his mother." })).toEqual({ ok: true, id: id(8) });
    expect(supabase.callsFor("rpc.correct_memory")[0]!.args[0]).toEqual({
      p_entry: ENTRY,
      p_key: KEY,
      p_body: "Spoke to his mother.",
      p_about_on: null,
      p_due_on: null,
    });
    expect(supabase.callsFor("rpc.remember")).toHaveLength(0);
  });

  it("refuses empty or too many words, a bad date and an unknown kind before asking the database", async () => {
    const supabase = setup();
    expect(await saveMemoryEntry("sunrise", { ...fresh, body: "  " })).toEqual({ ok: false, error: "Write something first." });
    expect((await saveMemoryEntry("sunrise", { ...fresh, body: "a".repeat(2001) })).ok).toBe(false);
    expect(await saveMemoryEntry("sunrise", { ...fresh, aboutOn: "2026-02-30" })).toEqual({
      ok: false,
      error: "That date doesn't look right. Pick it again.",
    });
    expect((await saveMemoryEntry("sunrise", { ...fresh, kind: "secret" as never })).ok).toBe(false);
    expect(supabase.calls).toHaveLength(0);
    expect(afterWork).toHaveLength(0);
  });

  it("puts the database's refusal into words and copies nothing", async () => {
    setup({ "rpc.remember": { error: { code: "42501", hint: "memory_out_of_reach" } } });
    expect(await saveMemoryEntry("sunrise", fresh)).toEqual({ ok: false, error: "You can't write about this child or application." });
    expect(afterWork).toHaveLength(0);
  });

  it("says sign in again, not a member, or couldn't reach, as staffForAction answers", async () => {
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect(await saveMemoryEntry("sunrise", fresh)).toEqual({ ok: false, error: "Your sign-in has ended. Sign in again, then save it." });
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "try_again" });
    expect(await saveMemoryEntry("sunrise", fresh)).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
  });
});

describe("closing, done and deleting", () => {
  it("closes an entry from a day and copies it again", async () => {
    const supabase = setup();
    expect(await closeMemoryEntry("sunrise", ENTRY, "2026-10-31")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.close_memory")[0]!.args[0]).toEqual({ p_entry: ENTRY, p_until: "2026-10-31" });
    expect(afterWork).toHaveLength(1);
  });

  it("marks a promise done", async () => {
    const supabase = setup();
    expect(await markCommitmentDone("sunrise", ENTRY, true)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.memory_done")[0]!.args[0]).toEqual({ p_entry: ENTRY, p_done: true });
  });

  it("forgets an entry and removes its copies after the answer", async () => {
    const supabase = setup({
      "personal_memory.select": { data: { school_id: SCHOOL, side: "staff", owner_user_id: "user-1" } },
      "rpc.forget_memory": { data: [ENTRY] },
    });
    expect(await forgetMemoryEntry("sunrise", ENTRY)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.forget_memory")).toHaveLength(1);
    expect(afterWork).toHaveLength(1);
  });

  it("refuses an id that is not one", async () => {
    const supabase = setup();
    expect(await forgetMemoryEntry("sunrise", "nope")).toEqual({ ok: false, error: "This isn't a note you wrote." });
    expect(supabase.calls).toHaveLength(0);
  });
});

describe("notes on record", () => {
  const note = { key: KEY, noteId: null, body: "Allergic to peanuts (mother, 30 Oct).", aboutOn: null, studentId: CHILD, applicationId: null, sourcePlace: null };

  it("writes a note on record about a child and schedules its copy", async () => {
    const supabase = setup({ "rpc.note_for_record": { data: id(9) } });
    expect(await saveNoteOnRecord("sunrise", note)).toEqual({ ok: true, id: id(9) });
    expect(supabase.callsFor("rpc.note_for_record")[0]!.args[0]).toEqual({
      s: SCHOOL,
      p_key: KEY,
      p_body: "Allergic to peanuts (mother, 30 Oct).",
      p_about_on: null,
      p_student: CHILD,
      p_application: null,
      p_source_place: null,
    });
    expect(afterWork).toHaveLength(1);
  });

  it("asks for exactly one of a child or an application on a new note", async () => {
    const supabase = setup();
    const error = "A note can be about one thing at a time: a child, a Section, an application or a colleague.";
    expect(await saveNoteOnRecord("sunrise", { ...note, studentId: null })).toEqual({ ok: false, error });
    expect(await saveNoteOnRecord("sunrise", { ...note, applicationId: id(3) })).toEqual({ ok: false, error });
    expect(supabase.calls).toHaveLength(0);
  });

  it("lets only the admin remove one, in the database's words", async () => {
    setup({
      "record_notes.select": { data: { school_id: SCHOOL } },
      "rpc.remove_record_note": { error: { code: "42501", hint: "memory_not_admin" } },
    });
    expect(await removeNoteOnRecord("sunrise", id(9))).toEqual({ ok: false, error: "Only the school's admin can remove a note on record." });
    expect(afterWork).toHaveLength(0);
  });
});

describe("what Rahat told a family", () => {
  it("judges nothing after a save until TELL_PARENT_CHECKER names who judges", async () => {
    setup({ "rpc.note_for_record": { data: id(9) } });
    await saveNoteOnRecord("sunrise", { key: KEY, noteId: null, body: "Aarav will sit in the front row.", aboutOn: null, studentId: CHILD, applicationId: null, sourcePlace: null });
    // Only the copy is scheduled: no JEV key for promises, and nobody to judge for the parents.
    expect(afterWork).toHaveLength(1);
  });

  it("marks Rahat's send shouldn't have gone through the database, as the signed-in person", async () => {
    const supabase = setup();
    expect(await markToldShouldNotHaveGone("sunrise", id(20))).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.telling_should_not_have_gone")[0]!.args[0]).toEqual({ p_telling: id(20) });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says the database's refusal in words, and asks nothing of it for a malformed id", async () => {
    setup({ "rpc.telling_should_not_have_gone": { error: { hint: "telling_not_direct" } } });
    expect(await markToldShouldNotHaveGone("sunrise", id(20))).toEqual({ ok: false, error: "Only what Rahat told a family on its own can be marked here." });
    setup({ "rpc.telling_should_not_have_gone": { error: { hint: "telling_out_of_reach" } } });
    expect(await markToldShouldNotHaveGone("sunrise", id(20))).toEqual({ ok: false, error: "You can't read this child's notes any more." });
    // The counsellor reads the note but is not the child's Class teacher or the admin (Harsh, 16 December 2026).
    setup({ "rpc.telling_should_not_have_gone": { error: { hint: "telling_not_marker" } } });
    expect(await markToldShouldNotHaveGone("sunrise", id(20))).toEqual({ ok: false, error: "Only the child's Class teacher or the admin can mark this." });
    const supabase = setup();
    expect((await markToldShouldNotHaveGone("sunrise", "not-an-id")).ok).toBe(false);
    expect(supabase.calls).toHaveLength(0);
  });
});
