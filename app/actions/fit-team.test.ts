import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The Rahat team's answer to a Fit my school request, with Supabase mocked:
 * a malformed answer is refused before anyone is looked up, the signed-in
 * person is read again and the database asked whether they are on the team
 * (with the authenticator app's code typed, #1003), the answer goes only
 * through team_answer_fit_request(), each of its refusals reads in the team's
 * words on the right field, and the team's home is refreshed. Who may answer
 * what is the database's, proven in the tenant-isolation suite (migration
 * 20261223010000).
 */

const { mockCreateClient, mockRevalidatePath } = vi.hoisted(() => ({ mockCreateClient: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { FIT_TEAM_COPY } from "@/app/team/fit-view";
import { answerFitRequestAsTeam } from "./fit-team";

const r = FIT_TEAM_COPY.refusals;
const REQUEST = "0000000A-0000-4000-8000-000000000001";

function setup(responses: MockResponses = {}, opts: { user?: { id: string } | null; onTeam?: boolean; aal?: "aal1" | "aal2" } = {}) {
  const supabase = createMockSupabase({
    user: opts.user === undefined ? { id: "team-member" } : opts.user,
    aal: opts.aal,
    responses: { "rpc.is_rahat_team": { data: opts.onTeam ?? true, error: null }, ...responses },
  });
  mockCreateClient.mockResolvedValue(supabase as never);
  return supabase;
}

const sent = (supabase: ReturnType<typeof setup>) => supabase.callsFor("rpc.team_answer_fit_request").map((c) => c.args[0]);

beforeEach(() => {
  mockCreateClient.mockReset();
  mockRevalidatePath.mockReset();
});

describe("the Rahat team answering a Fit my school request", () => {
  it("an answer not in the right form is refused before anyone is looked up", async () => {
    expect(await answerFitRequestAsTeam({ requestId: "nope", kind: "planned", words: "x" })).toEqual({ ok: false, error: r.gone });
    expect(await answerFitRequestAsTeam({ requestId: REQUEST, kind: "done", words: "x" })).toEqual({ ok: false, error: r.kind, field: "kind" });
    expect(await answerFitRequestAsTeam({ requestId: REQUEST, kind: "planned", words: "   " })).toEqual({ ok: false, error: r.empty, field: "words" });
    expect(await answerFitRequestAsTeam({ requestId: REQUEST, kind: "planned", words: "x".repeat(2001) })).toEqual({ ok: false, error: r.tooLong, field: "words" });
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it("tells someone signed out to sign in, a member who has not typed the authenticator app's code and anyone off the team that the page doesn't exist, and answers nothing", async () => {
    const out = setup({}, { user: null });
    expect(await answerFitRequestAsTeam({ requestId: REQUEST, kind: "planned", words: "x" })).toEqual({ ok: false, error: r.signIn });
    expect(sent(out)).toEqual([]);
    const half = setup({}, { aal: "aal1" });
    expect(await answerFitRequestAsTeam({ requestId: REQUEST, kind: "planned", words: "x" })).toEqual({ ok: false, error: r.notFound });
    expect(sent(half)).toEqual([]);
    const off = setup({}, { onTeam: false });
    expect(await answerFitRequestAsTeam({ requestId: REQUEST, kind: "planned", words: "x" })).toEqual({ ok: false, error: r.notFound });
    expect(sent(off)).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("the team's answer is kept by the database with its words trimmed, and the team's home is refreshed", async () => {
    const s = setup();
    expect(await answerFitRequestAsTeam({ requestId: REQUEST, kind: "prepare", words: "  Give him marks.see_published for 5-A.  " })).toEqual({ ok: true, value: undefined });
    expect(sent(s)).toEqual([{ p_request: REQUEST.toLowerCase(), p_kind: "prepare", p_words: "Give him marks.see_published for 5-A." }]);
    expect(s.calls.filter((c) => !c.table.startsWith("rpc."))).toEqual([]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team");
  });

  it("each refusal of the database reads in the team's words, on its field", async () => {
    const cases: [string, { ok: false; error: string; field?: string }][] = [
      ["fit_team_only", { ok: false, error: r.notFound }],
      ["fit_no_request", { ok: false, error: r.gone }],
      ["fit_kind", { ok: false, error: r.kind, field: "kind" }],
      ["fit_not_open", { ok: false, error: r.notOpen }],
      ["fit_empty", { ok: false, error: r.empty, field: "words" }],
      ["fit_too_long", { ok: false, error: r.tooLong, field: "words" }],
      ["something_else", { ok: false, error: r.tryAgain }],
    ];
    for (const [hint, expected] of cases) {
      setup({ "rpc.team_answer_fit_request": { data: null, error: { code: "P0001", message: "no", hint } } });
      expect(await answerFitRequestAsTeam({ requestId: REQUEST, kind: "question", words: "From which day?" }), hint).toEqual(expected);
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
