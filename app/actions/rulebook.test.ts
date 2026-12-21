import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * The admin's corrections on School rules (audit F-045), with the sign-in
 * mocked. The database's part (only the admin updates a line, the guard's
 * stamps, the words as agreed kept, nobody else reading a line not theirs) is
 * proven in the RLS suite ("the school rules for each person ..."); here: who
 * may ask, what is sent, and each refusal in words.
 */

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { revalidatePath } from "next/cache";
import { RULEBOOK_WORDS } from "@/lib/rulebook/words";
import { correctRule, setRuleFor, takeOutRule } from "./rulebook";

const E = RULEBOOK_WORDS.errors;
const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const LINE = "bbbbbbbb-0000-4000-8000-000000000002";
const OFFICE = "cccccccc-0000-4000-8000-000000000003";

function as(role: string, update: { data?: unknown; error?: unknown } = { data: [{ id: LINE }], error: null }) {
  const supabase = createMockSupabase({
    user: { id: "user-rao" },
    responses: {
      "school_rulebook.update": update,
      "staff_kinds.select": { data: [{ id: OFFICE, name: "Office", status: "active" }], error: null },
      "vocab.select": { data: [{ code: "leave_approver", label: "Leave approver", sort_order: 1, archived_at: null, school_id: null }], error: null },
    },
  });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-rao", role } });
  return supabase;
}

/** What one update sent: the row's new values and the filters that found it. */
function updated(supabase: ReturnType<typeof as>) {
  const calls = supabase.callsFor("school_rulebook");
  return {
    values: calls.find((c) => c.method === "update")?.args[0],
    filters: calls.filter((c) => c.method === "eq").map((c) => c.args),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Mrs Rao (admin) corrects a rule", () => {
  it("sends the trimmed words for that line of her school, through her own session", async () => {
    const supabase = as("admin");
    expect(await correctRule({ school: "dev-school", id: LINE, words: "  Apply for leave three days ahead.  " })).toEqual({ ok: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("dev-school");
    expect(updated(supabase)).toEqual({ values: { words: "Apply for leave three days ahead." }, filters: [["id", LINE], ["school_id", SCHOOL]] });
    expect(revalidatePath).toHaveBeenCalledWith("/dev-school/rules");
  });

  it("says who a rule is for: the office, a responsibility, or everyone again", async () => {
    let supabase = as("admin");
    expect(await setRuleFor({ school: "dev-school", id: LINE, forWho: `kind:${OFFICE}` })).toEqual({ ok: true });
    expect(updated(supabase).values).toEqual({ for_kind: OFFICE, for_code: null });
    supabase = as("admin");
    expect(await setRuleFor({ school: "dev-school", id: LINE, forWho: "code:leave_approver" })).toEqual({ ok: true });
    expect(updated(supabase).values).toEqual({ for_kind: null, for_code: "leave_approver" });
    supabase = as("admin");
    expect(await setRuleFor({ school: "dev-school", id: LINE, forWho: "everyone" })).toEqual({ ok: true });
    expect(updated(supabase).values).toEqual({ for_kind: null, for_code: null });
  });

  it("refuses someone not in the school's lists, and sends nothing", async () => {
    const supabase = as("admin");
    expect(await setRuleFor({ school: "dev-school", id: LINE, forWho: "kind:dddddddd-0000-4000-8000-000000000004" })).toEqual({ ok: false, error: E.whoFor });
    expect(await setRuleFor({ school: "dev-school", id: LINE, forWho: "code:made_up" })).toEqual({ ok: false, error: E.whoFor });
    expect(updated(supabase).values).toBeUndefined();
  });

  it("takes a line out and puts it back, leaving the moment to the database", async () => {
    let supabase = as("admin");
    expect(await takeOutRule({ school: "dev-school", id: LINE, out: true })).toEqual({ ok: true });
    expect(updated(supabase).values).toEqual({ removed_at: expect.any(String) });
    supabase = as("admin");
    expect(await takeOutRule({ school: "dev-school", id: LINE, out: false })).toEqual({ ok: true });
    expect(updated(supabase).values).toEqual({ removed_at: null });
  });
});

describe("what is refused", () => {
  it("refuses Mr Dev (teacher; Maths, Class 6), who is not the admin, before anything is sent", async () => {
    const supabase = as("teacher");
    expect(await correctRule({ school: "dev-school", id: LINE, words: "Anything" })).toEqual({ ok: false, error: E.notAdmin });
    expect(await takeOutRule({ school: "dev-school", id: LINE, out: true })).toEqual({ ok: false, error: E.notAdmin });
    expect(updated(supabase).values).toBeUndefined();
  });

  it("refuses empty or overlong words, a line id that is not one, and someone not of the school", async () => {
    expect(await correctRule({ school: "dev-school", id: LINE, words: "  " })).toEqual({ ok: false, error: E.empty });
    expect(await correctRule({ school: "dev-school", id: LINE, words: "x".repeat(2001) })).toEqual({ ok: false, error: E.tooLong });
    expect(await correctRule({ school: "dev-school", id: "not-an-id", words: "Fine" })).toEqual({ ok: false, error: E.gone });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await correctRule({ school: "dev-school", id: LINE, words: "Fine" })).toEqual({ ok: false, error: E.notAdmin });
  });

  it("asks her to sign in again when her sign-in has ended, since trying again cannot work", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await takeOutRule({ school: "dev-school", id: LINE, out: true })).toEqual({ ok: false, error: E.signIn });
  });

  it("says try again, and sends nothing, when the school's lists cannot be read while she changes who a rule is for", async () => {
    const supabase = createMockSupabase({
      user: { id: "user-rao" },
      responses: { "staff_kinds.select": { data: null, error: { code: "08006", message: "down" } } },
    });
    mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-rao", role: "admin" } });
    expect(await setRuleFor({ school: "dev-school", id: LINE, forWho: `kind:${OFFICE}` })).toEqual({ ok: false, error: E.failed });
    expect(updated(supabase).values).toBeUndefined();
  });

  it("says the line is gone when the update reached none, and that something failed on an error", async () => {
    as("admin", { data: [], error: null });
    expect(await correctRule({ school: "dev-school", id: LINE, words: "Fine" })).toEqual({ ok: false, error: E.gone });
    as("admin", { data: null, error: { code: "23514", message: "check" } });
    expect(await correctRule({ school: "dev-school", id: LINE, words: "Fine" })).toEqual({ ok: false, error: E.failed });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
