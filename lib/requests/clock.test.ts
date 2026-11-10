import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { COUNTER_DAYS, readRequestCounters, requestsOutcome, runRequestsClock } from "./clock";

/**
 * Requests on Rahat's clock, with the database mocked: the upkeep's counts
 * kept, the counters read over the last 30 days and kept to counts and
 * minutes, and nothing thrown when either part fails. What the upkeep closes,
 * expires and moves is the database's, proven in the tenant-isolation suite.
 */

const NOW = new Date("2026-11-09T12:00:00Z");
const SINCE = new Date(NOW.getTime() - COUNTER_DAYS * 86_400_000).toISOString();

/** The value a chain filtered `column` on, or undefined. */
const filtered = (chain: CallRecord[], method: string, column: string) => chain.find((c) => c.method === method && c.args[0] === column)?.args[1];

/** Answers each counted read by what it filtered on. */
const requestsCounts = (chain: CallRecord[]) => {
  const state = filtered(chain, "eq", "state");
  if (state === "declined") return { count: filtered(chain, "eq", "decline_reason") === "not_mine" ? 2 : 0 };
  if (state === "expired") return { count: filtered(chain, "is", "request_recipients.first_reply_at") === null ? 1 : 3 };
  return { count: 12 };
};

const RESPONSES: MockResponses = {
  "rpc.requests_upkeep": { data: { closed_by_record: 1, expired: 3, moved: 1, freed: 0 } },
  "requests.select": requestsCounts,
  "request_recipients.select": (chain) =>
    chain.some((c) => c.method === "range")
      ? {
          data: [
            { reached_at: "2026-11-09T10:00:00Z", first_reply_at: "2026-11-09T10:30:00Z" },
            { reached_at: "2026-11-09T09:00:00Z", first_reply_at: "2026-11-09T09:10:00Z" },
            { reached_at: "2026-11-08T09:00:00Z", first_reply_at: "2026-11-08T13:00:00Z" },
          ],
        }
      : { count: 3 },
  "request_messages.select": { count: 1 },
  "request_standing_answers.select": { data: [{ reuse_count: 4, not_what_asked_count: 1 }, { reuse_count: 2, not_what_asked_count: 0 }] },
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the counters", () => {
  it("counts the last 30 days: sent, first replies and their minutes, unanswered apart from expired, declines by reason, moves and reused answers", async () => {
    const db = createMockSupabase({ user: null, responses: RESPONSES });
    expect(await readRequestCounters(db as never, NOW)).toEqual({
      sent: 12,
      firstReplies: 3,
      firstReplyMinutesMedian: 30,
      firstReplyMinutes90th: 240,
      unanswered: 1,
      expired: 3,
      declined: { not_mine: 2, ask_office: 0, later_this_week: 0, cant_today: 0, other: 0 },
      reRoutes: 1,
      reusedAnswers: 6,
      notWhatAsked: 1,
    });
    // Every read looks back from the same moment.
    for (const c of db.calls.filter((c) => c.method === "gte")) expect(c.args[1]).toBe(SINCE);
    // Unanswered: expired with no reply from the person it was with when it closed.
    expect(db.callsFor("requests")).toContainEqual(expect.objectContaining({ method: "eq", args: ["request_recipients.current", true] }));
    // Moves are Rahat's own "moved" lines.
    expect(db.callsFor("request_messages")).toContainEqual(expect.objectContaining({ method: "eq", args: ["line", "moved"] }));
  });

  it("says nothing of reply times when nobody replied", async () => {
    const db = createMockSupabase({ user: null, responses: { ...RESPONSES, "request_recipients.select": (chain) => (chain.some((c) => c.method === "range") ? { data: [] } : { count: 0 }) } });
    expect(await readRequestCounters(db as never, NOW)).toMatchObject({ firstReplies: 0, firstReplyMinutesMedian: null, firstReplyMinutes90th: null });
  });

  it("throws on a failed read, so a half-read set is never kept", async () => {
    const db = createMockSupabase({ user: null, responses: { ...RESPONSES, "request_messages.select": { error: { code: "42501", message: "permission denied" } } } });
    await expect(readRequestCounters(db as never, NOW)).rejects.toThrow(/re-routes: 42501 permission denied/);
  });
});

describe("the hour's run", () => {
  it("keeps the upkeep's counts and the counters", async () => {
    const db = createMockSupabase({ user: null, responses: RESPONSES });
    const run = await runRequestsClock(db as never, NOW);
    expect(run).toMatchObject({ failed: false, upkeep: { closed_by_record: 1, expired: 3, moved: 1, freed: 0 }, counters: { sent: 12 } });
    expect(requestsOutcome(run)).toBe("ok");
  });

  it("still counts when the upkeep failed, and calls that failed", async () => {
    const db = createMockSupabase({ user: null, responses: { ...RESPONSES, "rpc.requests_upkeep": { data: null, error: { code: "XX000", message: "boom" } } } });
    const run = await runRequestsClock(db as never, NOW);
    expect(run).toMatchObject({ failed: true, upkeep: null, counters: { sent: 12 } });
    expect(requestsOutcome(run)).toBe("failed");
  });

  it("calls a run whose counters failed partial, and logs which read failed", async () => {
    const db = createMockSupabase({ user: null, responses: { ...RESPONSES, "requests.select": { error: { code: "57014", message: "canceling statement" } } } });
    const run = await runRequestsClock(db as never, NOW);
    expect(run).toMatchObject({ failed: false, counters: null });
    expect(requestsOutcome(run)).toBe("partial");
    expect(console.error).toHaveBeenCalledWith("[clock] requests counters failed:", expect.stringMatching(/57014/));
  });
});
