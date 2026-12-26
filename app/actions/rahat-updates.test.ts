import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Rahat team's presses of Release and Thank senders (Harsh's answer
 * F-285; b68), with Supabase mocked: what the team chose is what the database is asked for, because an
 * update goes to its readers at once and is never changed afterwards; a
 * refusal is told as one, never as "Released"; and nobody off the team gets
 * as far as the database's own function. Who may release or thank, who reads
 * an update and whom it thanks are the database's, proven in the
 * tenant-isolation suite (migrations 20261224130000 and 20261224140000).
 */

const { mockCreateClient, mockRevalidatePath } = vi.hoisted(() => ({ mockCreateClient: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { TEAM_UPDATES_WORDS } from "@/lib/updates/words";
import { releaseRahatUpdate, thankSendersForUpdate } from "./rahat-updates";

const r = TEAM_UPDATES_WORDS.refusals;
const SCHOOL = "5b0a4c1e-2f3d-4e5a-8b6c-7d8e9f0a1b2c";
const KEY = "9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const typed = { schoolId: SCHOOL, title: "Late fees in the Library", words: "The librarian now sees each late fee.", release: "beta", forWhom: "staff", key: KEY };

function setup(responses: MockResponses = {}, opts: { user?: { id: string } | null; onTeam?: boolean; aal?: "aal1" | "aal2" } = {}) {
  const supabase = createMockSupabase({
    user: opts.user === undefined ? { id: "tara" } : opts.user,
    aal: opts.aal,
    responses: { "rpc.is_rahat_team": { data: opts.onTeam ?? true, error: null }, ...responses },
  });
  mockCreateClient.mockResolvedValue(supabase as never);
  return supabase;
}

const asked = (supabase: ReturnType<typeof setup>) => supabase.callsFor("rpc.team_release_update").map((c) => c.args[0]);

beforeEach(() => {
  mockCreateClient.mockReset();
  mockRevalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Tara (Rahat team) releases a new update in Rahat to one school (F-285)", () => {
  it("a Beta she narrows to Staff is asked of the database as a Beta for the staff, with her words and the press's own key, and a Full version for Families as that", async () => {
    const s = setup();
    expect(await releaseRahatUpdate(typed)).toEqual({ ok: true, value: undefined });
    expect(await releaseRahatUpdate({ ...typed, release: "full", forWhom: "families" })).toEqual({ ok: true, value: undefined });
    const same = { p_school: SCHOOL, p_title: typed.title, p_words: typed.words, p_key: KEY };
    expect(asked(s)).toEqual([
      { ...same, p_release: "beta", p_for: "staff" },
      { ...same, p_release: "full", p_for: "families" },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team", "layout");
  });

  it("an update the database refuses is never told as released: each refusal comes back in the team's words, beside the box it is about, and a failure nobody expected asks her to try again", async () => {
    const cases = [
      ["rahat_update_not_team", { error: r.notFound }],
      ["rahat_update_no_school", { error: r.noSchool }],
      ["rahat_update_empty", { error: r.empty }],
      ["rahat_update_too_long", { error: r.tooLong }],
      ["rahat_update_release", { error: r.release, field: "release" }],
      ["rahat_update_for", { error: r.for, field: "forWhom" }],
      [undefined, { error: r.tryAgain }],
    ] as const;
    for (const [hint, told] of cases) {
      const s = setup({ "rpc.team_release_update": { data: null, error: { code: "23514", message: "refused", hint } } });
      expect(await releaseRahatUpdate(typed), String(hint)).toEqual({ ok: false, ...told });
      expect(asked(s).length, String(hint)).toBe(1);
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("someone signed out, someone off the team, and a team member who has not typed the authenticator app's code release nothing", async () => {
    for (const [opts, error] of [
      [{ user: null }, r.signIn],
      [{ onTeam: false }, r.notFound],
      [{ aal: "aal1" as const }, r.notFound],
    ] as const) {
      const s = setup({}, opts);
      expect(await releaseRahatUpdate(typed)).toEqual({ ok: false, error });
      expect(asked(s)).toEqual([]);
    }
    const unread = setup({ "rpc.is_rahat_team": { data: null, error: { code: "57014", message: "timeout" } } });
    expect(await releaseRahatUpdate(typed)).toEqual({ ok: false, error: r.tryAgain });
    expect(asked(unread)).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("a press with something missing is refused before anyone is looked up", async () => {
    expect(await releaseRahatUpdate({ ...typed, title: " " })).toEqual({ ok: false, error: r.empty, field: "title" });
    expect(await releaseRahatUpdate({ ...typed, release: "" })).toEqual({ ok: false, error: r.release, field: "release" });
    expect(await releaseRahatUpdate({ ...typed, forWhom: "teachers" })).toEqual({ ok: false, error: r.for, field: "forWhom" });
    expect(await releaseRahatUpdate({ ...typed, schoolId: "dev-school" })).toEqual({ ok: false, error: r.noSchool });
    expect(mockCreateClient).not.toHaveBeenCalled();
  });
});

describe("Tara (Rahat team) presses Thank senders under an update (b68)", () => {
  const UPDATE = "5a1d0000-0000-4000-8000-000000000001";
  const GROUP = "5a1d0000-0000-4000-8000-000000000002";
  const pressed = { updateId: UPDATE, groupId: GROUP };
  const t = TEAM_UPDATES_WORDS.thanks.refusals;
  const linked = (supabase: ReturnType<typeof setup>) => supabase.callsFor("rpc.team_thank_for_update").map((c) => c.args[0]);

  it("links that group of feedback to that update, and the team's page is drawn again", async () => {
    const s = setup();
    expect(await thankSendersForUpdate(pressed)).toEqual({ ok: true, value: undefined });
    expect(linked(s)).toEqual([{ p_update: UPDATE, p_group: GROUP }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team", "layout");
  });

  it("a link the database refuses is never told as Thanked: each refusal comes back in the team's words", async () => {
    for (const [hint, error] of [
      ["rahat_update_not_team", r.notFound],
      ["rahat_update_none", t.gone],
      ["rahat_thanks_group", t.group],
      [undefined, r.tryAgain],
    ] as const) {
      const s = setup({ "rpc.team_thank_for_update": { data: null, error: { code: "23514", message: "refused", hint } } });
      expect(await thankSendersForUpdate(pressed), String(hint)).toEqual({ ok: false, error });
      expect(linked(s).length, String(hint)).toBe(1);
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("someone signed out, someone off the team, and a team member who has not typed the authenticator app's code thank nobody", async () => {
    for (const [opts, error] of [
      [{ user: null }, r.signIn],
      [{ onTeam: false }, r.notFound],
      [{ aal: "aal1" as const }, r.notFound],
    ] as const) {
      const s = setup({}, opts);
      expect(await thankSendersForUpdate(pressed)).toEqual({ ok: false, error });
      expect(linked(s)).toEqual([]);
    }
    const unread = setup({ "rpc.is_rahat_team": { data: null, error: { code: "57014", message: "timeout" } } });
    expect(await thankSendersForUpdate(pressed)).toEqual({ ok: false, error: r.tryAgain });
    expect(linked(unread)).toEqual([]);
  });
});
