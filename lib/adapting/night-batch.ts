/**
 * The nightly run of every school in onboarding as one Message Batch
 * (docs/adapting-plan.md, section 7): sent in the evening at half the usual
 * price, read in the early morning, and whatever has not come back by then
 * asked again as a direct call (thinkNight in night.ts), so the morning's
 * questions and the owner's brief are never a day late. Anthropic's batch page
 * (read through the claude-api skill on 24 November 2026): most batches finish
 * within an hour, one can take up to 24 hours, results arrive in any order and
 * are matched by each request's custom_id, and a batch request cannot set a
 * backup model, which Rahat does not use anyway.
 *
 * Part of the plan's A6 with no database and no clock, like night.ts: A6 sends
 * the batch from the clock, keeps the batch's id and each school's NightCase
 * with the night's record, and calls collectNights each morning until it says
 * the batch has ended.
 *
 * Never throws. For the server only (it reads ANTHROPIC_API_KEY).
 */

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { NIGHTLY_RUN_EFFORT, NIGHTLY_RUN_MODEL } from "@/lib/ai-models";
import { caseTokens, hasAnythingNew, MAX_CASE_TOKENS, nightParams, readNightMessage, type NightCase, type NightResult } from "./night";

/** One school's night in the batch: its custom_id (the case's id, which A6 chooses) and its case. */
export type NightRequest = { customId: string; night: NightCase };

/** A custom_id as the Batches API takes it. */
const CUSTOM_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Why a night was not put in the batch. */
export type SkipReason = "bad_id" | "same_id" | "nothing_new" | "too_big";

export type StartResult =
  /** found: the batch was not sent now but found already made by an earlier send whose reply was lost (#1100). */
  | { ok: true; batchId: string; sent: string[]; skipped: { customId: string; reason: SkipReason }[]; found?: true }
  | { ok: false; reason: "no_key" | "nothing_to_send" | "failed"; skipped: { customId: string; reason: SkipReason }[] };

/**
 * What the clock knows: tonight's batches Rahat already holds, never taken
 * for these nights; and, for nights an earlier call sent without a reply,
 * the earliest moment they could have gone, to look from before sending.
 */
export type SentBefore = { since?: string; known: readonly string[] };

/** How far Anthropic's clock may run behind Rahat's when a batch's creation time is compared. */
const CLOCK_SKEW_MS = 5 * 60_000;

/**
 * Sends tonight's nights as one batch. A night with nothing new is left out
 * (the cheap check before paying), and so is one with a custom_id the API
 * would refuse or that another night already has, or a case too long to read.
 *
 * Sending a batch cannot be repeated safely: Anthropic may make the batch and
 * the reply be lost on the way back. So the client never sends it again by
 * itself, and when sending fails, or when the clock sends again nights an
 * earlier call could not (sentBefore), Rahat first looks for a batch of these
 * nights Anthropic already made, and keeps that one instead of paying for a
 * second (#1100).
 */
export async function startNights(
  requests: readonly NightRequest[],
  model: string = NIGHTLY_RUN_MODEL,
  effort: "low" | "medium" | "high" = NIGHTLY_RUN_EFFORT,
  sentBefore?: SentBefore,
): Promise<StartResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, reason: "no_key", skipped: [] };
  const skipped: { customId: string; reason: SkipReason }[] = [];
  const seen = new Set<string>();
  const batch: { custom_id: string; params: ReturnType<typeof nightParams> }[] = [];
  for (const { customId, night } of requests) {
    const skip = (reason: SkipReason) => skipped.push({ customId, reason });
    if (!CUSTOM_ID.test(customId)) {
      skip("bad_id");
      continue;
    }
    if (seen.has(customId)) {
      skip("same_id");
      continue;
    }
    seen.add(customId);
    if (!hasAnythingNew(night)) {
      skip("nothing_new");
      continue;
    }
    const params = nightParams(night, model, effort);
    if (caseTokens(params.messages[0]!.content) > MAX_CASE_TOKENS) skip("too_big");
    else batch.push({ custom_id: customId, params });
  }
  if (batch.length === 0) return { ok: false, reason: "nothing_to_send", skipped };
  const sent = batch.map((r) => r.custom_id);
  const known = new Set(sentBefore?.known ?? []);
  // No retries: a create whose reply was lost may already have made the batch, and a second would bill every
  // school's night twice. The clock sends again on its next turn, after looking for that batch (#1100).
  const client = new Anthropic({ maxRetries: 0 });
  if (sentBefore?.since !== undefined) {
    const made = await madeAlready(client, sentBefore.since, known, batch.length);
    if (made === undefined) return { ok: false, reason: "failed", skipped };
    if (made !== null) return { ok: true, batchId: made, sent, skipped, found: true };
  }
  const sendingFrom = new Date().toISOString();
  try {
    const created = await client.messages.batches.create({ requests: batch });
    return { ok: true, batchId: created.id, sent, skipped };
  } catch (e) {
    logFailure("sending the batch failed", e);
    const made = await madeAlready(client, sendingFrom, known, batch.length);
    if (made) return { ok: true, batchId: made, sent, skipped, found: true };
    return { ok: false, reason: "failed", skipped };
  }
}

/**
 * The newest batch Anthropic made since a moment, of as many requests as
 * these nights, that Rahat does not know yet: the one a send whose reply was
 * lost made. null when there is none; undefined when the list could not be
 * read, so the caller sends nothing rather than risk paying twice.
 */
async function madeAlready(client: Anthropic, since: string, known: ReadonlySet<string>, count: number): Promise<string | null | undefined> {
  try {
    const from = Date.parse(since) - CLOCK_SKEW_MS;
    // Newest first; an evening's sends are minutes apart, so the first page reaches back far enough.
    const page = await client.messages.batches.list({ limit: 20 });
    for (const b of page.data) {
      if (Date.parse(b.created_at) < from || known.has(b.id)) continue;
      const c = b.request_counts;
      if (c.processing + c.succeeded + c.errored + c.canceled + c.expired === count) return b.id;
    }
    return null;
  } catch (e) {
    logFailure("looking for a batch already made failed", e);
    return undefined;
  }
}

/** One school's night as the morning finds it: read, or to be asked again as a direct call. */
export type NightOutcome =
  | { customId: string; read: NightResult & { batch: true } }
  | { customId: string; again: "errored" | "canceled" | "expired" | "missing" };

export type CollectResult =
  /** Still running: look again later. */
  | { state: "running" }
  /** Asked to stop: the nights it had not reached come back as canceled once it has stopped, so look again shortly. */
  | { state: "canceling" }
  /** Ended: every night sent comes back, read or to be asked again. */
  | { state: "ended"; nights: NightOutcome[] }
  | { state: "failed"; reason: "no_key" | "failed" };

/**
 * Looks at a batch in the morning. While it runs, it says so; with
 * stopIfRunning (A6 passes it once the morning's last safe hour has come) it
 * asks the batch to stop. Once it has ended, each night sent is read from its
 * message with night.ts's checks, or named to be asked again as a direct call:
 * an error, a cancel, an expiry, or no result at all. A night whose case is
 * not given is not read. A message that is read but refused or cut short is
 * returned as read, with its reason, since asking again would most likely end
 * the same way; A6 shows it to the Rahat team.
 */
export async function collectNights(batchId: string, nights: ReadonlyMap<string, NightCase>, stopIfRunning: boolean): Promise<CollectResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { state: "failed", reason: "no_key" };
  try {
    const client = new Anthropic({ maxRetries: 2 });
    const batch = await client.messages.batches.retrieve(batchId);
    if (batch.processing_status === "canceling") return { state: "canceling" };
    if (batch.processing_status !== "ended") {
      if (!stopIfRunning) return { state: "running" };
      await client.messages.batches.cancel(batchId);
      return { state: "canceling" };
    }
    const found = new Map<string, NightOutcome>();
    for await (const line of await client.messages.batches.results(batchId)) {
      const night = nights.get(line.custom_id);
      if (night === undefined || found.has(line.custom_id)) continue;
      const result = line.result;
      if (result.type === "succeeded") {
        found.set(line.custom_id, { customId: line.custom_id, read: { ...readNightMessage(result.message, night), batch: true } });
      } else {
        found.set(line.custom_id, { customId: line.custom_id, again: result.type });
      }
    }
    const out: NightOutcome[] = [];
    for (const customId of nights.keys()) out.push(found.get(customId) ?? { customId, again: "missing" });
    return { state: "ended", nights: out };
  } catch (e) {
    logFailure("reading the batch failed", e);
    return { state: "failed", reason: "failed" };
  }
}

function logFailure(what: string, e: unknown) {
  if (e instanceof Anthropic.APIError || e instanceof AnthropicError) console.error(`[night-batch] ${what}:`, e.message);
  else console.error(`[night-batch] ${what}:`, e);
}
