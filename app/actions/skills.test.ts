import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The presses on "Your skills", with Supabase and "who is asking" mocked.
 * Who may change which skill is the database's rule (rahat_skill_to_change),
 * proven against real Postgres in supabase/rls.integration.test.ts; here:
 * the checks that come first, which function is called with what, and a
 * refusal in the person's words.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { answerSchoolSkill, changeSkillSteps, goBackToSkillVersion, stopSkill } from "./skills";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SKILL = id(3);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: id(1), slug: "sunrise", staffId: id(2), role: "teacher", fullName: "Ritu Verma", codes: [] } });
  return supabase;
}

beforeEach(() => {
  mockStaffForAction.mockReset();
  mockRevalidatePath.mockReset();
});

describe("Your skills' presses", () => {
  it("writes new steps as a new version, one a line without the numbers typed, and reads the page again", async () => {
    const supabase = setup({ "rpc.rahat_skill_new_version": { data: 3 } });
    expect(await changeSkillSteps("sunrise", SKILL, "1. List who was absent\n\n2) Draft the notes  ")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.rahat_skill_new_version")[0]!.args[0]).toEqual({ p_skill: SKILL, p_steps: "List who was absent\nDraft the notes" });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]/memory/skills", "page");
  });

  it("refuses steps Rahat can't keep before calling the database", async () => {
    const supabase = setup();
    const r = await changeSkillSteps("sunrise", SKILL, " 1. \n");
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("one a line") });
    expect(await changeSkillSteps("sunrise", SKILL, Array.from({ length: 13 }, (_, i) => `Step ${i}`).join("\n"))).toMatchObject({ ok: false });
    expect(await changeSkillSteps("sunrise", "not-an-id", "Step")).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc.rahat_skill_new_version")).toHaveLength(0);
  });

  it("uses a version again, stops a skill and answers one, each through its own function", async () => {
    const supabase = setup();
    expect(await goBackToSkillVersion("sunrise", SKILL, 1)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.rahat_skill_use_version")[0]!.args[0]).toEqual({ p_skill: SKILL, p_n: 1 });
    expect(await goBackToSkillVersion("sunrise", SKILL, 0)).toMatchObject({ ok: false });
    expect(await stopSkill("sunrise", SKILL)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.rahat_stop_skill")[0]!.args[0]).toEqual({ p_skill: SKILL });
    expect(await answerSchoolSkill("sunrise", SKILL, false)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.rahat_decide_school_skill")[0]!.args[0]).toEqual({ p_skill: SKILL, p_approve: false });
  });

  it("says why when the database refuses, and reads nothing again", async () => {
    setup({
      "rpc.rahat_stop_skill": { error: { message: "only the school's admin", hint: "rahat_not_admin" } },
      "rpc.rahat_decide_school_skill": { error: { message: "not waiting", hint: "rahat_skill_state" } },
    });
    expect(await stopSkill("sunrise", SKILL)).toEqual({ ok: false, error: "Only the school's admin changes the school's skills." });
    expect(await answerSchoolSkill("sunrise", SKILL, true)).toEqual({ ok: false, error: "This skill was stopped or declined, so it can't be changed." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("asks the person to sign in, or to try again when they can't be read", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await stopSkill("sunrise", SKILL)).toEqual({ ok: false, error: "Sign in again to change your skills." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await stopSkill("sunrise", SKILL)).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
  });
});
