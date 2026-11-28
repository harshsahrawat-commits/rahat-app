/**
 * Requests on Rahat's clock (capability 3, R3; migration
 * 20261110150000_requests.sql, §10): what /api/clock runs for conversations
 * each hour, as service_role, after Rahat's own records.
 *
 * One call, requests_upkeep(), does the work in the database: it closes a
 * cover request once that day's register is taken, expires a request nobody
 * wrote on for seven days (or past its needed-by day, if later), moves an
 * open request on from a Class teacher who handed over, a group's teacher
 * who no longer teaches it or a leaver, and frees an office request a leaver
 * had taken. Rahat's line on each tells the people in it. Late work (lib/requests/late.ts)
 * never expires: the same call moves it up the line and answers how many it
 * reached as `late`.
 *
 * Then the counters the plan asks for from day one (docs/communication.md,
 * section 2, "The lists, the clock and the counters"), as the help desks define
 * them, over the last 30 days at
 * each run, so the newest run in clock_runs holds the current figures. They
 * stay on the Rahat team's side: clock_runs is read by nobody signed in.
 * Counts and minutes only, never a name, an id or a word of a message. The
 * share of Rahat's prepared replies sent within two seconds waits for those
 * replies (R11, R12).
 *
 * Nothing here throws: a failed call is logged, the counters still run, and
 * the next hour tries again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { DECLINE_REASONS, type DeclineReason } from "./compose";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

/** The days the counters look back over. */
export const COUNTER_DAYS = 30;

/** The most first replies the time to reply is worked out from: the newest ones. */
export const FIRST_REPLY_SAMPLE = 1000;

export type RequestCounters = {
  /** Requests sent. */
  sent: number;
  /** Recipients who replied for the first time, and how long they took, in minutes: the middle one and the slowest tenth. */
  firstReplies: number;
  firstReplyMinutesMedian: number | null;
  firstReplyMinutes90th: number | null;
  /** Requests that expired with no reply from the person they were with: the unanswered rate, counted apart. */
  unanswered: number;
  /** Requests closed for nobody writing, replied to or not. */
  expired: number;
  /** Declines, by the reason chosen. */
  declined: Record<DeclineReason, number>;
  /** Times Rahat moved a request on to someone else. */
  reRoutes: number;
  /** Standing answers given again, and the "Not what I asked" taps on them, for answers written in the window. */
  reusedAnswers: number;
  notWhatAsked: number;
};

export type RequestsClock = {
  failed: boolean;
  /** What the hour's upkeep closed, expired, moved and freed. */
  upkeep: { closed_by_record: number; expired: number; moved: number; freed: number } | null;
  counters: RequestCounters | null;
};

type Counted = { count: number | null; error: { code?: string; message?: string } | null };

class CounterError extends Error {}

function counted(what: string, res: Counted): number {
  if (res.error) throw new CounterError(`${what}: ${res.error.code ?? ""} ${res.error.message ?? ""}`.trim());
  return res.count ?? 0;
}

function rows<T>(what: string, res: { data: T[] | null; error: { code?: string; message?: string } | null }): T[] {
  if (res.error) throw new CounterError(`${what}: ${res.error.code ?? ""} ${res.error.message ?? ""}`.trim());
  return res.data ?? [];
}

/** The value at a share of the way through a sorted list (0.5 the middle), rounded to a minute. */
function at(sorted: readonly number[], share: number): number | null {
  if (sorted.length === 0) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1));
  return Math.round(sorted[i]!);
}

/** The counters over the window that ends now. Throws when a read fails, so a half-read set is never kept. */
export async function readRequestCounters(db: Db, now: Date): Promise<RequestCounters> {
  const since = new Date(now.getTime() - COUNTER_DAYS * 86_400_000).toISOString();
  const head = { count: "exact" as const, head: true };

  const [sent, firstReplies, unanswered, expired, reRoutes, replyTimes, answers, ...declines] = await Promise.all([
    db.from("requests").select("id", head).gte("sent_at", since),
    db.from("request_recipients").select("request_id", head).gte("first_reply_at", since),
    db
      .from("requests")
      .select("id, request_recipients!inner(first_reply_at)", head)
      .eq("state", "expired")
      .gte("closed_at", since)
      .eq("request_recipients.current", true)
      .is("request_recipients.first_reply_at", null),
    db.from("requests").select("id", head).eq("state", "expired").gte("closed_at", since),
    db.from("request_messages").select("id", head).eq("line", "moved").gte("sent_at", since),
    db
      .from("request_recipients")
      .select("reached_at, first_reply_at")
      .gte("first_reply_at", since)
      .order("first_reply_at", { ascending: false })
      .range(0, FIRST_REPLY_SAMPLE - 1),
    db.from("request_standing_answers").select("reuse_count, not_what_asked_count").gte("answered_at", since),
    ...DECLINE_REASONS.map((reason) =>
      db.from("requests").select("id", head).eq("state", "declined").eq("decline_reason", reason).gte("closed_at", since),
    ),
  ]);

  const minutes = rows("first reply times", replyTimes)
    .map((r) => (r.first_reply_at ? (Date.parse(r.first_reply_at) - Date.parse(r.reached_at)) / 60_000 : NaN))
    .filter((m) => Number.isFinite(m) && m >= 0)
    .sort((a, b) => a - b);
  const reused = rows("standing answers", answers);

  return {
    sent: counted("sent", sent),
    firstReplies: counted("first replies", firstReplies),
    firstReplyMinutesMedian: at(minutes, 0.5),
    firstReplyMinutes90th: at(minutes, 0.9),
    unanswered: counted("unanswered", unanswered),
    expired: counted("expired", expired),
    declined: Object.fromEntries(DECLINE_REASONS.map((reason, i) => [reason, counted(`declined ${reason}`, declines[i]!)])) as Record<
      DeclineReason,
      number
    >,
    reRoutes: counted("re-routes", reRoutes),
    reusedAnswers: reused.reduce((n, a) => n + a.reuse_count, 0),
    notWhatAsked: reused.reduce((n, a) => n + a.not_what_asked_count, 0),
  };
}

export async function runRequestsClock(db: Db, now: Date = new Date()): Promise<RequestsClock> {
  const result: RequestsClock = { failed: false, upkeep: null, counters: null };

  const done = await db.rpc("requests_upkeep");
  if (done.error) {
    console.error("[clock] requests upkeep failed:", done.error.code, done.error.message);
    result.failed = true;
  } else {
    const d = (typeof done.data === "object" && done.data !== null && !Array.isArray(done.data) ? done.data : {}) as Record<string, unknown>;
    const n = (key: string) => (typeof d[key] === "number" ? (d[key] as number) : 0);
    result.upkeep = { closed_by_record: n("closed_by_record"), expired: n("expired"), moved: n("moved"), freed: n("freed") };
  }

  try {
    result.counters = await readRequestCounters(db, now);
  } catch (e) {
    console.error("[clock] requests counters failed:", e instanceof CounterError ? e.message : "unknown error");
  }
  return result;
}

/** Failed when the upkeep did not run; partial when only the counters failed. */
export function requestsOutcome(r: RequestsClock): "ok" | "partial" | "failed" {
  if (r.failed) return "failed";
  return r.counters ? "ok" : "partial";
}
