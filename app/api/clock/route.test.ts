import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { createAdminClient } from "@/lib/supabase/admin";
import { runMemoryClock } from "@/lib/memory/clock";
import { runCreditWatch } from "@/lib/memory/credit-watch";
import { claudeFetch, noteClaudeFailure, runClaudeCreditWatch, takeClaudeOrganizations, takeClaudeRefusals } from "@/lib/claude-credit";
import { APIError } from "@anthropic-ai/sdk";
import { runFirecrawlCreditWatch } from "@/lib/board-circulars/firecrawl-credit";
import { firecrawlPage } from "@/lib/board-circulars/firecrawl";
import { memoryCopy } from "@/lib/memory/operations";
import { runHabitsClock } from "@/lib/habits/clock";
import { runPatternsClock } from "@/lib/memory/patterns-clock";
import { runPatternTellingsClock } from "@/lib/memory/pattern-tellings-clock";
import { runLearnedClock } from "@/lib/staff-page/learned-clock";
import { runNoteLinesClock } from "@/lib/memory/note-lines-clock";
import { runDocumentsClock } from "@/lib/documents/clock";
import { runPlannerClock } from "@/lib/calendar/planner-clock";
import { runFeedbackPictureClock } from "@/lib/feedback/picture-clock";
import { runRahatClock } from "@/lib/agent/clock";
import { runRequestsClock } from "@/lib/requests/clock";
import { runRecheckClock } from "@/lib/recheck/clock";
import { runLeaversClock } from "@/lib/leaving/clock";
import { runHandOnClock } from "@/lib/staff-page/hand-on-clock";
import { runTransferClock } from "@/lib/leaving/transfer-clock";
import { runFormsClock } from "@/lib/parent/forms-clock";
import { runBoardClock } from "@/lib/board-circulars/watch";
import { runReaderClock } from "@/lib/board-circulars/reader";
import { runFeedbackClock } from "@/lib/feedback/clock";
import { runFileSortClock } from "@/lib/leaving/file-sort-clock";
import { runFileCopyClock } from "@/lib/file-copy/clock";

// The address the database calls each hour. What is tested is its contract:
// nothing runs without a long enough secret or with a wrong one, each run is a
// clock_runs row started before the work and finished after it, and the
// answer carries counts only. Memory's work itself is lib/memory/clock.test.ts,
// habits' is lib/habits/clock.test.ts, the Workspace's is
// lib/documents/clock.test.ts, Rahat's own records' is lib/agent/clock.test.ts,
// requests' is lib/requests/clock.test.ts, a leaver's files' is lib/leaving/clock.test.ts,
// the review of feedback's is lib/feedback/clock.test.ts, Rahat's sort of a
// leaver's files is lib/leaving/file-sort-clock.test.ts, the year planners'
// is lib/calendar/planner-clock.test.ts, the feedback pictures' is
// lib/feedback/picture-clock.test.ts.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/memory/operations", () => ({ memoryCopy: vi.fn(() => null) }));
vi.mock("@/lib/memory/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/memory/clock")>();
  return { ...actual, runMemoryClock: vi.fn() };
});
vi.mock("@/lib/memory/credit-watch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/memory/credit-watch")>();
  return { ...actual, runCreditWatch: vi.fn() };
});
vi.mock("@/lib/habits/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/habits/clock")>();
  return { ...actual, runHabitsClock: vi.fn() };
});
vi.mock("@/lib/memory/patterns-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/memory/patterns-clock")>();
  return { ...actual, runPatternsClock: vi.fn() };
});
vi.mock("@/lib/memory/pattern-tellings-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/memory/pattern-tellings-clock")>();
  return { ...actual, runPatternTellingsClock: vi.fn() };
});
vi.mock("@/lib/staff-page/learned-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/staff-page/learned-clock")>();
  return { ...actual, runLearnedClock: vi.fn() };
});
vi.mock("@/lib/memory/note-lines-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/memory/note-lines-clock")>();
  return { ...actual, runNoteLinesClock: vi.fn() };
});
vi.mock("@/lib/documents/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/documents/clock")>();
  return { ...actual, runDocumentsClock: vi.fn() };
});
vi.mock("@/lib/feedback/picture-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/feedback/picture-clock")>();
  return { ...actual, runFeedbackPictureClock: vi.fn() };
});
vi.mock("@/lib/calendar/planner-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/calendar/planner-clock")>();
  return { ...actual, runPlannerClock: vi.fn() };
});
vi.mock("@/lib/agent/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/agent/clock")>();
  return { ...actual, runRahatClock: vi.fn() };
});
vi.mock("@/lib/requests/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/requests/clock")>();
  return { ...actual, runRequestsClock: vi.fn() };
});
vi.mock("@/lib/board-circulars/reader", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/board-circulars/reader")>();
  return { ...actual, runReaderClock: vi.fn() };
});
vi.mock("@/lib/board-circulars/firecrawl-credit", async (original) => {
  const actual = await original<typeof import("@/lib/board-circulars/firecrawl-credit")>();
  return { ...actual, runFirecrawlCreditWatch: vi.fn() };
});
vi.mock("@/lib/claude-credit", async (original) => {
  const actual = await original<typeof import("@/lib/claude-credit")>();
  return { ...actual, runClaudeCreditWatch: vi.fn() };
});
vi.mock("@/lib/board-circulars/watch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/board-circulars/watch")>();
  return { ...actual, runBoardClock: vi.fn() };
});
vi.mock("@/lib/leaving/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/leaving/clock")>();
  return { ...actual, runLeaversClock: vi.fn() };
});
vi.mock("@/lib/staff-page/hand-on-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/staff-page/hand-on-clock")>();
  return { ...actual, runHandOnClock: vi.fn() };
});
vi.mock("@/lib/leaving/transfer-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/leaving/transfer-clock")>();
  return { ...actual, runTransferClock: vi.fn() };
});
vi.mock("@/lib/leaving/file-sort-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/leaving/file-sort-clock")>();
  return { ...actual, runFileSortClock: vi.fn() };
});
vi.mock("@/lib/parent/forms-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/parent/forms-clock")>();
  return { ...actual, runFormsClock: vi.fn() };
});
vi.mock("@/lib/file-copy/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/file-copy/clock")>();
  return { ...actual, runFileCopyClock: vi.fn() };
});
vi.mock("@/lib/documents/issuing", () => ({ fileServerPdf: vi.fn(), printIssue: vi.fn() }));
vi.mock("@/lib/recheck/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/recheck/clock")>();
  return { ...actual, runRecheckClock: vi.fn() };
});
vi.mock("@/lib/feedback/clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/feedback/clock")>();
  return { ...actual, runFeedbackClock: vi.fn() };
});

const SECRET = "a".repeat(40);
// The board's circulars run only when switched on; the suite runs them.
process.env.BOARD_CIRCULARS = "on";
const RUN_ID = "00000000-0000-4000-8000-000000000001";

const COUNTS = {
  leaversRemoved: 1,
  versionsRemoved: 4,
  leaversWaiting: 0,
  copiesSent: 2,
  copiesFailed: 0,
  outOfCredit: 0,
  copiesPutOff: 0,
  readsTried: 3,
  readsFailed: 0,
};

const HABITS = { nights: 12, people: 3, behind: 0, visitsDeleted: 40, leaversRemoved: 0, calls: 1, callsFailed: 0 };

/** An hour after every child has had today's check: one call that lists nobody. */
const PATTERNS = { children: 0, found: 0, failed: 0, calls: 1, callsFailed: 0, behind: false };
/** An hour with no line to tell a family and no question to withdraw. */
const TELLINGS = { withdrawn: 0, listed: 0, sent: 0, offered: 0, passed: 0, failed: 0, callsFailed: 0, listFailed: false, behind: false };
/** An hour after every member of staff has had today's check: one call that lists nobody. */
const LEARNED = { staff: 0, found: 0, failed: 0, calls: 1, callsFailed: 0, behind: false };

/** Rahat's lines while switched off: nothing read. */
// The second copy of uploaded files, off while its keys are not set (checklist #135).
const FILE_COPY_OFF = { skipped: true, copied: 0, waiting: 0, overdue: 0, vanished: 0, failed: 0, listFailed: false };
const NOTE_LINES_OFF = { read: 0, lines: 0, dropped: 0, failed: 0, unreadable: 0, listFailed: false, usd: 0 };

const DOCUMENTS = { purged: 2, erased: 5, waiting: 0, neverKept: 0, calls: 5, callsFailed: 0 };
/** An hour with no year planner read in: one call that claims nothing. */
const PLANNERS = { erased: 0, unrecorded: 0, waiting: 0, calls: 1, callsFailed: 0 };
/** An hour with no feedback picture past its last day: two calls that find nothing. */
const FEEDBACK_PICTURES = { erased: 0, unrecorded: 0, waiting: 0, calls: 2, callsFailed: 0 };

const RAHAT = { failed: false, chats_removed: 3, cards_expired: 1 };

const REQUESTS = {
  failed: false,
  upkeep: { closed_by_record: 1, expired: 2, moved: 0, freed: 0 },
  counters: {
    sent: 9,
    firstReplies: 6,
    firstReplyMinutesMedian: 42,
    firstReplyMinutes90th: 300,
    unanswered: 1,
    expired: 2,
    declined: { not_mine: 1, ask_office: 0, later_this_week: 0, cant_today: 0, other: 0 },
    reRoutes: 0,
    reusedAnswers: 0,
    notWhatAsked: 0,
  },
};

const BOARD = { outcome: "unchanged" as const, kept: 0, notFetched: 0 };
/** The reader's counts as the answer gives them; the run's record also keeps which circulars failed by their own fault. */
const BOARD_READING = { read: 0, failed: 0, waiting: 0, trouble: null };
const BOARD_READING_KEPT = { ...BOARD_READING, misses: {} as Record<string, "own"> };
const FIRECRAWL_CREDIT_IDLE = { checked: false, remaining: null, plan: null, periodEnds: null, refused: null, unreadable: null, dayUnread: false, emailed: null, emailFailed: false };
const CLAUDE_CREDIT_IDLE = { refused: { credit: 0, setup: 0 }, dayUnread: false, emailed: [], emailFailed: [] };

const RECHECK = { failed: false, counts: { schools: 1, raised: 0, withdrawn: 2, lapsed: 0, offered_back: 0 } };
const LEAVERS = { failed: false, passed: 1, moved: 0 };
const HAND_ONS_IDLE = { told: 0, copiesRemoved: 0, waiting: 0, failed: 0, listFailed: false };
const FILE_SORT = { listFailed: false, sorted: 2, notSure: 1, failed: 0, callsFailed: 0, waiting: 0, inputTokens: 3000, outputTokens: 200 };
/** As the run's record keeps it: with the files Claude's service failed on, which the answer leaves out. */
const FILE_SORT_KEPT = { ...FILE_SORT, down: ["d0000000-0000-4000-8000-000000000001:2"] };
const NO_FILES = { ...FILE_SORT, sorted: 0, notSure: 0, down: [] as string[] };
/** An hour with no family to ask before an official form. */
const FORMS = { failed: false, asked: 0 };
const TRANSFER = { issued: 2, failed: 0 };

const CREDIT_IDLE = { checked: false, balance: null, unreadable: null, dayUnread: false, emailed: [], emailFailed: false };

const FEEDBACK = { did: "nothing" as const, reason: null, pieces: 0, groups: 0, errors: 0 };

/** Wire clock_runs: insert().select().single() and update().eq(). */
function wireRuns(startError: { code: string; message: string } | null = null) {
  const single = vi.fn(async () => (startError ? { data: null, error: startError } : { data: { id: RUN_ID }, error: null }));
  const insert = vi.fn(() => ({ select: vi.fn(() => ({ single })) }));
  const eq = vi.fn(async () => ({ error: null }));
  const update = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ insert, update }));
  vi.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>);
  return { from, insert, update, eq };
}

function call(authorization?: string) {
  return POST(
    new Request("https://app.example/api/clock", {
      method: "POST",
      headers: authorization ? { authorization } : {},
      body: "{}",
    }),
  );
}

beforeEach(() => {
  vi.mocked(createAdminClient).mockReset();
  vi.mocked(runMemoryClock).mockReset().mockResolvedValue({ ...COUNTS });
  vi.mocked(runCreditWatch).mockReset().mockResolvedValue({ ...CREDIT_IDLE });
  takeClaudeRefusals();
  takeClaudeOrganizations();
  vi.mocked(runFirecrawlCreditWatch).mockReset().mockResolvedValue({ ...FIRECRAWL_CREDIT_IDLE });
  vi.mocked(runClaudeCreditWatch).mockReset().mockImplementation(async (_db, d) => ({ ...CLAUDE_CREDIT_IDLE, refused: d.refused, emailed: d.refused.credit > 0 ? ["credit" as const] : [] }));
  vi.mocked(runHabitsClock).mockReset().mockResolvedValue({ ...HABITS });
  vi.mocked(runPatternsClock).mockReset().mockResolvedValue({ ...PATTERNS });
  vi.mocked(runPatternTellingsClock).mockReset().mockResolvedValue({ ...TELLINGS });
  vi.mocked(runLearnedClock).mockReset().mockResolvedValue({ ...LEARNED });
  vi.mocked(runNoteLinesClock).mockReset().mockResolvedValue({ ...NOTE_LINES_OFF });
  vi.mocked(runDocumentsClock).mockReset().mockResolvedValue({ ...DOCUMENTS });
  vi.mocked(runPlannerClock).mockReset().mockResolvedValue({ ...PLANNERS });
  vi.mocked(runFeedbackPictureClock).mockReset().mockResolvedValue({ ...FEEDBACK_PICTURES });
  vi.mocked(runRahatClock).mockReset().mockResolvedValue({ ...RAHAT });
  vi.mocked(runRequestsClock).mockReset().mockResolvedValue({ ...REQUESTS });
  vi.mocked(runRecheckClock).mockReset().mockResolvedValue({ ...RECHECK });
  vi.mocked(runLeaversClock).mockReset().mockResolvedValue({ ...LEAVERS });
  vi.mocked(runHandOnClock).mockReset().mockResolvedValue({ ...HAND_ONS_IDLE });
  vi.mocked(runFormsClock).mockReset().mockResolvedValue({ ...FORMS });
  vi.mocked(runTransferClock).mockReset().mockResolvedValue({ ...TRANSFER });
  vi.mocked(runBoardClock).mockReset().mockResolvedValue({ ...BOARD });
  vi.mocked(runReaderClock).mockReset().mockResolvedValue({ ...BOARD_READING_KEPT });
  vi.mocked(runFeedbackClock).mockReset().mockResolvedValue({ ...FEEDBACK });
  vi.mocked(runFileSortClock).mockReset().mockResolvedValue({ ...FILE_SORT_KEPT });
  vi.mocked(runFileCopyClock).mockReset().mockResolvedValue({ ...FILE_COPY_OFF });
  vi.stubEnv("RAHAT_CLOCK_SECRET", SECRET);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/clock", () => {
  it("answers 503 and runs nothing while the secret is unset or too short", async () => {
    for (const value of ["", "short-secret"]) {
      vi.stubEnv("RAHAT_CLOCK_SECRET", value);
      const res = await call(`Bearer ${value}`);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, error: "unconfigured" });
    }
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(runMemoryClock).not.toHaveBeenCalled();
    expect(runHabitsClock).not.toHaveBeenCalled();
    expect(runDocumentsClock).not.toHaveBeenCalled();
  });

  it("answers 401 and runs nothing without the right bearer token", async () => {
    for (const header of [undefined, SECRET, `Bearer ${"b".repeat(40)}`, `Bearer ${SECRET}x`, `Basic ${SECRET}`]) {
      const res = await call(header);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ ok: false, error: "unauthorized" });
    }
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(runMemoryClock).not.toHaveBeenCalled();
    expect(runHabitsClock).not.toHaveBeenCalled();
  });

  it("starts a run, does memory's work then habits' then the Workspace's, finishes the run with its outcome and counts, and is never cached", async () => {
    const runs = wireRuns();

    const res = await call(`Bearer ${SECRET}`);

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, outcome: "ok", memory: COUNTS, credit: CREDIT_IDLE, habits: HABITS, patterns: PATTERNS, patternTellings: TELLINGS, learned: LEARNED, noteLines: NOTE_LINES_OFF, documents: DOCUMENTS, planners: PLANNERS, feedbackPictures: FEEDBACK_PICTURES, rahat: RAHAT, requests: REQUESTS, recheck: RECHECK, leavers: LEAVERS, handOns: HAND_ONS_IDLE, forms: FORMS, transfer: TRANSFER, board: BOARD, boardReading: BOARD_READING, feedback: FEEDBACK, fileSort: FILE_SORT, fileCopy: FILE_COPY_OFF, claudeCredit: CLAUDE_CREDIT_IDLE, firecrawlCredit: { checked: false, remaining: null, emailed: null } });
    expect(runs.from).toHaveBeenCalledWith("clock_runs");
    expect(runs.insert).toHaveBeenCalledWith({ summary: {} });
    expect(runMemoryClock).toHaveBeenCalledWith(expect.anything(), null);
    // Habits may not start a call later than two and a half minutes into the run.
    const stopBy = vi.mocked(runHabitsClock).mock.calls[0]![1]!.stopBy!;
    expect(stopBy - Date.now()).toBeGreaterThan(149_000);
    expect(stopBy - Date.now()).toBeLessThanOrEqual(150_000);
    // The Workspace's calls start only before the same moment.
    expect(vi.mocked(runDocumentsClock).mock.calls[0]![1]!.stopBy).toBe(stopBy);
    expect(runs.update).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "ok", summary: { memory: COUNTS, credit: CREDIT_IDLE, habits: HABITS, patterns: PATTERNS, patternTellings: TELLINGS, learned: LEARNED, noteLines: NOTE_LINES_OFF, documents: DOCUMENTS, planners: PLANNERS, feedbackPictures: FEEDBACK_PICTURES, rahat: RAHAT, requests: REQUESTS, recheck: RECHECK, leavers: LEAVERS, handOns: HAND_ONS_IDLE, forms: FORMS, transfer: TRANSFER, board: BOARD, boardReading: BOARD_READING_KEPT, feedback: FEEDBACK, fileSort: FILE_SORT_KEPT, fileCopy: FILE_COPY_OFF, claudeCredit: CLAUDE_CREDIT_IDLE, claudeOrganizations: [], firecrawlCredit: FIRECRAWL_CREDIT_IDLE }, finished_at: expect.any(String) }),
    );
    expect(runs.eq).toHaveBeenCalledWith("id", RUN_ID);
    // The run's start is recorded before the work begins.
    expect(runs.insert.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runMemoryClock).mock.invocationCallOrder[0]);
    // Memory's work comes first, and habits' is not left out when memory's is done.
    expect(vi.mocked(runMemoryClock).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(runHabitsClock).mock.invocationCallOrder[0],
    );
    expect(vi.mocked(runHabitsClock).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(runDocumentsClock).mock.invocationCallOrder[0],
    );
  });

  it("warns about Supermemory's credit right after memory's work, with the refusals memory counted, and counts the warning only in an hour it did something", async () => {
    vi.mocked(runMemoryClock).mockResolvedValue({ ...COUNTS, outOfCredit: 2 });
    wireRuns();
    let res = await call(`Bearer ${SECRET}`);
    expect((await res.json()).outcome).toBe("partial");
    const deps = vi.mocked(runCreditWatch).mock.calls[0]![1];
    expect(deps.outOfCredit).toBe(2);
    expect(vi.mocked(runMemoryClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runCreditWatch).mock.invocationCallOrder[0]);
    expect(vi.mocked(runCreditWatch).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runHabitsClock).mock.invocationCallOrder[0]);

    // An idle hour leaves the warning out of the run's word; a balance that could not be read makes the run partial.
    vi.mocked(runMemoryClock).mockResolvedValue({ ...COUNTS });
    vi.mocked(runCreditWatch).mockResolvedValue({ ...CREDIT_IDLE, checked: true, unreadable: "403" });
    wireRuns();
    res = await call(`Bearer ${SECRET}`);
    expect((await res.json()).outcome).toBe("partial");
    vi.mocked(runCreditWatch).mockResolvedValue({ ...CREDIT_IDLE, checked: true, balance: 400 });
    wireRuns();
    res = await call(`Bearer ${SECRET}`);
    expect((await res.json()).outcome).toBe("ok");
  });

  it("saves what the credit warning emailed into the run's record before the later parts run, so a run that dies later does not email it again next hour", async () => {
    const emailed = { ...CREDIT_IDLE, emailed: ["ran_out" as const] };
    vi.mocked(runCreditWatch).mockResolvedValue(emailed);
    const runs = wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(runs.update).toHaveBeenNthCalledWith(1, { summary: { credit: emailed } });
    expect(runs.update.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runHabitsClock).mock.invocationCallOrder[0]);

    // An idle hour adds no early write.
    vi.mocked(runCreditWatch).mockResolvedValue({ ...CREDIT_IDLE });
    const idle = wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(idle.update).toHaveBeenCalledTimes(1);
  });

  it("keeps which Anthropic account answered in the run's record and hands it to the warning, and leaves it out of the answer", async () => {
    const runs = wireRuns();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { headers: { "anthropic-organization-id": "org-1234" } })));
    try {
      vi.mocked(runReaderClock).mockImplementationOnce(async () => (await claudeFetch("https://api.anthropic.com/v1/messages"), { ...BOARD_READING_KEPT }));
      const res = await call(`Bearer ${SECRET}`);
      expect(await res.text()).not.toContain("org-1234");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(vi.mocked(runClaudeCreditWatch).mock.calls[0]![1].organizations).toEqual(["org-1234"]);
    expect(runs.update).toHaveBeenLastCalledWith(expect.objectContaining({ summary: expect.objectContaining({ claudeOrganizations: ["org-1234"] }) }));
  });

  it("warns about the credit for checking CBSE's page right after that check, with what refused it, and never while the circulars are switched off", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "fc-test");
    try {
      const runs = wireRuns();
      vi.mocked(runBoardClock).mockImplementationOnce(async () => {
        await firecrawlPage({ FIRECRAWL_API_KEY: "fc-test" }, async () => new Response(JSON.stringify({ error: "Insufficient credits" }), { status: 402 }))();
        return { outcome: "failed", kept: 0, notFetched: 0 };
      });
      vi.mocked(runFirecrawlCreditWatch).mockResolvedValueOnce({ ...FIRECRAWL_CREDIT_IDLE, checked: true, remaining: 1000, refused: { kind: "ran_out", what: "page", said: "Insufficient credits" }, emailed: "ran_out" });
      const answer = await (await call(`Bearer ${SECRET}`)).json();
      expect(vi.mocked(runFirecrawlCreditWatch).mock.calls[0]![1]).toMatchObject({ key: "fc-test", refusal: { kind: "ran_out", what: "page", said: "Insufficient credits" } });
      // Firecrawl's own words stay in the run's record.
      expect(answer.firecrawlCredit).toEqual({ checked: true, remaining: 1000, emailed: "ran_out" });
      expect(runs.update).toHaveBeenLastCalledWith(expect.objectContaining({ summary: expect.objectContaining({ firecrawlCredit: expect.objectContaining({ refused: { kind: "ran_out", what: "page", said: "Insufficient credits" } }) }) }));

      // Saved at once, so a run that dies in a later part neither loses the refusal nor emails it again.
      expect(runs.update).toHaveBeenNthCalledWith(1, { summary: { credit: CREDIT_IDLE, firecrawlCredit: expect.objectContaining({ emailed: "ran_out" }) } });
      expect(runs.update.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runReaderClock).mock.invocationCallOrder[0]);

      wireRuns();
      vi.stubEnv("BOARD_CIRCULARS", "");
      await call(`Bearer ${SECRET}`);
      expect(vi.mocked(runFirecrawlCreditWatch).mock.calls[1]![1]).toMatchObject({ key: null, refusal: null });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("tells the team when Claude refused a call for want of credit in any of the clock's parts, after the last of them, and before the function is stopped", async () => {
    const noCredit = () => noteClaudeFailure(APIError.generate(402, { type: "error", error: { type: "billing_error", message: "no credit" } }, undefined, new Headers()));
    // A refusal the last part met counts too.
    vi.mocked(runFileSortClock).mockImplementationOnce(async () => (noCredit(), { ...FILE_SORT_KEPT }));
    vi.mocked(runReaderClock).mockImplementationOnce(async () => (noCredit(), { ...BOARD_READING_KEPT, failed: 1, trouble: "credit" }));
    const runs = wireRuns();
    const before = Date.now();
    const res = await call(`Bearer ${SECRET}`);
    const deps = vi.mocked(runClaudeCreditWatch).mock.calls[0]![1];
    expect(deps.refused).toEqual({ credit: 2, setup: 0 });
    expect(deps.endBy).toBeLessThan(before + 180_000);
    expect(await res.json()).toMatchObject({ outcome: "partial", claudeCredit: { refused: { credit: 2, setup: 0 }, emailed: ["credit"] } });
    expect(runs.update).toHaveBeenLastCalledWith(expect.objectContaining({ summary: expect.objectContaining({ claudeCredit: { ...CLAUDE_CREDIT_IDLE, refused: { credit: 2, setup: 0 }, emailed: ["credit"] } }) }));

    // The next hour counts from nothing, and an idle warning stays out of the run's word.
    wireRuns();
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ outcome: "ok", claudeCredit: { refused: { credit: 0, setup: 0 } } });
    // An email that did not go makes the run partial.
    vi.mocked(runClaudeCreditWatch).mockResolvedValueOnce({ refused: { credit: 0, setup: 1 }, dayUnread: false, emailed: [], emailFailed: ["setup"] });
    wireRuns();
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ outcome: "partial" });
  });

  it("saves which circulars failed by their own fault before the later parts run, so a run that dies later still counts the try, and leaves their ids out of the answer", async () => {
    vi.stubEnv("BOARD_CIRCULARS", "on");
    const reading = { ...BOARD_READING_KEPT, failed: 1, misses: { "11111111-1111-4111-8111-111111111111": "own" as const } };
    vi.mocked(runReaderClock).mockResolvedValueOnce(reading);
    const runs = wireRuns();
    const res = await call(`Bearer ${SECRET}`);
    expect(runs.update).toHaveBeenNthCalledWith(1, { summary: { credit: CREDIT_IDLE, boardReading: reading } });
    expect(runs.update.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runFeedbackClock).mock.invocationCallOrder[0]);
    expect(await res.text()).not.toContain("11111111");
  });

  it("calls a run partial when memory's part was partial, or failed while habits' did its work", async () => {
    wireRuns();
    vi.mocked(runMemoryClock).mockResolvedValueOnce({ ...COUNTS, copiesFailed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runMemoryClock).mockResolvedValueOnce({ ...COUNTS, readsFailed: 3 });
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, outcome: "partial" });
  });

  it("runs the nightly checks for children's memory pages after habits', before the same moment, and counts them only in an hour they had children", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runHabitsClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runPatternsClock).mock.invocationCallOrder[0]);
    expect(vi.mocked(runPatternsClock).mock.calls[0]![1]!.stopBy).toBe(vi.mocked(runHabitsClock).mock.calls[0]![1]!.stopBy);

    vi.mocked(runPatternsClock).mockResolvedValueOnce({ ...PATTERNS, children: 40, failed: 2 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runPatternsClock).mockResolvedValueOnce({ ...PATTERNS, children: 200, found: 7, calls: 2, behind: true });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runPatternsClock).mockResolvedValueOnce({ ...PATTERNS, children: 120, found: 3, calls: 2 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok" });

    // Out of time before the first child, with children listed: not an idle hour.
    vi.mocked(runPatternsClock).mockResolvedValueOnce({ ...PATTERNS, behind: true });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });
    vi.mocked(runPatternsClock).mockResolvedValueOnce({ ...PATTERNS, calls: 0, behind: true });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });
  });

  it("asks families to check a child's details before an official form every hour, and counts it only in an hour it asked somebody or could not", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(runFormsClock).toHaveBeenCalledTimes(1);

    vi.mocked(runFormsClock).mockResolvedValueOnce({ failed: false, asked: 214 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", forms: { asked: 214 } });

    vi.mocked(runFormsClock).mockResolvedValueOnce({ failed: true, asked: 0 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", forms: { failed: true } });
  });

  it("tells families what the nightly checks found right after them, before the same moment, and counts it only in an hour it had lines", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runPatternsClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runPatternTellingsClock).mock.invocationCallOrder[0]);
    expect(vi.mocked(runPatternTellingsClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runLearnedClock).mock.invocationCallOrder[0]);
    expect(vi.mocked(runPatternTellingsClock).mock.calls[0]![1]!.stopBy).toBe(vi.mocked(runPatternsClock).mock.calls[0]![1]!.stopBy);

    vi.mocked(runPatternTellingsClock).mockResolvedValueOnce({ ...TELLINGS, listed: 3, sent: 2, offered: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", patternTellings: { sent: 2, offered: 1 } });

    vi.mocked(runPatternTellingsClock).mockResolvedValueOnce({ ...TELLINGS, listed: 2, sent: 1, failed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runPatternTellingsClock).mockResolvedValueOnce({ ...TELLINGS, callsFailed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runPatternTellingsClock).mockResolvedValueOnce({ ...TELLINGS, callsFailed: 1, listFailed: true });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ outcome: "partial" });
  });

  it("reads no note with a model while Rahat's lines are switched off, and reads them after the nightly checks once switched on", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(runNoteLinesClock).not.toHaveBeenCalled();

    vi.stubEnv("MEMORY_NOTE_LINES", "on");
    try {
      vi.mocked(runNoteLinesClock).mockResolvedValueOnce({ ...NOTE_LINES_OFF, read: 3, failed: 1 });
      expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", noteLines: { read: 3, failed: 1 } });
      expect(vi.mocked(runPatternsClock).mock.invocationCallOrder.at(-1)).toBeLessThan(vi.mocked(runNoteLinesClock).mock.invocationCallOrder[0]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("calls a run partial when habits' part failed or left someone behind, and failed with a 500 only when every part failed", async () => {
    wireRuns();
    vi.mocked(runHabitsClock).mockResolvedValueOnce({ ...HABITS, nights: 0, callsFailed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runHabitsClock).mockResolvedValueOnce({ ...HABITS, behind: 4 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runMemoryClock).mockResolvedValueOnce({ ...COUNTS, readsFailed: 3 });
    vi.mocked(runHabitsClock).mockResolvedValueOnce({ ...HABITS, nights: 0, callsFailed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runMemoryClock).mockResolvedValueOnce({ ...COUNTS, readsFailed: 3 });
    vi.mocked(runHabitsClock).mockResolvedValueOnce({ ...HABITS, nights: 0, callsFailed: 1 });
    vi.mocked(runDocumentsClock).mockResolvedValueOnce({ ...DOCUMENTS, purged: 0, erased: 0, callsFailed: 1 });
    vi.mocked(runRahatClock).mockResolvedValueOnce({ failed: true });
    vi.mocked(runRequestsClock).mockResolvedValueOnce({ failed: true, upkeep: null, counters: null });
    vi.mocked(runRecheckClock).mockResolvedValueOnce({ failed: true, counts: null });
    vi.mocked(runLeaversClock).mockResolvedValueOnce({ failed: true, passed: 0, moved: 0 });
    vi.mocked(runFormsClock).mockResolvedValueOnce({ failed: true, asked: 0 });
    vi.mocked(runTransferClock).mockResolvedValueOnce({ issued: 0, failed: 1 });
    vi.mocked(runBoardClock).mockResolvedValueOnce({ outcome: "failed", kept: 0, notFetched: 0 });
    vi.mocked(runReaderClock).mockResolvedValueOnce({ ...BOARD_READING_KEPT, read: 0, failed: 1, waiting: 0 });
    vi.mocked(runFeedbackClock).mockResolvedValueOnce({ ...FEEDBACK, errors: 1 });
    vi.mocked(runFileSortClock).mockResolvedValueOnce({ ...NO_FILES, listFailed: true });
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false, outcome: "failed" });
  });

  it("leaves the circulars out of the run's word when they did not run, so every other part failing is still a 500", async () => {
    const failAllButCirculars = () => {
      vi.mocked(runMemoryClock).mockResolvedValueOnce({ ...COUNTS, readsFailed: 3 });
      vi.mocked(runHabitsClock).mockResolvedValueOnce({ ...HABITS, nights: 0, callsFailed: 1 });
      vi.mocked(runDocumentsClock).mockResolvedValueOnce({ ...DOCUMENTS, purged: 0, erased: 0, callsFailed: 1 });
      vi.mocked(runRahatClock).mockResolvedValueOnce({ failed: true });
      vi.mocked(runRequestsClock).mockResolvedValueOnce({ failed: true, upkeep: null, counters: null });
      vi.mocked(runRecheckClock).mockResolvedValueOnce({ failed: true, counts: null });
    vi.mocked(runLeaversClock).mockResolvedValueOnce({ failed: true, passed: 0, moved: 0 });
    vi.mocked(runTransferClock).mockResolvedValueOnce({ issued: 0, failed: 1 });
    vi.mocked(runFileSortClock).mockResolvedValueOnce({ ...NO_FILES });
    };
    wireRuns();
    // Switched off: neither part runs.
    process.env.BOARD_CIRCULARS = "";
    try {
      failAllButCirculars();
      const off = await call(`Bearer ${SECRET}`);
      expect(off.status).toBe(500);
      expect(await off.json()).toMatchObject({ ok: false, outcome: "failed", board: { outcome: "skipped" } });
    } finally {
      process.env.BOARD_CIRCULARS = "on";
    }
    // Switched on, but skipped for the day with nothing to read.
    failAllButCirculars();
    vi.mocked(runBoardClock).mockResolvedValueOnce({ outcome: "skipped", kept: 0, notFetched: 0 });
    vi.mocked(runReaderClock).mockResolvedValueOnce({ ...BOARD_READING_KEPT, read: 0, failed: 0, waiting: 0 });
    const idle = await call(`Bearer ${SECRET}`);
    expect(idle.status).toBe(500);
    expect(await idle.json()).toMatchObject({ ok: false, outcome: "failed" });
  });

  it("leaves the review of feedback out of the run's word in an hour it had nothing to do, so every other part failing is still a 500", async () => {
    const idleHours = [
      { ...FEEDBACK, did: "nothing" as const },
      { ...FEEDBACK, did: "skipped" as const, reason: "no_time" },
      { ...FEEDBACK, did: "running" as const },
    ];
    for (const idle of idleHours) {
      wireRuns();
      vi.mocked(runMemoryClock).mockResolvedValueOnce({ ...COUNTS, readsFailed: 3 });
      vi.mocked(runHabitsClock).mockResolvedValueOnce({ ...HABITS, nights: 0, callsFailed: 1 });
      vi.mocked(runDocumentsClock).mockResolvedValueOnce({ ...DOCUMENTS, purged: 0, erased: 0, callsFailed: 1 });
      vi.mocked(runRahatClock).mockResolvedValueOnce({ failed: true });
      vi.mocked(runRequestsClock).mockResolvedValueOnce({ failed: true, upkeep: null, counters: null });
      vi.mocked(runRecheckClock).mockResolvedValueOnce({ failed: true, counts: null });
      vi.mocked(runLeaversClock).mockResolvedValueOnce({ failed: true, passed: 0, moved: 0 });
      vi.mocked(runTransferClock).mockResolvedValueOnce({ issued: 0, failed: 1 });
      vi.mocked(runBoardClock).mockResolvedValueOnce({ outcome: "failed", kept: 0, notFetched: 0 });
      vi.mocked(runReaderClock).mockResolvedValueOnce({ ...BOARD_READING_KEPT, read: 0, failed: 1, waiting: 0 });
      vi.mocked(runFeedbackClock).mockResolvedValueOnce(idle);
      vi.mocked(runFileSortClock).mockResolvedValueOnce({ ...NO_FILES });
      const res = await call(`Bearer ${SECRET}`);
      expect(res.status).toBe(500);
      expect(await res.json()).toMatchObject({ ok: false, outcome: "failed", feedback: { did: idle.did } });
    }
  });

  it("calls a run partial when Rahat's own records' upkeep failed, and still runs it after the rest", async () => {
    wireRuns();
    vi.mocked(runRahatClock).mockResolvedValueOnce({ failed: true });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", rahat: { failed: true } });
    expect(runRahatClock).toHaveBeenCalledTimes(1);
  });

  it("runs requests' upkeep after Rahat's own records, and calls a run partial when it failed or only its counters did", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runRahatClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runRequestsClock).mock.invocationCallOrder[0]);

    vi.mocked(runRequestsClock).mockResolvedValueOnce({ failed: true, upkeep: null, counters: REQUESTS.counters });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", requests: { failed: true } });

    vi.mocked(runRequestsClock).mockResolvedValueOnce({ ...REQUESTS, counters: null });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", requests: { counters: null } });
  });

  it("runs the nightly checks for staff pages after habits', and calls a run partial when a person's lines were refused or people were left for the next hour", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runHabitsClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runLearnedClock).mock.invocationCallOrder[0]);
    expect(vi.mocked(runLearnedClock).mock.calls[0][1]).toEqual({ stopBy: expect.any(Number) });

    vi.mocked(runLearnedClock).mockResolvedValueOnce({ ...LEARNED, staff: 4, failed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", learned: { failed: 1 } });
    vi.mocked(runLearnedClock).mockResolvedValueOnce({ ...LEARNED, staff: 100, behind: true });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", learned: { behind: true } });
  });

  it("re-checks covers after requests' upkeep, and calls a run partial when that failed", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runRequestsClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runRecheckClock).mock.invocationCallOrder[0]);

    vi.mocked(runRecheckClock).mockResolvedValueOnce({ failed: true, counts: null });
    vi.mocked(runLeaversClock).mockResolvedValueOnce({ failed: true, passed: 0, moved: 0 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", recheck: { failed: true } });
  });

  it("does the review of feedback's step last, before the same moment, and calls a run partial when a call of it failed", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runRecheckClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runFeedbackClock).mock.invocationCallOrder[0]);
    expect(vi.mocked(runFeedbackClock).mock.calls[0]![1]!.stopBy).toBe(vi.mocked(runHabitsClock).mock.calls[0]![1]!.stopBy);

    vi.mocked(runFeedbackClock).mockResolvedValueOnce({ ...FEEDBACK, errors: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", feedback: { errors: 1 } });
  });

  it("issues leaving children's progress records and cover pages after a leaver's files, and calls a run partial when that failed", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runLeaversClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runTransferClock).mock.invocationCallOrder[0]);

    vi.mocked(runTransferClock).mockResolvedValueOnce({ issued: 0, failed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", transfer: { failed: 1 } });
  });

  it("sorts leavers' working files last, before the same moment to stop, and waits for no sort past ten seconds before the function is stopped", async () => {
    wireRuns();
    const before = Date.now();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runFeedbackClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runFileSortClock).mock.invocationCallOrder[0]);
    const deps = vi.mocked(runFileSortClock).mock.calls[0]![1]!;
    expect(deps.stopBy).toBe(vi.mocked(runHabitsClock).mock.calls[0]![1]!.stopBy);
    expect(deps.endBy - before).toBeGreaterThanOrEqual(170_000 - 1_000);
    expect(deps.endBy - deps.stopBy).toBe(20_000);
  });

  it("does the steps of hand-overs of an admin account nobody finished, before the moment to stop, and counts them only in an hour that had one", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    const deps = vi.mocked(runHandOnClock).mock.calls[0]![1]!;
    expect(deps.stopBy).toBe(vi.mocked(runHabitsClock).mock.calls[0]![1]!.stopBy);
    // A note that did not go makes the run partial; an idle hour, as above, leaves it ok.
    vi.mocked(runHandOnClock).mockResolvedValueOnce({ ...HAND_ONS_IDLE, told: 1, failed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", handOns: { told: 1, failed: 1 } });
    vi.mocked(runHandOnClock).mockResolvedValueOnce({ ...HAND_ONS_IDLE, told: 2 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", handOns: { told: 2 } });
  });

  it("calls a run partial when a file could not be copied to the second copy, and leaves the copy out while it is off", async () => {
    wireRuns();
    vi.mocked(runFileCopyClock).mockResolvedValueOnce({ ...FILE_COPY_OFF, skipped: false, copied: 3, failed: 1, waiting: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", fileCopy: { copied: 3, failed: 1 } });
    // Off, it is not a part of the run: it cannot turn a good run partial.
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", fileCopy: { skipped: true } });
  });

  it("runs the second copy before the sort of leavers' files and the note lines, which make model calls", async () => {
    wireRuns();
    await call(`Bearer ${SECRET}`);
    expect(vi.mocked(runFileCopyClock).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runFileSortClock).mock.invocationCallOrder[0]);
    expect(vi.mocked(runFileCopyClock).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(runFeedbackClock).mock.invocationCallOrder[0]);
  });

  it("calls a run partial when the sort's answers could not be kept or its list could not be read", async () => {
    wireRuns();
    vi.mocked(runFileSortClock).mockResolvedValueOnce({ ...FILE_SORT_KEPT, failed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", fileSort: { failed: 1 } });

    vi.mocked(runFileSortClock).mockResolvedValueOnce({ ...NO_FILES, listFailed: true });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", fileSort: { listFailed: true } });
    // Every call to Claude failing is the sort's part failing, not an idle hour.
    vi.mocked(runFileSortClock).mockResolvedValueOnce({ ...NO_FILES, callsFailed: 3 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial", fileSort: { callsFailed: 3 } });
  });

  it("leaves the sort out of the run's word in an hour with no files to sort, so every other part failing is still a 500", async () => {
    wireRuns();
    vi.mocked(runMemoryClock).mockResolvedValueOnce({ ...COUNTS, readsFailed: 3 });
    vi.mocked(runHabitsClock).mockResolvedValueOnce({ ...HABITS, nights: 0, callsFailed: 1 });
    vi.mocked(runDocumentsClock).mockResolvedValueOnce({ ...DOCUMENTS, purged: 0, erased: 0, callsFailed: 1 });
    vi.mocked(runRahatClock).mockResolvedValueOnce({ failed: true });
    vi.mocked(runRequestsClock).mockResolvedValueOnce({ failed: true, upkeep: null, counters: null });
    vi.mocked(runRecheckClock).mockResolvedValueOnce({ failed: true, counts: null });
    vi.mocked(runLeaversClock).mockResolvedValueOnce({ failed: true, passed: 0, moved: 0 });
    vi.mocked(runTransferClock).mockResolvedValueOnce({ issued: 0, failed: 1 });
    vi.mocked(runBoardClock).mockResolvedValueOnce({ outcome: "failed", kept: 0, notFetched: 0 });
    vi.mocked(runReaderClock).mockResolvedValueOnce({ ...BOARD_READING_KEPT, read: 0, failed: 1, waiting: 0 });
    vi.mocked(runFeedbackClock).mockResolvedValueOnce({ ...FEEDBACK, errors: 1 });
    vi.mocked(runFileSortClock).mockResolvedValueOnce({ ...NO_FILES, waiting: 0 });
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false, outcome: "failed", fileSort: { sorted: 0 } });
  });

  it("calls a run partial when the Workspace's part failed or left uploads for the next hour", async () => {
    wireRuns();
    vi.mocked(runDocumentsClock).mockResolvedValueOnce({ ...DOCUMENTS, purged: 0, erased: 0, callsFailed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runDocumentsClock).mockResolvedValueOnce({ ...DOCUMENTS, waiting: 3 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });
  });

  it("counts the feedback pictures' part only in an hour it had any: an idle hour stays ok, a failed or unfinished erase makes the run partial", async () => {
    wireRuns();
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", feedbackPictures: FEEDBACK_PICTURES });
    // They start no call later than the Workspace's.
    expect(vi.mocked(runFeedbackPictureClock).mock.calls[0]![1]!.stopBy).toBe(vi.mocked(runDocumentsClock).mock.calls[0]![1]!.stopBy);
    vi.mocked(runFeedbackPictureClock).mockResolvedValueOnce({ erased: 2, unrecorded: 1, waiting: 0, calls: 5, callsFailed: 0 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", feedbackPictures: { erased: 2 } });
    vi.mocked(runFeedbackPictureClock).mockResolvedValueOnce({ erased: 0, unrecorded: 0, waiting: 3, calls: 3, callsFailed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });
  });

  it("counts the year planners' part only in an hour it had pages: an idle hour stays ok, a failed or unfinished erase makes the run partial", async () => {
    wireRuns();
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", planners: PLANNERS });
    // The planners start no call later than the Workspace's.
    expect(vi.mocked(runPlannerClock).mock.calls[0]![1]!.stopBy).toBe(vi.mocked(runDocumentsClock).mock.calls[0]![1]!.stopBy);

    vi.mocked(runPlannerClock).mockResolvedValueOnce({ erased: 2, unrecorded: 0, waiting: 0, calls: 4, callsFailed: 0 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", planners: { erased: 2 } });

    // An hour that only removed pages never recorded still counts as an hour with pages.
    vi.mocked(runPlannerClock).mockResolvedValueOnce({ erased: 0, unrecorded: 2, waiting: 0, calls: 3, callsFailed: 0 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "ok", planners: { unrecorded: 2 } });

    vi.mocked(runPlannerClock).mockResolvedValueOnce({ erased: 0, unrecorded: 0, waiting: 3, calls: 2, callsFailed: 1 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });

    vi.mocked(runPlannerClock).mockResolvedValueOnce({ erased: 1, unrecorded: 0, waiting: 2, calls: 5, callsFailed: 0 });
    expect(await (await call(`Bearer ${SECRET}`)).json()).toMatchObject({ ok: true, outcome: "partial" });
  });

  it("still does the work when the run's start could not be recorded", async () => {
    const runs = wireRuns({ code: "42501", message: "permission denied for table clock_runs" });

    const res = await call(`Bearer ${SECRET}`);

    expect(res.status).toBe(200);
    expect(runMemoryClock).toHaveBeenCalled();
    expect(runHabitsClock).toHaveBeenCalled();
    expect(runDocumentsClock).toHaveBeenCalled();
    expect(runs.update).not.toHaveBeenCalled();
  });

  it("answers 503 without the service-role key, and never says why in the body", async () => {
    vi.mocked(createAdminClient).mockImplementation(() => {
      throw new Error("SUPABASE_SECRET_KEY is not set. Admin operations are unavailable.");
    });

    const res = await call(`Bearer ${SECRET}`);

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "unconfigured" });
    expect(runMemoryClock).not.toHaveBeenCalled();
  });

  it("passes Rahat's copy when there is one", async () => {
    wireRuns();
    const copy = { send: vi.fn() };
    vi.mocked(memoryCopy).mockReturnValueOnce(copy as unknown as ReturnType<typeof memoryCopy>);

    await call(`Bearer ${SECRET}`);

    expect(runMemoryClock).toHaveBeenCalledWith(expect.anything(), copy);
  });
});
