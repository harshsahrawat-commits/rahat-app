import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { ExamCard, MeetingCard, TestCard } from "@/lib/recheck/dated-cards";

/**
 * Answering a card Rahat worked out because the calendar closed a day a
 * meeting or a test was arranged for (docs/recheck.md), with Supabase and the
 * card reads mocked: the checks before anything is read, that the card is
 * worked out again and nothing happens once it no longer stands, and what
 * Keep, Cancel and Move send under the person's own sign-in. Who may cancel
 * a meeting day, change a test or set an exam week's "Marks due by" is the
 * database's (cancel_meeting_day(), the assessments rule,
 * set_exam_marks_due()), tested in the RLS suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockReadCards } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockReadCards: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/app/[school]/recheck-reads", () => ({ readDatedRecheckCards: mockReadCards }));
vi.mock("@/app/[school]/calendar-reads", () => ({ schoolCalendars: vi.fn(async () => []) }));

import { datedKey } from "@/lib/recheck/dated";
import { answerDatedRecheck } from "./recheck-dated";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const MEETING = "22222222-2222-4222-8222-222222222222";
const TEST = "33333333-3333-4333-8333-333333333333";
const RULE = "44444444-4444-4444-8444-444444444444";
const EXAM = "55555555-5555-4555-8555-555555555555";
const EXAM_NOW = "66666666-6666-4666-8666-666666666666";
const CLOSURE = { ruleId: RULE, since: "2026-11-20T06:00:00Z", why: "Diwali break" };
const M_KEY = datedKey("meeting", MEETING, CLOSURE);
const T_KEY = datedKey("test", TEST, CLOSURE, "2026-11-27");
const E_KEY = datedKey("exam", EXAM, CLOSURE, "2026-11-27");
const CHANGED = "This has changed since the page was drawn. Reload the page to see where things stand.";

const meetingCard: MeetingCard = {
  key: datedKey("meeting", MEETING, CLOSURE),
  meetingId: MEETING,
  ruleId: RULE,
  title: "Olympiad Maths class",
  days: ["2026-11-28", "2026-12-05"],
  closure: CLOSURE,
};
const testCard: TestCard = {
  key: datedKey("test", TEST, CLOSURE, "2026-11-27"),
  testId: TEST,
  ruleId: RULE,
  name: "Unit test 2",
  groupLabel: "Maths, 4-A",
  on: "2026-11-27",
  moveTo: "2026-11-30",
  marksDueAfter: null,
  closure: CLOSURE,
};

const examCard: ExamCard = {
  key: E_KEY,
  examId: EXAM,
  dayId: EXAM_NOW,
  sessionId: "s1",
  ruleId: RULE,
  name: "Half-yearly exams",
  due: "2026-11-27",
  moveTo: "2026-11-30",
  closure: CLOSURE,
};

type Cards = { meetings: MeetingCard[]; tests: TestCard[]; exams: ExamCard[] };

function setup(responses: MockResponses = {}, cards: Cards = { meetings: [meetingCard], tests: [testCard], exams: [examCard] }) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s1", role: "teacher" } });
  mockReadCards.mockResolvedValue(cards);
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("answerDatedRecheck", () => {
  it("asks nobody for a card or an answer no page sends", async () => {
    setup();
    expect(await answerDatedRecheck("sunrise", { flow: "cover" as "meeting", ref: MEETING, key: M_KEY }, "keep")).toEqual({ ok: false, error: CHANGED });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: "nope", key: M_KEY }, "keep")).toMatchObject({ ok: false });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: `recheck:meeting:${MEETING}:week:nope:1` }, "keep")).toMatchObject({ ok: false });
    // A key of another meeting, of the other flow, or a test's key without its date.
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: datedKey("meeting", TEST, CLOSURE) }, "keep")).toMatchObject({ ok: false });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: datedKey("test", MEETING, CLOSURE, "2026-11-27") }, "keep")).toMatchObject({ ok: false });
    expect(await answerDatedRecheck("sunrise", { flow: "test", ref: TEST, key: datedKey("test", TEST, CLOSURE) }, "keep")).toMatchObject({ ok: false });
    expect(await answerDatedRecheck("sunrise", { flow: "exam", ref: EXAM, key: datedKey("exam", EXAM, CLOSURE) }, "keep")).toMatchObject({ ok: false });
    expect(await answerDatedRecheck("sunrise", { flow: "exam", ref: EXAM, key: T_KEY }, "keep")).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: M_KEY }, "delete" as "keep")).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("changes nothing once the card no longer stands", async () => {
    const supabase = setup({}, { meetings: [], tests: [], exams: [] });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: M_KEY }, "step")).toEqual({ ok: false, error: CHANGED });
    expect(await answerDatedRecheck("sunrise", { flow: "test", ref: TEST, key: T_KEY }, "keep")).toEqual({ ok: false, error: CHANGED });
    expect(await answerDatedRecheck("sunrise", { flow: "exam", ref: EXAM, key: E_KEY }, "step")).toEqual({ ok: false, error: CHANGED });
    expect(supabase.callsFor("rpc.cancel_meeting_day")).toHaveLength(0);
    expect(supabase.callsFor("rpc.set_exam_marks_due")).toHaveLength(0);
    expect(supabase.callsFor("cleared_items")).toHaveLength(0);
  });

  it("keeps the card under its key, and a second Keep is no error", async () => {
    const supabase = setup({ "cleared_items.insert": { data: null } });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: M_KEY }, "keep")).toEqual({ ok: true });
    expect(supabase.callsFor("cleared_items").find((c) => c.method === "insert")!.args[0]).toEqual({ school_id: SCHOOL, item_key: meetingCard.key });
    expect(supabase.callsFor("events").find((c) => c.method === "insert")!.args[0]).toMatchObject({ action: "recheck.kept", entity_type: "meeting", entity_id: MEETING });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
    setup({ "cleared_items.insert": { error: { code: "23505" } } });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: M_KEY }, "keep")).toEqual({ ok: true });
  });

  it("cancels each day the closure closes through cancel_meeting_day()", async () => {
    const supabase = setup({ "rpc.cancel_meeting_day": { data: null } });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: M_KEY }, "step")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.cancel_meeting_day").map((c) => c.args[0])).toEqual([
      { p_meeting_id: MEETING, p_on: "2026-11-28" },
      { p_meeting_id: MEETING, p_on: "2026-12-05" },
    ]);
    expect(supabase.callsFor("events").find((c) => c.method === "insert")!.args[0]).toMatchObject({ action: "recheck.meeting_cancelled", payload: { rule: RULE, days: meetingCard.days } });
  });

  it("stops at the database's refusal of a day, in words", async () => {
    setup({ "rpc.cancel_meeting_day": { error: { code: "23514", hint: "meeting_over" } } });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: M_KEY }, "step")).toEqual({ ok: false, error: CHANGED });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("records the days cancelled before a refusal, which stay cancelled", async () => {
    const supabase = setup({
      "rpc.cancel_meeting_day": (chain) =>
        JSON.stringify(chain).includes("2026-12-05") ? { error: { code: "XX000", message: "lost the connection" } } : { data: null },
    });
    expect(await answerDatedRecheck("sunrise", { flow: "meeting", ref: MEETING, key: M_KEY }, "step")).toEqual({ ok: false, error: expect.any(String) });
    expect(supabase.callsFor("events").find((c) => c.method === "insert")!.args[0]).toMatchObject({ action: "recheck.meeting_cancelled", payload: { rule: RULE, days: ["2026-11-28"] } });
  });

  it("moves a test to the proposed day while it is still on the closed day and not published", async () => {
    const supabase = setup({ "assessments.update": { data: [{ id: TEST }] } });
    expect(await answerDatedRecheck("sunrise", { flow: "test", ref: TEST, key: T_KEY }, "step")).toEqual({ ok: true });
    const chain = supabase.callsFor("assessments");
    expect(chain.find((c) => c.method === "update")!.args[0]).toEqual({ conducted_on: "2026-11-30", marks_due_on: null });
    expect(chain.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([
      ["school_id", SCHOOL],
      ["id", TEST],
      ["conducted_on", "2026-11-27"],
    ]);
    expect(chain.find((c) => c.method === "is")!.args).toEqual(["published_at", null]);
    expect(supabase.callsFor("events").find((c) => c.method === "insert")!.args[0]).toMatchObject({ action: "recheck.test_moved", payload: { from: "2026-11-27", to: "2026-11-30" } });
  });

  it("refuses a move the database no longer allows, or a test with no day to propose", async () => {
    setup({ "assessments.update": { data: [] } });
    expect(await answerDatedRecheck("sunrise", { flow: "test", ref: TEST, key: T_KEY }, "step")).toEqual({ ok: false, error: CHANGED });
    setup({ "assessments.update": { error: { code: "P0001", hint: "test_outside_session" } } });
    expect(await answerDatedRecheck("sunrise", { flow: "test", ref: TEST, key: T_KEY }, "step")).toEqual({ ok: false, error: "The test has to be held inside the class's session." });
    setup({ "assessments.update": { error: { code: "42501" } } });
    expect(await answerDatedRecheck("sunrise", { flow: "test", ref: TEST, key: T_KEY }, "step")).toEqual({ ok: false, error: CHANGED });
    const supabase = setup({}, { meetings: [], tests: [{ ...testCard, moveTo: null }], exams: [] });
    expect(await answerDatedRecheck("sunrise", { flow: "test", ref: TEST, key: T_KEY }, "step")).toEqual({ ok: false, error: CHANGED });
    expect(supabase.callsFor("assessments")).toHaveLength(0);
  });

  it("moves an exam week's Marks due by through set_exam_marks_due(), on the week as it stands", async () => {
    const supabase = setup({ "rpc.set_exam_marks_due": { data: "77777777-7777-4777-8777-777777777777" } });
    expect(await answerDatedRecheck("sunrise", { flow: "exam", ref: EXAM, key: E_KEY }, "step")).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.set_exam_marks_due").map((c) => c.args[0])).toEqual([{ p_day: EXAM_NOW, p_marks_due: "2026-11-30" }]);
    expect(supabase.callsFor("events").find((c) => c.method === "insert")!.args[0]).toMatchObject({
      action: "recheck.exam_marks_moved",
      entity_type: "calendar_day",
      entity_id: EXAM,
      payload: { rule: RULE, day_id: "77777777-7777-4777-8777-777777777777", from: "2026-11-27", to: "2026-11-30" },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("keeps an exam week's card under its key, naming the week as first saved", async () => {
    const supabase = setup({ "cleared_items.insert": { data: null } });
    expect(await answerDatedRecheck("sunrise", { flow: "exam", ref: EXAM, key: E_KEY }, "keep")).toEqual({ ok: true });
    expect(supabase.callsFor("cleared_items").find((c) => c.method === "insert")!.args[0]).toEqual({ school_id: SCHOOL, item_key: E_KEY });
    expect(supabase.callsFor("events").find((c) => c.method === "insert")!.args[0]).toMatchObject({ action: "recheck.kept", entity_type: "calendar_day", entity_id: EXAM });
  });

  it("refuses a Marks due by the database no longer lets the person move, or one with no day to propose", async () => {
    // calendar_row_fixed: another of those who set it moved it at the same moment, and the row's guard refused the second.
    for (const refusal of [{ code: "23514", hint: "calendar_day_unknown" }, { code: "23514", hint: "calendar_row_fixed" }, { code: "42501", hint: "calendar_not_allowed" }]) {
      setup({ "rpc.set_exam_marks_due": { error: refusal } });
      expect(await answerDatedRecheck("sunrise", { flow: "exam", ref: EXAM, key: E_KEY }, "step")).toEqual({ ok: false, error: CHANGED });
    }
    setup({ "rpc.set_exam_marks_due": { error: { code: "XX000", message: "lost the connection" } } });
    expect(await answerDatedRecheck("sunrise", { flow: "exam", ref: EXAM, key: E_KEY }, "step")).toEqual({ ok: false, error: "Couldn't save that. Try again in a moment." });
    const supabase = setup({}, { meetings: [], tests: [], exams: [{ ...examCard, moveTo: null }] });
    expect(await answerDatedRecheck("sunrise", { flow: "exam", ref: EXAM, key: E_KEY }, "step")).toEqual({ ok: false, error: CHANGED });
    expect(supabase.callsFor("rpc.set_exam_marks_due")).toHaveLength(0);
  });
});
