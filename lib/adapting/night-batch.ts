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
  | { ok: true; batchId: string; sent: string[]; skipped: { customId: string; reason: SkipReason }[] }
  | { ok: false; reason: "no_key" | "nothing_to_send" | "failed"; skipped: { customId: string; reason: SkipReason }[] };

/**
 * Sends tonight's nights as one batch. A night with nothing new is left out
 * (the cheap check before paying), and so is one with a custom_id the API
 * would refuse or that another night already has, or a case too long to read.
 */
export async function startNights(
  requests: readonly NightRequest[],
  model: string = NIGHTLY_RUN_MODEL,
  effort: "low" | "medium" | "high" = NIGHTLY_RUN_EFFORT,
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
  try {
    // No retries: a create whose reply was lost may already have made the batch, and a second would bill every
    // school's night twice. The clock sends again on its next turn instead (#1100).
    const client = new Anthropic({ maxRetries: 0 });
    const created = await client.messages.batches.create({ requests: batch });
    return { ok: true, batchId: created.id, sent: batch.map((r) => r.custom_id), skipped };
  } catch (e) {
    logFailure("sending the batch failed", e);
    return { ok: false, reason: "failed", skipped };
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
