/**
 * The fortnightly review of Feedback and ideas on Rahat's clock
 * (docs/adapting-plan.md, section 5.8, F2; migration 20261202150000): what
 * /api/clock runs each hour, as service_role, after its other work.
 *
 * Each hour does one step at most, all of them quick calls:
 *   - A review in flight whose batch could not be sent: send it.
 *   - A review in a batch: look at the batch (review-batch.ts). Once it has
 *     ended, save what came back in one go (feedback_review_save()), send it
 *     again as a new batch when it came back without an answer it could use,
 *     or record why it failed.
 *   - No review in flight: ask the database whether one is due
 *     (feedback_review_fortnight()), keep it as it will be sent, then send it.
 *
 * A review is kept before it is sent, so one the table refuses is never paid
 * for. It is sent three times at most, not counting an hour when Claude could
 * not take it (no credit, a bad key, too many calls, Anthropic overloaded; #1816),
 * for WAITS_DAYS days from the review's day; after that, or when the answer was
 * refused or cut short, it is recorded as failed with why, the Rahat team
 * sees it on its review screen, and the database offers the next review the
 * day after: after a refused, cut-short or unsaved answer, one of the older
 * half of the pieces, with a piece that failed a review on its own set aside
 * (feedback_review_fortnight()), so one such piece cannot fail every review. A batch still running a day and an hour after it was sent, past
 * its own expiry, is asked to stop, and one that still cannot be looked at
 * two days after it was sent is given up as failed.
 *
 * Counts and one-word reasons only, never a word anyone sent. Nothing here
 * throws: a failed call is counted and logged, and the next hour tries again.
 * For the server only (it reads ANTHROPIC_API_KEY through review-batch.ts).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  LOOKS,
  reviewParams,
  reviewRefusal,
  type FeedbackReview,
  type OpenGroup,
  type ReviewModule,
  type ReviewPiece,
  type ReviewSchool,
  type ReviewThought,
} from "./review";
import { collectReview, startReview } from "./review-batch";

type Db = SupabaseClient<Database>;

/** Batches sent for one review at most, the first included. */
export const MAX_SENDS = 3;
/** The days a review waits for Claude with no send counted, so one review never holds the later ones back for good. */
export const WAITS_DAYS = 14;
/** A batch running longer than this is asked to stop; the Batches API ends one by itself at 24 hours. */
export const STOP_BATCH_AFTER_MS = 25 * 60 * 60_000;
/**
 * A batch that still cannot be looked at this long after it was sent (its
 * number unknown to the API, say) is given up, so one lost batch cannot hold
 * every later review back: only one review is in flight at a time.
 */
export const GIVE_UP_LOOKING_AFTER_MS = 48 * 60 * 60_000;

/** The limits feedback_groups and feedback_reviews keep, so a long answer is clipped here and never fails the save. */
const LIMITS = { title: 120, ask: 2000, place: 200, need: 2000, why: 2000, unsure: 3000, briefLine: 500 } as const;

export type FeedbackClock = {
  /** What this hour did. */
  did: "nothing" | "sent" | "running" | "saved" | "failed" | "skipped";
  /** One word: why a review was sent again or failed, or why nothing ran. */
  reason: string | null;
  /** The pieces a review sent this hour reads, and the new groups a saved one kept. */
  pieces: number;
  groups: number;
  /** Calls that failed; the next hour tries again. */
  errors: number;
};

export type FeedbackClockOptions = {
  now?: () => number;
  /** No step starts at or after this moment (ms). */
  stopBy?: number;
};

type OpenReview = {
  id: string;
  review: Json;
  batch_id: string | null;
  batch_sent_at: string | null;
  sends: number;
  input_tokens: number | null;
  output_tokens: number | null;
};

const result = (did: FeedbackClock["did"], over: Partial<FeedbackClock> = {}): FeedbackClock => ({ did, reason: null, pieces: 0, groups: 0, errors: 0, ...over });

export async function runFeedbackClock(db: Db, options: FeedbackClockOptions = {}): Promise<FeedbackClock> {
  const now = options.now ?? Date.now;
  if (now() >= (options.stopBy ?? Infinity)) return result("skipped", { reason: "no_time" });
  // Without a key nothing can be sent or read, so nothing is kept either.
  if (!process.env.ANTHROPIC_API_KEY) return result("nothing", { reason: "no_key" });

  const open = await db
    .from("feedback_reviews")
    .select("id, review, batch_id, batch_sent_at, sends, input_tokens, output_tokens")
    .eq("state", "sent")
    .maybeSingle();
  if (open.error) return logged("reading the review in flight", open.error);
  if (open.data) return advance(db, open.data, now());

  const due = await db.rpc("feedback_review_fortnight");
  if (due.error) return logged("asking whether a review is due", due.error);
  if (due.data === null) return result("nothing");
  const fortnight = fortnightReview(due.data);
  if (fortnight === null) return logged("reading the fortnight", { code: "shape", message: "not in the expected shape" });
  const review = fitted(fortnight);

  const kept = await db
    .from("feedback_reviews")
    .insert({ review_on: review.reviewOf, review: review as unknown as Json })
    .select("id, review, batch_id, batch_sent_at, sends, input_tokens, output_tokens")
    .single();
  if (kept.error) {
    // Another run kept today's review first: it sends it.
    if (kept.error.code === "23505") return result("skipped", { reason: "already_kept" });
    return logged("keeping the review", kept.error);
  }
  return send(db, kept.data, review, now(), null);
}

/** One step for the review in flight. */
async function advance(db: Db, row: OpenReview, at: number): Promise<FeedbackClock> {
  const review = storedReview(row.review);
  if (review === null) return fail(db, row, "unreadable", null);
  if (row.batch_id === null) {
    if (row.sends >= MAX_SENDS) return fail(db, row, "not_sent", null);
    return send(db, row, review, at, null);
  }

  const sentAt = row.batch_sent_at === null ? at : Date.parse(row.batch_sent_at);
  const looked = await collectReview(row.batch_id, row.id, review, at - sentAt > STOP_BATCH_AFTER_MS);
  if (looked.state === "running" || looked.state === "canceling") return result("running");
  if (looked.state === "failed") {
    if (at - sentAt > GIVE_UP_LOOKING_AFTER_MS) return fail(db, row, "unreachable", null);
    return result("nothing", { reason: looked.reason, errors: 1 });
  }
  if ("again" in looked) return again(db, row, review, at, looked.again, null);

  const read = looked.read;
  const usage = "usage" in read && read.usage !== undefined ? read.usage : null;
  if (!read.ok) {
    // An answer not in the asked shape may well come right a second time; a refused or cut-off one most likely would not.
    if (read.reason === "failed") return again(db, row, review, at, "unusable", usage, read.model);
    return fail(db, row, read.reason, usage, read.model);
  }
  const saved = await db.rpc("feedback_review_save", {
    p_review: row.id,
    p_thought: forSaving(read.thought) as unknown as Json,
    p_model: read.model,
    p_input: read.usage.inputTokens,
    p_output: read.usage.outputTokens,
  });
  if (saved.error) {
    // Refused by the database for what it holds: saving again would be refused again.
    if (/^(22|23)/.test(saved.error.code ?? "")) {
      console.error("[feedback-clock] the review's answer was refused:", saved.error.code, saved.error.message);
      return fail(db, row, "not_saved", read.usage, read.model);
    }
    // Anything else (the connection): the batch's results stay, so the next hour reads it again.
    return logged("saving the review", saved.error);
  }
  return result("saved", { groups: typeof saved.data === "number" ? saved.data : 0 });
}

/** Sends the review as a batch, counting the send whether or not it went, unless Claude could not take it. */
async function send(db: Db, row: OpenReview, review: FeedbackReview, at: number, reason: string | null): Promise<FeedbackClock> {
  const sent = await startReview(row.id, review);
  if (sent.ok) {
    const moved = await db
      .from("feedback_reviews")
      .update({ batch_id: sent.batchId, batch_sent_at: new Date(at).toISOString(), sends: row.sends + 1, reason })
      .eq("id", row.id)
      .eq("state", "sent");
    // The batch went but its id was not kept: the next hour would send another and pay twice, so the review stops here.
    if (moved.error) {
      console.error("[feedback-clock] keeping the batch's id failed:", moved.error.code, moved.error.message);
      return fail(db, row, "batch_lost", null);
    }
    return result("sent", { reason, pieces: review.pieces.length });
  }
  if (sent.reason === "waiting" && at - Date.parse(review.reviewOf) <= WAITS_DAYS * 24 * 60 * 60_000) {
    // As below, but no send is counted, and the team's review screen says it waits.
    const freed = await db.from("feedback_reviews").update({ batch_id: null, batch_sent_at: null, reason: "waiting" }).eq("id", row.id).eq("state", "sent");
    if (freed.error) console.error("[feedback-clock] letting a batch go failed:", freed.error.code, freed.error.message);
    return result("nothing", { reason: "waiting", errors: 1 });
  }
  if (sent.reason === "failed" || sent.reason === "no_key" || sent.reason === "waiting") {
    // The batch it replaces, if any, is let go: read again next hour, its cost would be counted twice.
    const counted = await db
      .from("feedback_reviews")
      .update({ sends: row.sends + 1, batch_id: null, batch_sent_at: null })
      .eq("id", row.id)
      .eq("state", "sent");
    if (counted.error) console.error("[feedback-clock] counting a send failed:", counted.error.code, counted.error.message);
    if (row.sends + 1 >= MAX_SENDS) return fail(db, { ...row, sends: row.sends + 1 }, "not_sent", null);
    return result("nothing", { reason: "not_sent", errors: 1 });
  }
  // A review with no pieces, under an id the API refuses, or too long even when trimmed: sending again changes nothing.
  return fail(db, row, sent.reason, null);
}

/** Sends the review again as a new batch, while it has sends left. */
async function again(
  db: Db,
  row: OpenReview,
  review: FeedbackReview,
  at: number,
  reason: string,
  usage: { inputTokens: number; outputTokens: number } | null,
  model?: string,
): Promise<FeedbackClock> {
  if (row.sends >= MAX_SENDS) return fail(db, row, reason, usage, model);
  if (usage !== null) {
    const counted = await db.from("feedback_reviews").update(spent(row, usage, model)).eq("id", row.id).eq("state", "sent");
    if (counted.error) console.error("[feedback-clock] counting what a read cost failed:", counted.error.code, counted.error.message);
  }
  const added = usage === null ? row : { ...row, ...spent(row, usage, model) };
  return send(db, added, review, at, reason);
}

/** Records the review as failed, with why and what it cost. */
async function fail(
  db: Db,
  row: OpenReview,
  reason: string,
  usage: { inputTokens: number; outputTokens: number } | null,
  model?: string,
): Promise<FeedbackClock> {
  const ended = await db
    .from("feedback_reviews")
    .update({ state: "failed", reason, ended_at: new Date().toISOString(), ...(usage === null ? {} : spent(row, usage, model)) })
    .eq("id", row.id)
    .eq("state", "sent");
  if (ended.error) return logged("recording a failed review", ended.error);
  return result("failed", { reason });
}

function spent(row: OpenReview, usage: { inputTokens: number; outputTokens: number }, model?: string) {
  return {
    input_tokens: (row.input_tokens ?? 0) + usage.inputTokens,
    output_tokens: (row.output_tokens ?? 0) + usage.outputTokens,
    ...(model === undefined ? {} : { model }),
  };
}

function logged(what: string, error: { code?: string; message?: string }): FeedbackClock {
  console.error(`[feedback-clock] ${what} failed:`, error.code, error.message);
  return result("nothing", { errors: 1 });
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** What feedback_review_fortnight() answers, as review.ts reads it, or null when it is not that shape. */
export function fortnightReview(data: unknown): FeedbackReview | null {
  if (!isObject(data)) return null;
  const reviewOf = text(data.review_on);
  const { pieces, schools, open_groups: openGroups, modules } = data;
  if (reviewOf === null || !/^\d{4}-\d{2}-\d{2}$/.test(reviewOf)) return null;
  if (!Array.isArray(pieces) || !Array.isArray(schools) || !Array.isArray(openGroups) || !Array.isArray(modules)) return null;
  const out = { reviewOf, schools: [] as ReviewSchool[], pieces: [] as ReviewPiece[], openGroups: [] as OpenGroup[], modules: [] as ReviewModule[] };
  for (const p of pieces) {
    if (!isObject(p)) return null;
    const [id, schoolId, words, sentAt] = [text(p.id), text(p.school_id), text(p.words), text(p.sent_at)];
    if (id === null || schoolId === null || words === null || sentAt === null || (p.side !== "staff" && p.side !== "parent")) return null;
    out.pieces.push({ id, schoolId, side: p.side, role: text(p.role) ?? (p.side === "parent" ? "Parent" : "Staff"), words, sentAt, writerName: text(p.writer_name) });
  }
  for (const sc of schools) {
    const id = isObject(sc) ? text(sc.id) : null;
    if (id === null) return null;
    out.schools.push({ id, name: text((sc as Record<string, unknown>).name) ?? "" });
  }
  for (const g of openGroups) {
    if (!isObject(g)) return null;
    const [id, title, ask, look] = [text(g.id), text(g.title), text(g.ask), text(g.look)];
    if (id === null || title === null || ask === null) return null;
    out.openGroups.push({ id, title, ask, look: LOOKS.find((l) => l === look) ?? "unclear" });
  }
  for (const m of modules) {
    if (!isObject(m)) return null;
    const [key, name] = [text(m.key), text(m.name)];
    if (key === null || name === null) return null;
    out.modules.push({ key, name, what: text(m.what) ?? "" });
  }
  return out;
}

/** The review as it was kept and sent; the clock wrote it, so it is read back as it is. */
function storedReview(data: Json): FeedbackReview | null {
  if (!isObject(data) || !Array.isArray(data.pieces) || !Array.isArray(data.schools) || !Array.isArray(data.openGroups) || !Array.isArray(data.modules)) return null;
  return data as unknown as FeedbackReview;
}

/**
 * The oldest pieces that fit in one call: a fortnight too long to read
 * (reviewRefusal's too_big) loses its newest tenth at a time, and those wait
 * for the next review. Only the schools of the pieces kept are sent.
 */
export function fitted(review: FeedbackReview): FeedbackReview {
  let pieces = review.pieces;
  let kept: FeedbackReview = review;
  while (pieces.length > 1 && reviewRefusal(kept, reviewParams(kept)) === "too_big") {
    pieces = pieces.slice(0, pieces.length - Math.max(1, Math.floor(pieces.length / 10)));
    kept = { ...review, pieces };
  }
  const schools = new Set(pieces.map((p) => p.schoolId));
  return { ...kept, schools: review.schools.filter((sc) => schools.has(sc.id)) };
}

/**
 * A text clipped to a column's limit, still trimmed; null when nothing is
 * left. Cut by characters, as Postgres counts them, so an emoji is never
 * split in half, which the database would refuse.
 */
function clip(value: string | null, limit: number): string | null {
  if (value === null) return null;
  const out = Array.from(value).slice(0, limit).join("").trim();
  return out === "" ? null : out;
}

/** The checked thought as feedback_review_save() takes it, every text within its column's limit. */
export function forSaving(thought: ReviewThought) {
  return {
    joined: thought.joined.map((j) => ({ groupId: j.groupId, pieceIds: j.pieceIds })),
    groups: thought.groups.map((g) => ({
      title: clip(g.title, LIMITS.title),
      ask: clip(g.ask, LIMITS.ask),
      look: g.look,
      place: clip(g.place, LIMITS.place),
      need: clip(g.need, LIMITS.need),
      why: clip(g.why, LIMITS.why),
      unsure: clip(g.unsure, LIMITS.unsure),
      pieceIds: g.pieceIds,
    })),
    brief: {
      patterns: thought.brief.patterns.map((l) => clip(l, LIMITS.briefLine)).filter((l): l is string => l !== null),
      urgent: thought.brief.urgent.map((l) => clip(l, LIMITS.briefLine)).filter((l): l is string => l !== null),
    },
    dropped: thought.dropped,
  };
}

export function feedbackOutcome(f: FeedbackClock): "ok" | "failed" {
  return f.errors > 0 ? "failed" : "ok";
}
