/**
 * What a refusal from Claude's API says about Rahat's own account, and the
 * warning when its credit is out or its key or account is refused (#1812; docs/operations.md,
 * "Rahat's clock"). On 23 December 2026 production's Anthropic account had no
 * credit: every CBSE circular's reading failed, and the only trace was a log
 * line Vercel keeps for an hour.
 *
 *   - claudeTrouble() sorts an error of the Anthropic client: out of credit, a
 *     bad key, too many calls, or Anthropic down; null when the answer is about
 *     the request itself, or is no answer of the API's.
 *   - The hourly clock's parts that call Claude (the circulars' reader, the
 *     sort of leavers' files, the notes' lines and the review of feedback) hand
 *     each error to noteClaudeFailure(), which counts those for want of credit
 *     and those for the key or the account, apart.
 *     Anthropic gives no balance to read ahead of time, so a refusal is the
 *     first sign there is.
 *   - runClaudeCreditWatch(), at the end of the clock's run, emails the Rahat
 *     team when any was counted, each of the two at most once an India day. The
 *     day's earlier clock_runs summaries say what went, as for Supermemory's warning
 *     (lib/memory/credit-watch.ts), so no new table is needed; when they cannot
 *     be read nothing is sent.
 *
 * Each email is fixed words and the ID of the Anthropic organization the key
 * belongs to, so it can hold no school's or child's details and no key. Nothing here throws.
 */

import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { alreadySent, type SendEmailInput, type SendEmailResult } from "@/lib/email/resend";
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

/** The troubles only the Rahat team can put right, so they are emailed about; the others pass by themselves. */
const WARNED = ["credit", "setup"] as const;
export type WarnedTrouble = (typeof WARNED)[number];
export type ClaudeRefusals = Record<WarnedTrouble, number>;

/** Those refusals since they were last taken, in this server process: the clock's parts run in one. */
let refusals: ClaudeRefusals = { credit: 0, setup: 0 };

/** Sorts a failed call's error, and counts it when the Rahat team must act. */
export function noteClaudeFailure(e: unknown): ClaudeTrouble | null {
  const trouble = claudeTrouble(e);
  if (trouble === "credit" || trouble === "setup") refusals[trouble] += 1;
  return trouble;
}

/** The refusals counted so far, handed over once. */
export function takeClaudeRefusals(): ClaudeRefusals {
  const taken = refusals;
  refusals = { credit: 0, setup: 0 };
  return taken;
}

/** The Anthropic organizations that answered since they were last taken, in this server process. */
let organizations = new Set<string>();

/**
 * fetch for the clock's Claude clients, noting which organization each answer
 * names (the anthropic-organization-id header; Anthropic's API overview, read
 * 26 December 2026). On 23 December 2026 the refused key belonged to another
 * account than the one whose credit was looked at, and nothing said so.
 */
export const claudeFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  const id = res.headers.get("anthropic-organization-id");
  if (id && /^[A-Za-z0-9-]{1,64}$/.test(id)) organizations.add(id);
  return res;
};

/** The organizations noted so far, handed over once. */
export function takeClaudeOrganizations(): string[] {
  const taken = [...organizations];
  organizations = new Set();
  return taken;
}

export type ClaudeCreditWatch = {
  /** Calls Claude refused in this run, for want of credit and for the key or the account. */
  refused: ClaudeRefusals;
  /** The day's earlier runs could not be read, so nothing was sent. */
  dayUnread: boolean;
  /** The kinds emailed in this run, and those whose email did not go. */
  emailed: WarnedTrouble[];
  emailFailed: WarnedTrouble[];
};

export type ClaudeCreditDeps = {
  refused: ClaudeRefusals;
  /** The organizations Claude's answers named in this run, so the email says whose credit to look at. */
  organizations: string[];
  now: Date;
  env: Record<string, string | undefined>;
  send: (email: SendEmailInput) => Promise<SendEmailResult>;
  /** No email is waited for past this moment (ms), so the run can be recorded. */
  endBy: number;
};

const EMAILS: Record<WarnedTrouble, { subject: string; text: string }> = {
  credit: {
    subject: "Rahat's Anthropic credit has run out",
    text: [
      "Claude is refusing Rahat's calls because its Anthropic account is out of credit, or has reached a spending limit set on it.",
      "Until credit is added, everything in Rahat that uses Claude stays quiet, for every school. New CBSE circulars wait up to 14 days and are read in the first morning after it is back.",
      "Add credit, or raise the limit, in the Claude Console under Billing: https://platform.claude.com/",
      "Rahat's clock sends this at most once a day.",
    ].join("\n\n"),
  },
  setup: {
    subject: "Claude is refusing Rahat's Anthropic key or account",
    text: [
      "Claude is refusing calls Rahat makes because of its Anthropic key or account: the key is wrong or was revoked, the account is closed, or the key may not use something Rahat asks for, such as a model.",
      "Until it is put right, what Rahat does with Claude may stay quiet, for every school. New CBSE circulars wait up to 14 days and are read in the first morning after it works again.",
      "Check the key and the account in the Claude Console: https://platform.claude.com/ Rahat's own copy of the key is ANTHROPIC_API_KEY in Vercel's Production settings; a new one works from the next deployment.",
      "Rahat's clock sends this at most once a day.",
    ].join("\n\n"),
  },
};

/** Whose account to look at: another account's credit does not help this key. */
function whichAccount(ids: string[]): string {
  const where = "The Console shows an account's ID under Settings, Organization.";
  if (ids.length === 0) return `First check that the account open in the Console is the one Rahat's key belongs to: another account does not count. ${where}`;
  return `Rahat's key belongs to the Anthropic organization ${ids.join(" and ")}: look at that account, since another one does not count. ${where}`;
}

export async function runClaudeCreditWatch(db: Db, deps: ClaudeCreditDeps): Promise<ClaudeCreditWatch> {
  const watch: ClaudeCreditWatch = { refused: deps.refused, dayUnread: false, emailed: [], emailFailed: [] };
  const met = WARNED.filter((kind) => deps.refused[kind] > 0);
  if (met.length === 0) return watch;

  const today = todayInIndia(deps.now);
  const earlier = await db.from("clock_runs").select("claudeCredit:summary->claudeCredit").gte("started_at", `${today}T00:00:00+05:30`);
  if (earlier.error) {
    console.error("[clock] reading today's runs for the Claude credit warning failed:", earlier.error.code, earlier.error.message);
    return { ...watch, dayUnread: true };
  }
  const told = new Set((earlier.data ?? []).flatMap((r) => (r.claudeCredit as Partial<ClaudeCreditWatch> | null)?.emailed ?? []));
  const due = met.filter((kind) => !told.has(kind));
  if (due.length === 0) return watch;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SendEmailResult>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, skipped: false, error: "too late for this run" }), Math.max(0, deps.endBy - Date.now()));
  });
  // The day's key: when an email went but this run could not record it, Resend
  // drops the next hour's instead of sending a second.
  const sent = await Promise.all(
    due.map((kind) => Promise.race([deps.send({ to: teamEmail(deps.env), subject: EMAILS[kind].subject, text: `${EMAILS[kind].text}\n\n${whichAccount(deps.organizations)}`, idempotencyKey: `claude-${kind}/${today}` }), late])),
  ).finally(() => clearTimeout(timer));
  // The words name the account, so a repeat may differ: Resend's 409 says the day's email went.
  const went = sent.map((result) => result.ok || alreadySent(result));
  sent.forEach((result, i) => {
    if (!result.ok && !went[i]) console.error(`[clock] emailing the Claude ${due[i]} warning failed:`, result.skipped ? "no email key" : result.error);
  });
  return { ...watch, emailed: due.filter((_, i) => went[i]), emailFailed: due.filter((_, i) => !went[i]) };
}

/** How the watch went. The refused calls themselves count in the parts that made them. */
export function claudeCreditOutcome(watch: ClaudeCreditWatch): "ok" | "failed" {
  return watch.dayUnread || watch.emailFailed.length > 0 ? "failed" : "ok";
}

/** Whether there was anything to warn about, so an idle hour does not count in the run's outcome. */
export function claudeCreditHadWork(watch: ClaudeCreditWatch): boolean {
  return watch.refused.credit + watch.refused.setup > 0;
}
