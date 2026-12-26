import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The progress card's actions (audit F-162), with Supabase and "who is
 * asking" mocked. The database's own rules (only the child's Class teacher
 * writes and shares, only a covered Class, a begun term of the session, the
 * areas' shape, a shared card kept as it was) are proven in the
 * tenant-isolation suite ("the progress card for the youngest Classes"); here:
 * the checks that come first, the place-in-class check every remark keeps,
 * which function is called with what, the refusals in words, the moment a
 * save sends and takes back so it never wipes a newer save (#1798 review), and
 * "couldn't reach" when the person can't be read (#142).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { saveProgressCard, shareProgressCards } from "./progress-card";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const AARAV = id(2);
const TERM = id(3);
const SECTION = id(4);
const STAFF = id(5);
/** Moments as the database writes them, with microseconds a Date would drop. */
const READ_AT = "2027-03-12T09:15:02.123456+00:00";
const SAVED_AT = "2027-03-12T09:20:41.654321+00:00";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: STAFF, role: "teacher", fullName: "Meena Das", codes: [] },
  });
  return supabase;
}

const mrsDasForAarav = {
  studentId: AARAV,
  termId: TERM,
  areas: {
    physical: { level: "proficient", remark: "  Runs, climbs and balances with ease. " },
    language: { level: "progressing", remark: "" },
    cognitive: { level: null, remark: "" },
  },
  seen: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("saveProgressCard", () => {
  it("saves Mrs Das's card for Aarav: each area with a level, its remark trimmed, an area left blank left out, and answers the moment it saved (#1798 review)", async () => {
    const supabase = setup({ "rpc.write_progress_card": { data: [{ card_id: id(9), saved_at: SAVED_AT }] } });
    expect(await saveProgressCard("sunrise", mrsDasForAarav)).toEqual({ ok: true, savedAt: SAVED_AT });
    expect(supabase.callsFor("rpc.write_progress_card")[0]!.args[0]).toEqual({
      p_student: AARAV,
      p_term: TERM,
      p_areas: { physical: { level: "proficient", remark: "Runs, climbs and balances with ease." }, language: { level: "progressing" } },
      p_seen: null,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("sends the moment Mrs Das's page read Aarav's card exactly as the database wrote it, and tells her when someone saved it since, offering to open it again (#1798 review)", async () => {
    const supabase = setup({ "rpc.write_progress_card": { data: [{ card_id: id(9), saved_at: SAVED_AT }] } });
    expect(await saveProgressCard("sunrise", { ...mrsDasForAarav, seen: READ_AT })).toEqual({ ok: true, savedAt: SAVED_AT });
    expect(supabase.callsFor("rpc.write_progress_card")[0]!.args[0]).toMatchObject({ p_seen: READ_AT });
    const stale = "Someone saved this card after you opened it. Open it again to see what they saved, then make your changes.";
    setup({ "rpc.write_progress_card": { error: { code: "23514", hint: "progress_card_stale", message: "this progress card was saved again after the page read it" } } });
    expect(await saveProgressCard("sunrise", { ...mrsDasForAarav, seen: READ_AT })).toEqual({ ok: false, error: stale, stale: true });
    // A moment that is no moment never reaches the database; nor does a save answered with no moment pass as saved.
    const asked = setup();
    expect(await saveProgressCard("sunrise", { ...mrsDasForAarav, seen: "yesterday" })).toEqual({ ok: false, error: stale, stale: true });
    expect(asked.callsFor("rpc.write_progress_card")).toHaveLength(0);
    setup({ "rpc.write_progress_card": { data: [] } });
    expect(await saveProgressCard("sunrise", mrsDasForAarav)).toEqual({ ok: false, error: stale, stale: true });
  });

  it("refuses a remark with no level, and a remark that places the child in the class, before asking the database", async () => {
    const supabase = setup();
    expect(await saveProgressCard("sunrise", { ...mrsDasForAarav, areas: { cognitive: { level: null, remark: "Counts to 20." } } })).toEqual({
      ok: false,
      error: "Pick a level for Cognitive development to keep its remark.",
    });
    expect(
      await saveProgressCard("sunrise", { ...mrsDasForAarav, areas: { language: { level: "proficient", remark: "Reads better than most of his classmates." } } }),
    ).toEqual({ ok: false, error: 'A remark never says where a child stands in the class. Reword "better than most of his classmates".' });
    expect(supabase.callsFor("rpc.write_progress_card")).toHaveLength(0);
  });

  it("says in words why the database refused: not her child, a Class with no card, a term not begun, a card already shared", async () => {
    for (const [hint, error] of [
      ["progress_card_not_class_teacher", "Only the child's Class teacher fills and shares the progress card."],
      ["progress_card_off", "This class doesn't keep a progress card."],
      ["progress_card_term", "That term hasn't started yet, or isn't this session's."],
      ["progress_card_shared", "This card has been shared with the family, so it is kept as it is."],
    ] as const) {
      setup({ "rpc.write_progress_card": { error: { code: "P0001", hint, message: "refused" } } });
      expect(await saveProgressCard("sunrise", mrsDasForAarav)).toEqual({ ok: false, error });
    }
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers couldn't reach Rahat when the person can't be read, and refuses an address that is no child or term", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await saveProgressCard("sunrise", mrsDasForAarav)).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    setup();
    expect(await saveProgressCard("sunrise", { ...mrsDasForAarav, studentId: "aarav" })).toEqual({
      ok: false,
      error: "Only the child's Class teacher fills and shares the progress card.",
    });
    expect(await saveProgressCard("sunrise", { ...mrsDasForAarav, termId: "term-1" })).toEqual({
      ok: false,
      error: "That term hasn't started yet, or isn't this session's.",
    });
  });
});

describe("shareProgressCards", () => {
  it("shares UKG-A's finished cards for the term, a level in every area, and says how many went", async () => {
    const supabase = setup({ "rpc.share_progress_cards": { data: 9 } });
    expect(await shareProgressCards("sunrise", SECTION, TERM)).toEqual({ ok: true, shared: 9 });
    expect(supabase.callsFor("rpc.share_progress_cards")[0]!.args[0]).toEqual({ p_section: SECTION, p_term: TERM });
  });

  it("tells a teacher who is not the Section's Class teacher that she can't, and logs only what it can't name", async () => {
    setup({ "rpc.share_progress_cards": { error: { code: "P0001", hint: "progress_card_not_class_teacher", message: "refused" } } });
    expect(await shareProgressCards("sunrise", SECTION, TERM)).toEqual({ ok: false, error: "Only the child's Class teacher fills and shares the progress card." });
    setup({ "rpc.share_progress_cards": { error: { code: "XX000", message: "boom" } } });
    expect(await shareProgressCards("sunrise", SECTION, TERM)).toEqual({ ok: false, error: "Couldn't share the cards just now. Try again." });
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});
