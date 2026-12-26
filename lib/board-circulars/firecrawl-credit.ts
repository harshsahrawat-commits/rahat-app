/**
 * The warning about the credit CBSE's daily check runs on (#1820;
 * docs/operations.md, "Rahat's clock"). Firecrawl fetches CBSE's page for
 * Rahat, and its account is shared with other work, so credit can go quickly.
 * From 23 to 26 December 2026 it refused every check and nobody was told.
 *
 * Once a day, right after that check, the clock asks Firecrawl how many
 * credits are left and emails the Rahat team, one email a day at most, when:
 *
 *   - Firecrawl refused the check for want of credit, or refused the key or
 *     the request;
 *   - credit is low, so there is time to act before the check stops;
 *   - the credit cannot be read, so the warning would be blind.
 *
 * A refusal is never told as an empty account: on 26 December the account
 * showed 1,000 credits while the check was refused, so the email gives
 * Firecrawl's own count beside the refusal. Firecrawl gives one total, not
 * the month's credits apart from a one-time grant.
 *
 * What was read, met and sent is kept in the run's clock_runs summary, and the
 * day's earlier summaries say what is done, so no table is needed. No email
 * carries the key. Nothing here throws.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { alreadySent, type SendEmailInput, type SendEmailResult } from "@/lib/email/resend";
import { todayInIndia } from "@/lib/attendance/register";
import { longDate, teamEmail } from "@/lib/memory/credit-watch";
import type { FirecrawlRefusal } from "./firecrawl";
import { CHECK_FROM_HOUR, hourInIndia } from "./watch";

type Db = SupabaseClient<Database>;

/** Read 26 December 2026: https://docs.firecrawl.dev/api-reference/endpoint/credit-usage */
const CREDIT_URL = "https://api.firecrawl.dev/v2/team/credit-usage";

/** Never warned later than this: CBSE's busiest day takes 16 credits, so about a week of them. */
const LOW_AT_LEAST = 100;

export type FirecrawlReading =
  | { kind: "read"; remaining: number; plan: number | null; periodEnds: string | null }
  | { kind: "unreadable"; reason: string };

/** Firecrawl answered, but not with a number of credits. */
const NO_BALANCE = "no balance";

/** The account's credits left, or why they could not be read. */
export async function readFirecrawlCredit(key: string, fetchFn: typeof fetch = fetch, timeoutMs = 10_000): Promise<FirecrawlReading> {
  try {
    const res = await fetchFn(CREDIT_URL, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { kind: "unreadable", reason: String(res.status) };
    const data = ((await res.json()) as { data?: Record<string, unknown> } | null)?.data;
    const remaining = data?.remainingCredits;
    if (typeof remaining !== "number" || !Number.isFinite(remaining)) return { kind: "unreadable", reason: NO_BALANCE };
    return {
      kind: "read",
      remaining,
      plan: typeof data?.planCredits === "number" ? data.planCredits : null,
      periodEnds: typeof data?.billingPeriodEnd === "string" ? data.billingPeriodEnd : null,
    };
  } catch (error) {
    // An answer that is not JSON holds no balance either.
    if (error instanceof SyntaxError) return { kind: "unreadable", reason: NO_BALANCE };
    // The error may name the request; only the fact of it is kept.
    return { kind: "unreadable", reason: "network" };
  }
}

type WarningKind = FirecrawlRefusal["kind"] | "low" | "cannot_read";

export type FirecrawlCreditWatch = {
  /** The day's reading is done, and any warning it called for was emailed. */
  checked: boolean;
  remaining: number | null;
  plan: number | null;
  periodEnds: string | null;
  /** How Firecrawl refused CBSE's page or a circular's PDF in this run, with its own words for it. */
  refused: FirecrawlRefusal | null;
  /** Why the credit could not be read: the HTTP status, "no balance" or "network". */
  unreadable: string | null;
  /** The day's earlier runs could not be read, so nothing was read or sent. */
  dayUnread: boolean;
  emailed: WarningKind | null;
  emailFailed: boolean;
};

export type FirecrawlCreditDeps = {
  key: string | null;
  /** What this run's check of CBSE's page met (takeFirecrawlRefusal). */
  refusal: FirecrawlRefusal | null;
  now: Date;
  env: Record<string, string | undefined>;
  read: (key: string) => Promise<FirecrawlReading>;
  send: (email: SendEmailInput) => Promise<SendEmailResult>;
  /** Nothing starts at or after this moment (ms); the next hour does it. */
  stopBy: number;
};

/** The longest the run waits for the email: the parts after it still have work to do. */
const SEND_MS = 15_000;

/**
 * Whether the credit stays unreadable until someone acts: Firecrawl refused the
 * request, or its answer no longer holds the number. A slow, busy or failing
 * Firecrawl (408, 429, 5xx, no answer) passes by itself.
 */
const staysUnreadable = (reason: string) => reason === NO_BALANCE || (/^4\d\d$/.test(reason) && reason !== "408" && reason !== "429");

const count = (n: number) => Math.floor(n).toLocaleString("en-US");

export async function runFirecrawlCreditWatch(db: Db, deps: FirecrawlCreditDeps): Promise<FirecrawlCreditWatch> {
  const watch: FirecrawlCreditWatch = {
    checked: false,
    remaining: null,
    plan: null,
    periodEnds: null,
    refused: deps.refusal,
    unreadable: null,
    dayUnread: false,
    emailed: null,
    emailFailed: false,
  };
  if (!deps.key || hourInIndia(deps.now) < CHECK_FROM_HOUR || Date.now() >= deps.stopBy) return watch;

  const today = todayInIndia(deps.now);
  const earlier = await db.from("clock_runs").select("firecrawlCredit:summary->firecrawlCredit").gte("started_at", `${today}T00:00:00+05:30`);
  if (earlier.error) {
    console.error("[clock] reading today's runs for the Firecrawl credit warning failed:", earlier.error.code, earlier.error.message);
    return { ...watch, dayUnread: true };
  }
  const done = (earlier.data ?? []).map((r) => (r.firecrawlCredit ?? {}) as Partial<FirecrawlCreditWatch>);
  if (done.some((c) => c.emailed)) return watch;
  // The page is fetched once a day, so a refusal whose email did not go is
  // found in the hour that met it. One met after the day's reading, when an
  // earlier hour could not look at CBSE at all, is still told.
  const refused = watch.refused ?? done.find((c) => c.refused)?.refused ?? null;
  if (!refused && done.some((c) => c.checked === true)) return watch;

  const reading = await deps.read(deps.key);
  if (reading.kind === "read") Object.assign(watch, { remaining: reading.remaining, plan: reading.plan, periodEnds: reading.periodEnds });
  else {
    watch.unreadable = reading.reason;
    console.error(`[clock] reading Firecrawl's credit failed: ${reading.reason}`);
  }

  const warning = warningFor(refused, reading);
  if (!warning) {
    // A reading that failed in passing is tried again the next hour.
    return { ...watch, checked: reading.kind === "read" };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SendEmailResult>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, skipped: false, error: "no answer in time" }), SEND_MS);
  });
  const email = {
    to: teamEmail(deps.env),
    subject: warning.subject,
    text: `${warning.text}\n\nFirecrawl's Usage and API Keys pages: https://www.firecrawl.dev/app\n\nRahat's clock sends at most one such email a day.`,
    // The day's key for this warning: when it went but the run could not record it, Resend drops the next hour's.
    // The kind is in it, so a repeat dropped is always the same warning, never another one.
    idempotencyKey: `firecrawl-${warning.kind}/${today}`,
  };
  const sent = await Promise.race([deps.send(email), late]).finally(() => clearTimeout(timer));
  if (!sent.ok && !alreadySent(sent)) {
    console.error("[clock] emailing the Firecrawl credit warning failed:", sent.skipped ? "no email key" : sent.error);
    return { ...watch, emailFailed: true };
  }
  return { ...watch, checked: true, emailed: warning.kind };
}

/** The one thing to tell the team today, the most pressing first, or null. */
function warningFor(refused: FirecrawlRefusal | null, reading: FirecrawlReading): { kind: WarningKind; subject: string; text: string } | null {
  const low = reading.kind === "read" && reading.remaining < Math.max(LOW_AT_LEAST, (reading.plan ?? 0) / 4);
  const waits = "New circulars wait, and the first check that works picks up those dated in the 30 days before it.";
  const missed = refused?.what === "file" ? "A CBSE circular could not be fetched" : "CBSE's page could not be checked";
  const words = refused?.said ? `\n\nFirecrawl's own words: ${refused.said}` : "";
  if (refused?.kind === "key_refused") {
    return {
      kind: refused.kind,
      subject: `${missed}: Firecrawl refused Rahat's key`,
      text: `${missed}: Firecrawl, which fetches both for Rahat, refused Rahat's key. ${waits}${words}\n\nRahat's copy of the key is FIRECRAWL_API_KEY in Vercel's Production settings; a new one works from the next deployment.`,
    };
  }
  if (refused?.kind === "not_allowed") {
    return {
      kind: refused.kind,
      // A PDF refused each day must not hide credit running low.
      subject: `${missed}: Firecrawl refused the request${low ? ", and credit is low" : ""}`,
      text: `${missed}: Firecrawl, which fetches both for Rahat, does not allow the request. The key, the plan or the site can be the reason.${reading.kind === "read" ? ` The key itself still works: Rahat read the account's credit with it, and ${count(reading.remaining)} credits are left.` : ""} ${waits}${words}`,
    };
  }
  const ends = reading.kind === "read" && reading.periodEnds ? longDate(reading.periodEnds.slice(0, 10)) : null;
  const plan = reading.kind === "read" && reading.plan ? ` The plan gives ${count(reading.plan)} for each period${ends ? `, and this one ends on ${ends}` : ""}.` : "";
  if (refused) {
    const seen =
      reading.kind !== "read"
        ? "Rahat could not read how many credits are left."
        : reading.remaining > 0
          ? `Firecrawl's own count says ${count(reading.remaining)} credits are left, so the account may not be empty: a limit set on Rahat's key, or credits that do not count for this use, can refuse it too.${plan}`
          : `Firecrawl's own count says no credits are left.${plan}`;
    return {
      kind: refused.kind,
      subject: `${missed}: Firecrawl refused for want of credit`,
      text: `${missed}: Firecrawl, which fetches both for Rahat, refused for want of credit. ${waits}\n\n${seen}${words}`,
    };
  }
  if (reading.kind === "unreadable") {
    if (!staysUnreadable(reading.reason)) return null;
    const why = reading.reason === NO_BALANCE ? "Firecrawl answered, but without the number of credits, so its answer may have changed" : `Firecrawl answered ${reading.reason}`;
    return {
      kind: "cannot_read",
      subject: "Rahat cannot read Firecrawl's credit",
      text: `Rahat could not read how many Firecrawl credits are left (${why}), so it cannot warn before the check of CBSE's page stops.`,
    };
  }
  if (!low) return null;
  return {
    kind: "low",
    subject: "Credit for checking CBSE's page is low",
    text: `Firecrawl, which fetches CBSE's page for Rahat, has ${count(reading.remaining)} credits left.${plan} Rahat's check takes about 2 a day; anything else on the same account uses them too. When they are gone, new CBSE circulars stop reaching Rahat.`,
  };
}

/** How the watch went: failed when it could not read what it needed or its email did not go. */
export function firecrawlCreditOutcome(watch: FirecrawlCreditWatch): "ok" | "failed" {
  return watch.dayUnread || watch.unreadable !== null || watch.emailFailed ? "failed" : "ok";
}

/** Whether the watch did anything this hour, so an idle hour does not count in the run's outcome. */
export function firecrawlCreditHadWork(watch: FirecrawlCreditWatch): boolean {
  return watch.checked || watch.dayUnread || watch.unreadable !== null || watch.emailFailed;
}

/** Whether the next hour needs what this run met or did, so it is saved at once. */
export function firecrawlCreditToKeep(watch: FirecrawlCreditWatch): boolean {
  return firecrawlCreditHadWork(watch) || watch.refused !== null;
}
