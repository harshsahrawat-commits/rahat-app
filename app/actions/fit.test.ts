import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Fit my school's actions, with the sign-in and the reading mocked. The
 * database's part (only the school's admin sends and reads, the key, the
 * limits, a reading kept only from her own run and cards, nothing changing
 * until she approves) is proven in the RLS suite; the reading itself in
 * lib/fit/reading.test.ts. Here: who may ask, what is sent, when Rahat reads,
 * what is kept, and each refusal in words.
 */

const { mockAdminForAction, mockStaffAsker, mockRunReading } = vi.hoisted(() => ({
  mockAdminForAction: vi.fn(),
  mockStaffAsker: vi.fn(),
  mockRunReading: vi.fn(),
}));
vi.mock("@/lib/school/admin-action", () => ({ adminForAction: mockAdminForAction }));
vi.mock("@/lib/agent/ask", () => ({ staffAsker: mockStaffAsker }));
vi.mock("@/lib/fit/reading", async (original) => ({ ...(await original<typeof import("@/lib/fit/reading")>()), runReading: mockRunReading }));

import { FIT_WORDS } from "@/lib/fit/words";
import { answerFitQuestion, readFitRequest, sendFitRequest, withdrawFitRequest } from "./fit";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const KEY = "bbbbbbbb-0000-4000-8000-000000000002";
const REQ = "cccccccc-0000-4000-8000-000000000003";

function admin(responses: Record<string, { data?: unknown; error?: unknown }>) {
  const supabase = createMockSupabase({ user: { id: "user-rao" }, responses });
  mockAdminForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-rao" } });
  return supabase;
}

function asking(responses: MockResponses) {
  const db = createMockSupabase({ user: { id: "user-rao" }, responses });
  const found = { ok: true, asker: { userId: "user-rao", schoolId: SCHOOL, side: "staff", staffId: "staff-rao" }, deps: {}, tools: [], db, admits: false, setUp: new Set(["change_ability"]) };
  mockStaffAsker.mockResolvedValue(found);
  return { db, found };
}

const SENT = { id: REQ, words: "Mr Amit Kumar should see 5-A's marks", state: "sent", readings: 0, updated_at: "2026-12-09T08:30:00Z" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sendFitRequest", () => {
  it("sends the admin's trimmed words through her own session with the screen's key, and answers the request's id", async () => {
    const supabase = admin({ "rpc.send_fit_request": { data: REQ, error: null } });
    expect(await sendFitRequest({ school: "dev-school", words: "  Mr Amit Kumar should see 5-A's marks  ", key: KEY })).toEqual({ ok: true, id: REQ });
    expect(mockAdminForAction).toHaveBeenCalledWith("dev-school");
    expect(supabase.callsFor("rpc.send_fit_request")[0]!.args).toEqual([{ p_school: SCHOOL, p_words: "Mr Amit Kumar should see 5-A's marks", p_key: KEY }]);
  });

  it("asks nobody for nothing to send, too many words, or a call with no school or key", async () => {
    expect(await sendFitRequest({ school: "dev-school", words: "  ", key: KEY })).toEqual({ ok: false, error: FIT_WORDS.errors.empty });
    expect(await sendFitRequest({ school: "dev-school", words: "x".repeat(2001), key: KEY })).toEqual({ ok: false, error: FIT_WORDS.errors.tooLong });
    expect(await sendFitRequest({ school: "", words: "A change", key: KEY })).toEqual({ ok: false, error: FIT_WORDS.errors.failed });
    expect(await sendFitRequest({ school: "dev-school", words: "A change", key: "not-a-key" })).toEqual({ ok: false, error: FIT_WORDS.errors.failed });
    expect(mockAdminForAction).not.toHaveBeenCalled();
  });

  it("refuses the principal or a teacher in plain words, and says why the database refused", async () => {
    mockAdminForAction.mockResolvedValue({ ok: false, refusal: "not_admin" });
    expect(await sendFitRequest({ school: "dev-school", words: "A change", key: KEY })).toEqual({ ok: false, error: FIT_WORDS.errors.notAdmin });
    mockAdminForAction.mockResolvedValue({ ok: false, refusal: "try_again" });
    expect(await sendFitRequest({ school: "dev-school", words: "A change", key: KEY })).toEqual({ ok: false, error: FIT_WORDS.errors.failed });
    admin({ "rpc.send_fit_request": { data: null, error: { code: "23514", hint: "fit_too_many", message: "twenty" } } });
    expect(await sendFitRequest({ school: "dev-school", words: "A change", key: KEY })).toEqual({ ok: false, error: FIT_WORDS.errors.tooMany });
    expect(console.error).not.toHaveBeenCalled();
    admin({ "rpc.send_fit_request": { data: null, error: { code: "08006", message: "connection" } } });
    expect(await sendFitRequest({ school: "dev-school", words: "A change", key: KEY })).toEqual({ ok: false, error: FIT_WORDS.errors.failed });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("readFitRequest", () => {
  it("reads a request just sent and keeps what Rahat found: its run, its card and its words (Ready, nothing changed yet)", async () => {
    const { db, found } = asking({ "fit_requests.select": { data: SENT, error: null }, "fit_request_answers.select": { data: [], error: null }, "rpc.fit_request_read": { data: "ready", error: null } });
    mockRunReading.mockResolvedValue({ runId: "run-1", cards: ["card-1"], rule: null, words: "Mr Amit Kumar (teacher) can also see 5-A's published marks." });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: true });
    expect(mockRunReading).toHaveBeenCalledWith(
      { asker: found.asker, deps: found.deps, tools: found.tools, setUp: found.setUp },
      { id: REQ, words: SENT.words, updatedAt: SENT.updated_at, teamWords: null },
    );
    expect(db.callsFor("rpc.fit_request_read")[0]!.args).toEqual([
      { p_request: REQ, p_run: "run-1", p_cards: ["card-1"], p_rule: null, p_words: "Mr Amit Kumar (teacher) can also see 5-A's published marks.", p_read_at: SENT.updated_at },
    ]);
  });

  it("keeps a protective rule with no card, so the request is Not possible at once", async () => {
    const { db } = asking({ "fit_requests.select": { data: SENT, error: null }, "fit_request_answers.select": { data: [], error: null } });
    mockRunReading.mockResolvedValue({ runId: "run-2", cards: [], rule: "unpublished_marks", words: "" });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: true });
    expect(db.callsFor("rpc.fit_request_read")[0]!.args).toEqual([{ p_request: REQ, p_run: "run-2", p_cards: [], p_rule: "unpublished_marks", p_words: null, p_read_at: SENT.updated_at }]);
  });

  it("prepares a request the Rahat team asked Rahat to prepare, from the team's latest words", async () => {
    asking({
      "fit_requests.select": { data: { ...SENT, state: "to_prepare", readings: 1, updated_at: "2026-12-10T01:00:00Z" }, error: null },
      "fit_request_answers.select": {
        data: [
          { side: "team", kind: "question", words: "From when?", written_at: "1" },
          { side: "school", kind: "answer", words: "From 1 January.", written_at: "2" },
          { side: "team", kind: "prepare", words: "Give him marks.see_published for 5-A from 1 January.", written_at: "3" },
        ],
        error: null,
      },
    });
    mockRunReading.mockResolvedValue({ runId: "run-3", cards: ["card-3"], rule: null, words: "Mr Amit Kumar (teacher) sees 5-A's published marks from 1 January." });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: true });
    expect(mockRunReading.mock.calls[0]![1]).toEqual({ id: REQ, words: SENT.words, updatedAt: "2026-12-10T01:00:00Z", teamWords: "Give him marks.see_published for 5-A from 1 January." });
  });

  it("when Rahat's preparing of a request breaks off, its cards are let go and the request goes back to the Rahat team, so the page is drawn again", async () => {
    const { db } = asking({
      "fit_requests.select": { data: { ...SENT, state: "to_prepare", readings: 1, updated_at: "2026-12-10T01:00:00Z" }, error: null },
      "fit_request_answers.select": { data: [{ side: "team", kind: "prepare", words: "Give him marks.see_published.", written_at: "1" }], error: null },
      "rpc.fit_reading_failed": { data: "sent", error: null },
    });
    mockRunReading.mockResolvedValue({ unfinished: true, runId: "run-4" });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: true });
    expect(db.callsFor("rpc.fit_reading_failed")[0]!.args).toEqual([{ p_request: REQ, p_run: "run-4", p_read_at: "2026-12-10T01:00:00Z" }]);
    expect(db.callsFor("rpc.fit_request_read")).toEqual([]);
  });

  it("when the request was withdrawn while Rahat read it, the reading's cards are let go and nothing else changes", async () => {
    const { db } = asking({
      "fit_requests.select": { data: SENT, error: null },
      "fit_request_answers.select": { data: [], error: null },
      "rpc.fit_request_read": { data: null, error: { code: "23514", hint: "fit_not_open", message: "the request is not waiting for Rahat's reading" } },
      "rpc.fit_reading_failed": { data: "withdrawn", error: null },
    });
    mockRunReading.mockResolvedValue({ runId: "run-5", cards: ["card-5"], rule: null, words: "Mr Amit Kumar (teacher) sees 5-A's published marks." });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: true });
    expect(db.callsFor("rpc.fit_reading_failed")[0]!.args).toEqual([{ p_request: REQ, p_run: "run-5", p_read_at: SENT.updated_at }]);
  });

  it("the Rahat team corrects its Ready while Rahat prepares the change from the first one: the reading keeps nothing and the page is drawn again, so Rahat prepares it from the corrected words (#1709)", async () => {
    const TEAM_SAID = { side: "team", kind: "prepare", words: "Give him marks.see_published.", written_at: "1" };
    const { db } = asking({
      "fit_requests.select": { data: { ...SENT, state: "to_prepare", readings: 1, updated_at: "2026-12-10T01:00:00.123456+00:00" }, error: null },
      "fit_request_answers.select": { data: [TEAM_SAID], error: null },
      "rpc.fit_request_read": { data: null, error: { code: "23514", hint: "fit_not_open", message: "the request changed after the reading read it" } },
      "rpc.fit_reading_failed": { data: "to_prepare", error: null },
    });
    mockRunReading.mockResolvedValue({ runId: "run-7", cards: ["card-7"], rule: null, words: "Mr Amit Kumar (teacher) sees 5-A's published marks." });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: true });
    // The database is told the request as this reading read it, to the microsecond, and so is the let-go.
    expect(db.callsFor("rpc.fit_request_read")[0]!.args).toEqual([
      { p_request: REQ, p_run: "run-7", p_cards: ["card-7"], p_rule: null, p_words: "Mr Amit Kumar (teacher) sees 5-A's published marks.", p_read_at: "2026-12-10T01:00:00.123456+00:00" },
    ]);
    expect(db.callsFor("rpc.fit_reading_failed")[0]!.args).toEqual([{ p_request: REQ, p_run: "run-7", p_read_at: "2026-12-10T01:00:00.123456+00:00" }]);
    expect(console.error).not.toHaveBeenCalled();

    // The same when that preparing broke off: the request stays with Rahat for the corrected words, and the page is drawn again.
    asking({
      "fit_requests.select": { data: { ...SENT, state: "to_prepare", readings: 1, updated_at: "2026-12-10T01:00:00Z" }, error: null },
      "fit_request_answers.select": { data: [TEAM_SAID], error: null },
      "rpc.fit_reading_failed": { data: "to_prepare", error: null },
    });
    mockRunReading.mockResolvedValue({ unfinished: true, runId: "run-8" });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: true });
  });

  it("reads the Rahat team's words only after the request's last change, so a reading never sends a later change than the words it prepared from (#1709)", async () => {
    let requestRead = false;
    const { db } = asking({
      "fit_requests.select": () => {
        requestRead = true;
        return { data: { ...SENT, state: "to_prepare", readings: 1, updated_at: "2026-12-10T01:00:00Z" }, error: null };
      },
      "fit_request_answers.select": { data: [{ side: "team", kind: "prepare", words: "Give him marks.see_published.", written_at: "1" }], error: null },
      "rpc.fit_request_read": { data: "ready", error: null },
    });
    // If the team corrects its words between the two reads, the reading prepares from the newer words with the older
    // change, which the database refuses; the other way round it would keep a reading of the replaced words.
    const answersAsked: boolean[] = [];
    const from = db.from.bind(db);
    db.from = (table: string) => {
      if (table === "fit_request_answers") answersAsked.push(requestRead);
      return from(table);
    };
    mockRunReading.mockResolvedValue({ runId: "run-9", cards: ["card-9"], rule: null, words: "Mr Amit Kumar (teacher) sees 5-A's published marks." });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: true });
    expect(answersAsked).toEqual([true]);
  });

  it("runs no reading for a request already read or answered, nor for one she cannot read, and keeps nothing when the reading did not finish", async () => {
    asking({ "fit_requests.select": { data: { ...SENT, readings: 1 }, error: null }, "fit_request_answers.select": { data: [], error: null } });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: false });
    asking({ "fit_requests.select": { data: { ...SENT, state: "ready", readings: 1 }, error: null }, "fit_request_answers.select": { data: [], error: null } });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: false });
    // Not the admin: the row rules hide the request.
    asking({ "fit_requests.select": { data: null, error: null }, "fit_request_answers.select": { data: [], error: null } });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: false, error: FIT_WORDS.errors.notAdmin });
    expect(mockRunReading).not.toHaveBeenCalled();

    // A reading that did not finish: its cards are let go, and a request just sent stays Sent for the team.
    const { db } = asking({ "fit_requests.select": { data: SENT, error: null }, "fit_request_answers.select": { data: [], error: null }, "rpc.fit_reading_failed": { data: "sent", error: null } });
    mockRunReading.mockResolvedValue({ unfinished: true, runId: "run-6" });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: false });
    expect(db.callsFor("rpc.fit_request_read")).toEqual([]);
    expect(db.callsFor("rpc.fit_reading_failed")[0]!.args).toEqual([{ p_request: REQ, p_run: "run-6", p_read_at: SENT.updated_at }]);
    // A second press while the first reading runs started no run, and lets nothing go.
    const second = asking({ "fit_requests.select": { data: SENT, error: null }, "fit_request_answers.select": { data: [], error: null } });
    mockRunReading.mockResolvedValue({ unfinished: true, runId: null });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true, read: false });
    expect(second.db.callsFor("rpc.fit_reading_failed")).toEqual([]);
  });

  it("says try again when the request cannot be read, and refuses a call with no id", async () => {
    asking({ "fit_requests.select": { data: null, error: { code: "08006", message: "connection" } }, "fit_request_answers.select": { data: [], error: null } });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: false, error: FIT_WORDS.errors.failed });
    expect(await readFitRequest({ school: "dev-school", id: "nope" })).toEqual({ ok: false, error: FIT_WORDS.errors.failed });
    mockStaffAsker.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await readFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: false, error: FIT_WORDS.errors.notAdmin });
  });
});

describe("withdrawFitRequest and answerFitQuestion", () => {
  it("the admin withdraws a request still with the Rahat team, and one that has moved on says so", async () => {
    const supabase = admin({ "rpc.withdraw_fit_request": { data: null, error: null } });
    expect(await withdrawFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.withdraw_fit_request")[0]!.args).toEqual([{ p_request: REQ }]);
    admin({ "rpc.withdraw_fit_request": { data: null, error: { code: "23514", hint: "fit_not_open" } } });
    expect(await withdrawFitRequest({ school: "dev-school", id: REQ })).toEqual({ ok: false, error: FIT_WORDS.errors.notOpen });
  });

  it("the admin answers the Rahat team's question in her own words", async () => {
    const supabase = admin({ "rpc.answer_fit_question": { data: null, error: null } });
    expect(await answerFitQuestion({ school: "dev-school", id: REQ, words: "  From 1 January.  " })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.answer_fit_question")[0]!.args).toEqual([{ p_request: REQ, p_words: "From 1 January." }]);
    expect(await answerFitQuestion({ school: "dev-school", id: REQ, words: " " })).toEqual({ ok: false, error: FIT_WORDS.errors.empty });
  });
});
