/**
 * What a refusal from Claude's API says about Rahat's own account, and the
 * warning when the account's credit is out (#1812; docs/operations.md,
 * "Rahat's clock"). On 23 December 2026 production's Anthropic account had no
 * credit: every CBSE circular's reading failed, and the only trace was a log
 * line Vercel keeps for an hour.
 *
 *   - claudeTrouble() sorts an error of the Anthropic client: out of credit, a
 *     bad key, too many calls, or Anthropic down; null when the answer is about
 *     the request itself, or is no answer of the API's.
 *   - The hourly clock's parts that call Claude (the circulars' reader, the
 *     sort of leavers' files, the notes' lines and the review of feedback) hand
 *     each error to noteClaudeFailure(), which counts those for want of credit.
 *     Anthropic gives no balance to read ahead of time, so a refusal is the
 *     first sign there is.
 *   - runClaudeCreditWatch(), at the end of the clock's run, emails the Rahat
 *     team when any was counted, at most once an India day. The day's earlier
 *     clock_runs summaries say whether it went, as for Supermemory's warning
 *     (lib/memory/credit-watch.ts), so no new table is needed; when they cannot
 *     be read nothing is sent.
 *
 * The email is the same fixed words each time, so it can hold no school's or
 * child's details and no key. Nothing here throws.
 */

import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { SendEmailInput, SendEmailResult } from "@/lib/email/resend";
import { todayInIndia } from "@/lib/attendance/register";
import { teamEmail } from "@/lib/memory/credit-watch";

type Db = SupabaseClient<Database>;

/** Why Claude could not be asked, when the reason is Rahat's account or Anthropic, never the request. */
export type ClaudeTrouble = "credit" | "setup" | "busy" | "down";

/**
 * Anthropic's errors page (read 23 December 2026) gives 402 billing_error for
 * billing and 400 for a spend limit the account set; an empty balance came as
 * a 400 too, told from a bad request only by its words.
 */
const OUT_OF_CREDIT = /credit balance is too low|reached your specified .*usage limits/i;

/** An account Anthropic closed answers 400 in these words (Claude Code's errors page, read 23 December 2026). */
const DISABLED = /organization has been disabled/i;

export function claudeTrouble(e: unknown): ClaudeTrouble | null {
  if (!(e instanceof Anthropic.APIError)) return null;
  // No status: the client never got an answer (no connection, or too slow).
  if (e.status === undefined) return "down";
  if (e.status === 402 || e.type === "billing_error" || (e.status === 400 && OUT_OF_CREDIT.test(e.message))) return "credit";
  if ((e.status === 400 && DISABLED.test(e.message)) || e.status === 401 || e.status === 403 || e.status === 404) return "setup";
  if (e.status === 429) return "busy";
  return e.status >= 500 ? "down" : null;
}

/** Refusals for want of credit since they were last taken, in this server process: the clock's parts run in one. */
let creditRefusals = 0;

/** Sorts a failed call's error, and counts it when credit is out. */
export function noteClaudeFailure(e: unknown): ClaudeTrouble | null {
  const trouble = claudeTrouble(e);
  if (trouble === "credit") creditRefusals += 1;
  return trouble;
}

/** The refusals counted so far, handed over once. */
export function takeCreditRefusals(): number {
  const taken = creditRefusals;
  creditRefusals = 0;
  return taken;
}

export type ClaudeCreditWatch = {
  /** Calls Claude refused for want of credit in this run. */
  refused: number;
  /** The day's earlier runs could not be read, so nothing was sent. */
  dayUnread: boolean;
  emailed: boolean;
  emailFailed: boolean;
};

export type ClaudeCreditDeps = {
  refused: number;
  now: Date;
  env: Record<string, string | undefined>;
  send: (email: SendEmailInput) => Promise<SendEmailResult>;
  /** The email is not waited for past this moment (ms), so the run can be recorded. */
  endBy: number;
};

const EMAIL = {
  subject: "Rahat's Anthropic credit has run out",
  text: [
    "Claude is refusing Rahat's calls because its Anthropic account is out of credit, or has reached a spending limit set on it.",
    "Until credit is added, everything in Rahat that uses Claude stays quiet, for every school. New CBSE circulars wait up to 14 days and are read in the first morning after it is back.",
    "Add credit, or raise the limit, in the Claude Console under Billing: https://platform.claude.com/",
    "Rahat's clock sends this at most once a day.",
  ].join("\n\n"),
};

export async function runClaudeCreditWatch(db: Db, deps: ClaudeCreditDeps): Promise<ClaudeCreditWatch> {
  const watch: ClaudeCreditWatch = { refused: deps.refused, dayUnread: false, emailed: false, emailFailed: false };
  if (deps.refused === 0) return watch;

  const today = todayInIndia(deps.now);
  const earlier = await db.from("clock_runs").select("claudeCredit:summary->claudeCredit").gte("started_at", `${today}T00:00:00+05:30`);
  if (earlier.error) {
    console.error("[clock] reading today's runs for the Claude credit warning failed:", earlier.error.code, earlier.error.message);
    return { ...watch, dayUnread: true };
  }
  if ((earlier.data ?? []).some((r) => (r.claudeCredit as Partial<ClaudeCreditWatch> | null)?.emailed === true)) return watch;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SendEmailResult>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, skipped: false, error: "too late for this run" }), Math.max(0, deps.endBy - Date.now()));
  });
  // The day's key: when an email went but this run could not record it, Resend
  // drops the next hour's instead of sending a second.
  const sent = await Promise.race([deps.send({ to: teamEmail(deps.env), ...EMAIL, idempotencyKey: `claude-credit/${today}` }), late]).finally(() => clearTimeout(timer));
  if (!sent.ok) console.error("[clock] emailing the Claude credit warning failed:", sent.skipped ? "no email key" : sent.error);
  return { ...watch, emailed: sent.ok, emailFailed: !sent.ok };
}

/** How the watch went. The refused calls themselves count in the parts that made them. */
export function claudeCreditOutcome(watch: ClaudeCreditWatch): "ok" | "failed" {
  return watch.dayUnread || watch.emailFailed ? "failed" : "ok";
}

/** Whether there was anything to warn about, so an idle hour does not count in the run's outcome. */
export function claudeCreditHadWork(watch: ClaudeCreditWatch): boolean {
  return watch.refused > 0;
}
