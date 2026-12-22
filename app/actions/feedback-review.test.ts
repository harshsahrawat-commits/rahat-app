import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The team's hand on a fortnightly review of Feedback and ideas, with
 * Supabase mocked: each action refuses a malformed request before it reads
 * anyone, reads the signed-in person again and asks the database whether they
 * are on the Rahat team, changes the review only through the team's functions,
 * turns each of their refusals into the screen's words on the right field,
 * and refreshes the team's home. Who may change what is the database's,
 * proven in the tenant-isolation suite (migration 20261202150000).
 */

const { mockCreateClient, mockRevalidatePath } = vi.hoisted(() => ({ mockCreateClient: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { REVIEW_COPY } from "@/app/team/review-copy";
import { answerFeedbackGroup, keepFeedbackIssue, placeFeedbackPiece } from "./feedback-review";

const r = REVIEW_COPY.refusals;
const GROUP = "0000000A-0000-4000-8000-000000000001";
const SCHOOL = "0000000B-0000-4000-8000-000000000002";
const PIECE = "0000000C-0000-4000-8000-000000000003";
const ISSUE = "https://github.com/harshsahrawat-commits/rahat-app/issues/12";

function setup(responses: MockResponses = {}, opts: { user?: { id: string } | null; onTeam?: boolean; aal?: "aal1" | "aal2" } = {}) {
  const supabase = createMockSupabase({
    user: opts.user === undefined ? { id: "team-member" } : opts.user,
    aal: opts.aal,
    responses: { "rpc.is_rahat_team": { data: opts.onTeam ?? true, error: null }, ...responses },
  });
  mockCreateClient.mockResolvedValue(supabase as never);
  return supabase;
}

const sent = (supabase: ReturnType<typeof setup>, fn: string) => supabase.callsFor(`rpc.${fn}`).map((c) => c.args[0]);

beforeEach(() => {
  mockCreateClient.mockReset();
  mockRevalidatePath.mockReset();
});

describe("the Rahat team answering a group", () => {
  it("a request not in the right form is refused before anyone is looked up", async () => {
    expect(await answerFeedbackGroup({ groupId: "nope", answer: "setting" })).toEqual({ ok: false, error: r.gone });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "maybe" })).toEqual({ ok: false, error: r.gone, field: "answer" });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "build_for_this_school", schoolId: "nope" })).toEqual({ ok: false, error: r.school, field: "school" });
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it("tells a Rahat team member who has not typed the authenticator app's code after the password that the page doesn't exist, and answers nothing (#1003)", async () => {
    const half = setup({}, { aal: "aal1" });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "setting" })).toEqual({ ok: false, error: r.notFound });
    expect(sent(half, "team_feedback_answer")).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("tells someone signed out to sign in, and anyone off the team that the page doesn't exist", async () => {
    const out = setup({}, { user: null });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "setting" })).toEqual({ ok: false, error: r.signIn });
    expect(sent(out, "team_feedback_answer")).toEqual([]);
    const off = setup({}, { onTeam: false });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "setting" })).toEqual({ ok: false, error: r.notFound });
    expect(sent(off, "team_feedback_answer")).toEqual([]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("the team's answer is saved by the database, and names a school only for \"Build it for this school\"", async () => {
    const s = setup();
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "build_for_this_school", schoolId: SCHOOL })).toEqual({ ok: true, value: undefined });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "setting", schoolId: SCHOOL })).toEqual({ ok: true, value: undefined });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: null })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "team_feedback_answer")).toEqual([
      { p_group: GROUP.toLowerCase(), p_answer: "build_for_this_school", p_school: SCHOOL.toLowerCase() },
      { p_group: GROUP.toLowerCase(), p_answer: "setting", p_school: null },
      { p_group: GROUP.toLowerCase(), p_answer: null, p_school: null },
    ]);
    expect(s.calls.filter((c) => !c.table.startsWith("rpc."))).toEqual([]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team");
  });

  it("each thing the database refuses is shown beside its own box, and anything else as try again", async () => {
    setup({ "rpc.team_feedback_answer": { data: null, error: { code: "22023", hint: "feedback_answer_school", message: "x" } } });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "build_for_this_school", schoolId: SCHOOL })).toEqual({ ok: false, error: r.school, field: "school" });
    setup({ "rpc.team_feedback_answer": { data: null, error: { code: "P0002", hint: "feedback_group_none", message: "x" } } });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "setting" })).toEqual({ ok: false, error: r.gone });
    setup({ "rpc.team_feedback_answer": { data: null, error: { code: "42501", hint: "feedback_team_only", message: "x" } } });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "setting" })).toEqual({ ok: false, error: r.notFound });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    setup({ "rpc.team_feedback_answer": { data: null, error: { code: "08006", message: "connection lost" } } });
    expect(await answerFeedbackGroup({ groupId: GROUP, answer: "setting" })).toEqual({ ok: false, error: r.tryAgain });
    spy.mockRestore();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe("the Rahat team keeping a group's GitHub issue", () => {
  it("only the address of an issue on GitHub is taken, checked before anyone is looked up", async () => {
    for (const url of ["https://example.com/issues/1", "http://github.com/a/b/issues/1", "https://github.com/a/b/pull/1", `${ISSUE}#x`, 12]) {
      expect(await keepFeedbackIssue({ groupId: GROUP, url })).toEqual({ ok: false, error: r.url, field: "url" });
    }
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it("the address is kept without spaces around it, and an empty box clears it", async () => {
    const s = setup();
    expect(await keepFeedbackIssue({ groupId: GROUP, url: `  ${ISSUE} ` })).toEqual({ ok: true, value: undefined });
    expect(await keepFeedbackIssue({ groupId: GROUP, url: "" })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "team_feedback_issue")).toEqual([
      { p_group: GROUP.toLowerCase(), p_url: ISSUE },
      { p_group: GROUP.toLowerCase(), p_url: null },
    ]);
  });

  it("a group the team did not choose to build asks for that choice first", async () => {
    setup({ "rpc.team_feedback_issue": { data: null, error: { code: "22023", hint: "feedback_issue_not_build", message: "x" } } });
    expect(await keepFeedbackIssue({ groupId: GROUP, url: ISSUE })).toEqual({ ok: false, error: r.notBuild, field: "url" });
  });
});

describe("the Rahat team placing a piece by hand", () => {
  it("a piece is placed in a group, or taken out when no group is chosen", async () => {
    const s = setup();
    expect(await placeFeedbackPiece({ pieceId: PIECE, groupId: GROUP })).toEqual({ ok: true, value: undefined });
    expect(await placeFeedbackPiece({ pieceId: PIECE, groupId: null })).toEqual({ ok: true, value: undefined });
    expect(sent(s, "team_feedback_place")).toEqual([
      { p_piece: PIECE.toLowerCase(), p_group: GROUP.toLowerCase() },
      { p_piece: PIECE.toLowerCase(), p_group: null },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/team");
  });

  it("a piece or group not in the right form is refused, and a closed group says it is closed", async () => {
    expect(await placeFeedbackPiece({ pieceId: "nope", groupId: GROUP })).toEqual({ ok: false, error: r.gone });
    expect(await placeFeedbackPiece({ pieceId: PIECE })).toEqual({ ok: false, error: r.gone, field: "group" });
    expect(mockCreateClient).not.toHaveBeenCalled();
    setup({ "rpc.team_feedback_place": { data: null, error: { code: "22023", hint: "feedback_group_closed", message: "x" } } });
    expect(await placeFeedbackPiece({ pieceId: PIECE, groupId: GROUP })).toEqual({ ok: false, error: r.closed, field: "group" });
  });
});
