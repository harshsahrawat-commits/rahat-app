import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Wrong and Not useful on a child's memory page, with Supabase and "who is
 * asking" mocked. Who may press them is the database's rule, proven in the
 * tenant-isolation suite; here: what is written, as whom, and the refusals in
 * words.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { hidePatternForMe, markPatternToldShouldNotHaveGone, markRahatLineWrong } from "./memory-page";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), role: "teacher", fullName: "Mrs Sharma", codes: [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Wrong and Not useful on a child's memory page", () => {
  it("Mrs Sharma's Wrong records the line at her school; the database fills in who and when", async () => {
    const supabase = setup();
    expect(await markRahatLineWrong("sunrise", id(20))).toEqual({ ok: true });
    expect(supabase.callsFor("child_note_line_wrongs")).toContainEqual(
      expect.objectContaining({ method: "insert", args: [{ line_id: id(20), school_id: SCHOOL }] }),
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("a second Wrong, refused by the database because the line is already hidden, is a success once the first can be read", async () => {
    // The database's answer to a second press (42501, the first still readable)
    // is proven in supabase/rls.integration.test.ts, "A second Wrong...".
    const lines = setup({
      "child_note_line_wrongs.insert": { error: { code: "42501", message: "denied" } },
      "child_note_line_wrongs.select": { data: [{ line_id: id(20) }] },
    });
    expect(await markRahatLineWrong("sunrise", id(20))).toEqual({ ok: true });
    // The read-back asks about this line alone, not any line pressed before.
    expect(lines.callsFor("child_note_line_wrongs")).toContainEqual(expect.objectContaining({ method: "eq", args: ["line_id", id(20)] }));
    const hides = setup({
      "child_pattern_hides.insert": { error: { code: "42501", message: "denied" } },
      "child_pattern_hides.select": { data: [{ pattern_id: id(30) }] },
    });
    expect(await hidePatternForMe("sunrise", id(30))).toEqual({ ok: true });
    expect(hides.callsFor("child_pattern_hides")).toContainEqual(expect.objectContaining({ method: "eq", args: ["pattern_id", id(30)] }));
  });

  it("a refusal with no earlier press is said in words: the line is out of reach", async () => {
    setup({
      "child_note_line_wrongs.insert": { error: { code: "42501", message: "denied" } },
      "child_note_line_wrongs.select": { data: [] },
    });
    expect(await markRahatLineWrong("sunrise", id(20))).toEqual({ ok: false, error: "You can't read this line any more." });
  });

  it("Not useful hides a pattern for Mrs Sharma alone, and asks nothing for a malformed id", async () => {
    const supabase = setup();
    expect(await hidePatternForMe("sunrise", id(30))).toEqual({ ok: true });
    expect(supabase.callsFor("child_pattern_hides")).toContainEqual(expect.objectContaining({ method: "insert", args: [{ pattern_id: id(30) }] }));
    const again = setup();
    expect((await hidePatternForMe("sunrise", "not-an-id")).ok).toBe(false);
    expect(again.calls).toHaveLength(0);
  });

  it("someone not signed in is asked to sign in", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await markRahatLineWrong("sunrise", id(20))).toEqual({ ok: false, error: "Your sign-in has ended. Sign in again." });
  });
});

describe("Shouldn't have gone on a pattern line Rahat told the family", () => {
  it("Mrs Sharma marks what Rahat told Aarav's family through the database's own function, as herself", async () => {
    const supabase = setup();
    expect(await markPatternToldShouldNotHaveGone("sunrise", id(30))).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.pattern_telling_should_not_have_gone")[0]!.args[0]).toEqual({ p_telling: id(30) });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("says the database's refusals in words, and refuses an id that is not one", async () => {
    setup({ "rpc.pattern_telling_should_not_have_gone": { error: { code: "42501", message: "x", hint: "pattern_telling_out_of_reach" } } });
    expect(await markPatternToldShouldNotHaveGone("sunrise", id(30))).toEqual({ ok: false, error: "You can't read this line any more." });
    setup({ "rpc.pattern_telling_should_not_have_gone": { error: { code: "23514", message: "x", hint: "pattern_telling_not_direct" } } });
    expect(await markPatternToldShouldNotHaveGone("sunrise", id(30))).toEqual({ ok: false, error: "Only what Rahat told a family on its own can be marked here." });
    // Sunita, who teaches Hindi to 4-A and reads the line, is not Aarav's Class teacher (Harsh, 16 December 2026).
    setup({ "rpc.pattern_telling_should_not_have_gone": { error: { code: "42501", message: "x", hint: "pattern_telling_not_marker" } } });
    expect(await markPatternToldShouldNotHaveGone("sunrise", id(30))).toEqual({ ok: false, error: "Only the child's Class teacher or the admin can mark this." });
    // Like Wrong and Not useful beside it, an id that is not one is a line out of reach.
    expect(await markPatternToldShouldNotHaveGone("sunrise", "not-an-id")).toEqual({ ok: false, error: "You can't read this line any more." });
  });
});
