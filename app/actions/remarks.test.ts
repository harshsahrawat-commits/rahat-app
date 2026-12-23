import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Remarks, with Supabase and "who is asking" mocked. The database's own rules
 * (who writes about which child, several remarks in one subject through the
 * term, permanence once shared, only the Class teacher shares) are proven
 * in the tenant-isolation suite; here: the checks that come first, the
 * place-in-class check, which function is called with what, the refusals in
 * words, and "couldn't reach" when the person can't be read (#142).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { deleteRemark, openRemarksAbout, saveRemark, shareWithFamilies } from "./remarks";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const SUBJECT = id(3);
const REMARK = id(4);
const KEY = id(5);
const SECTION = id(6);
const STAFF = id(7);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF, role: "teacher", fullName: "Ritu Verma", codes: ["remarks.write"] },
  });
  return supabase;
}

const fresh = { key: KEY, studentId: CHILD, subjectId: SUBJECT, remarkId: null, body: "  Reads aloud with confidence; practise joined writing at home.  " };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("saveRemark", () => {
  it("writes a new remark with the screen's key, the subject and the words trimmed", async () => {
    const supabase = setup({ "rpc.write_remark": { data: REMARK } });
    expect(await saveRemark("sunrise", fresh)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.write_remark")[0]!.args[0]).toEqual({
      s: SCHOOL,
      p_key: KEY,
      p_student: CHILD,
      p_subject: SUBJECT,
      p_body: "Reads aloud with confidence; practise joined writing at home.",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  // Issue #1638: the box sends again the key of a Save whose answer was lost, and write_remark() answers the remark already written.
  it("a Save sent again with the key of a remark already written, with the same words, saves nothing twice and answers saved", async () => {
    const supabase = setup({ "rpc.write_remark": { data: REMARK }, "remarks.select": { data: { body: "Reads aloud with confidence; practise joined writing at home." } } });
    expect(await saveRemark("sunrise", fresh)).toEqual({ ok: true });
    const filters = supabase.callsFor("remarks").map((c) => [c.method, ...c.args]);
    expect(filters).toContainEqual(["select", "body"]);
    expect(filters).toContainEqual(["eq", "school_id", SCHOOL]);
    expect(filters).toContainEqual(["eq", "id", REMARK]);
  });

  // Part 56's review of #1763: the box no longer carries the words into the saved remark, so the answer tells her to choose;
  // its second reading: the remark may have been shared since, and then has no Change.
  it("a Save sent again with that key but other words says the earlier Save already wrote the remark and these words weren't saved, and names it, so the box keeps them for her to save as a new remark or copy in", async () => {
    setup({ "rpc.write_remark": { data: REMARK }, "remarks.select": { data: { body: "Reads aloud with confidence." } } });
    expect(await saveRemark("sunrise", fresh)).toEqual({
      ok: false,
      error: "Your earlier Save already wrote this remark, so these words weren't saved. Save again to keep them as a new remark or, while that remark isn't shared yet, copy them into it with Change.",
      savedAs: REMARK,
    });
  });

  it("when the saved words can't be read back, asks her to save again rather than say her words were saved", async () => {
    setup({ "rpc.write_remark": { data: REMARK }, "remarks.select": { error: { code: "XX000", message: "down" } } });
    expect(await saveRemark("sunrise", fresh)).toEqual({ ok: false, error: "Couldn't save just now. Try again." });
  });

  it("changing an open remark reads nothing back", async () => {
    const supabase = setup();
    expect(await saveRemark("sunrise", { ...fresh, remarkId: REMARK })).toEqual({ ok: true });
    expect(supabase.callsFor("remarks")).toHaveLength(0);
  });

  it("sends no subject for a remark about the child as a whole", async () => {
    const supabase = setup({ "rpc.write_remark": { data: REMARK } });
    expect(await saveRemark("sunrise", { ...fresh, subjectId: null })).toEqual({ ok: true });
    expect((supabase.callsFor("rpc.write_remark")[0]!.args[0] as Record<string, unknown>).p_subject).toBeNull();
  });

  it("changes the writer's own open remark rather than writing a second", async () => {
    const supabase = setup({ "rpc.change_remark": { data: null } });
    expect(await saveRemark("sunrise", { ...fresh, remarkId: REMARK, body: "Now reads fluently." })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.change_remark")[0]!.args[0]).toEqual({ p_remark: REMARK, p_body: "Now reads fluently." });
    expect(supabase.callsFor("rpc.write_remark")).toHaveLength(0);
  });

  it("refuses empty words, too many words and a place in the class before asking the database", async () => {
    const supabase = setup();
    expect(await saveRemark("sunrise", { ...fresh, body: "   " })).toEqual({ ok: false, error: "Write the remark first." });
    expect(await saveRemark("sunrise", { ...fresh, body: "a".repeat(2001) })).toEqual({
      ok: false,
      error: "A remark is up to 2,000 characters. Shorten it a little.",
    });
    expect(await saveRemark("sunrise", { ...fresh, body: "Aarav came first in the class this term." })).toEqual({
      ok: false,
      error: 'A remark never says where a child stands in the class. Reword "first in the class".',
    });
    expect(supabase.callsFor("rpc.write_remark")).toHaveLength(0);
    // 2,000 characters is the most, and allowed.
    expect(await saveRemark("sunrise", { ...fresh, body: "a".repeat(2000) })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.write_remark")).toHaveLength(1);
  });

  it("refuses an address that names no child, subject or remark", async () => {
    const supabase = setup();
    expect(await saveRemark("sunrise", { ...fresh, studentId: "nope" })).toEqual({ ok: false, error: "You don't write remarks about this child." });
    expect(await saveRemark("sunrise", { ...fresh, subjectId: "nope" })).toEqual({ ok: false, error: "You don't write remarks about this child." });
    expect(await saveRemark("sunrise", { ...fresh, remarkId: "nope" })).toEqual({ ok: false, error: "Couldn't save just now. Try again." });
    expect(supabase.callsFor("rpc.write_remark")).toHaveLength(0);
  });

  it("puts the database's refusals into words", async () => {
    const cases: [string, string][] = [
      ["remark_out_of_reach", "You don't write remarks about this child."],
      ["remark_subject", "You don't teach this child that subject today."],
      // No remark_exists any more: a teacher may write several remarks in one subject (Harsh, 5 December 2026, audit F-267).
      ["remark_shared", "This remark has been shared, so it can't be changed or deleted."],
      ["remark_not_yours", "This isn't a remark you wrote, or it has been deleted. Open the list again."],
    ];
    for (const [hint, words] of cases) {
      setup({ "rpc.write_remark": { error: { code: "P0001", hint, message: hint } } });
      expect(await saveRemark("sunrise", fresh)).toEqual({ ok: false, error: words });
    }
  });

  it("answers couldn't reach when the person can't be read, and sign in when signed out", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await saveRemark("sunrise", fresh)).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await saveRemark("sunrise", fresh)).toEqual({ ok: false, error: "Sign in again." });
  });
});

describe("deleteRemark", () => {
  it("deletes the writer's open remark", async () => {
    const supabase = setup({ "rpc.delete_remark": { data: null } });
    expect(await deleteRemark("sunrise", REMARK)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.delete_remark")[0]!.args[0]).toEqual({ p_remark: REMARK });
  });

  it("says a shared remark is kept", async () => {
    setup({ "rpc.delete_remark": { error: { code: "23514", hint: "remark_shared", message: "x" } } });
    expect(await deleteRemark("sunrise", REMARK)).toEqual({ ok: false, error: "This remark has been shared, so it can't be changed or deleted." });
  });
});

describe("shareWithFamilies", () => {
  const TERM = "11111111-0000-4000-8000-000000000001";

  it("shares the Section's remarks and the term's report cards, and says how many of each", async () => {
    const supabase = setup({ "rpc.share_with_families": { data: [{ shared_remarks: 54, shown_cards: 32 }] } });
    expect(await shareWithFamilies("sunrise", SECTION, TERM)).toEqual({ ok: true, shared: 54, shown: 32 });
    expect(supabase.callsFor("rpc.share_with_families")[0]!.args[0]).toEqual({ p_section: SECTION, p_term: TERM });
  });

  it("shares only the remarks when no term is named", async () => {
    const supabase = setup({ "rpc.share_with_families": { data: [{ shared_remarks: 3, shown_cards: 0 }] } });
    expect(await shareWithFamilies("sunrise", SECTION, null)).toEqual({ ok: true, shared: 3, shown: 0 });
    expect(supabase.callsFor("rpc.share_with_families")[0]!.args[0]).toEqual({ p_section: SECTION });
  });

  it("refuses anyone but the Section's Class teacher, and a term not of this session, in words", async () => {
    setup({ "rpc.share_with_families": { error: { code: "42501", hint: "remark_not_class_teacher", message: "x" } } });
    expect(await shareWithFamilies("sunrise", SECTION, TERM)).toEqual({ ok: false, error: "Only the Class teacher of this class shares its remarks." });
    setup({ "rpc.share_with_families": { error: { code: "23514", hint: "report_card_term", message: "x" } } });
    expect(await shareWithFamilies("sunrise", SECTION, TERM)).toEqual({ ok: false, error: "This term isn't one of the current session's. Reload the page." });
    const supabase = setup();
    expect(await shareWithFamilies("sunrise", SECTION, "not-a-term")).toEqual({ ok: false, error: "This term isn't one of the current session's. Reload the page." });
    expect(supabase.callsFor("rpc.share_with_families")).toHaveLength(0);
  });
});

/**
 * Issue #1647: after a save or a delete the remark box asks which of the
 * teacher's remarks about the child are still open, so words waiting for one
 * shared from another computer in the meantime are shown to her, and Save
 * never leads to it.
 */
describe("openRemarksAbout", () => {
  it("answers the teacher's own remarks about the child not shared yet, in every subject, with when it read them", async () => {
    const supabase = setup({ "remarks.select": { data: [{ id: REMARK }, { id: KEY }] } });
    const before = Date.now();
    const answer = await openRemarksAbout("sunrise", CHILD);
    expect(answer).toEqual({ ok: true, open: [REMARK, KEY], at: expect.any(Number) });
    expect(answer.ok && answer.at).toBeGreaterThanOrEqual(before);
    const filters = supabase.callsFor("remarks").map((c) => [c.method, ...c.args]);
    expect(filters).toContainEqual(["eq", "school_id", SCHOOL]);
    expect(filters).toContainEqual(["eq", "student_id", CHILD]);
    expect(filters).toContainEqual(["eq", "writer_staff_id", STAFF]);
    expect(filters).toContainEqual(["is", "shared_at", null]);
    expect(filters.some((f) => f[0] === "eq" && f[1] === "subject_id")).toBe(false);
  });

  it("answers nothing it can lean on when the read fails, the child is no child, or the person can't be read", async () => {
    setup({ "remarks.select": { error: { code: "XX000", message: "down" } } });
    expect(await openRemarksAbout("sunrise", CHILD)).toEqual({ ok: false });
    const supabase = setup();
    expect(await openRemarksAbout("sunrise", "nope")).toEqual({ ok: false });
    expect(supabase.callsFor("remarks")).toHaveLength(0);
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await openRemarksAbout("sunrise", CHILD)).toEqual({ ok: false });
  });
});
