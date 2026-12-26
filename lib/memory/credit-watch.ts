/**
 * The warning before Supermemory's credits run out (#452; docs/build-plan.md,
 * "Guard rails for one Supermemory account", rail 3; docs/operations.md,
 * "Rahat's clock"). One Supermemory account serves the coding agents and the
 * schools, so a heavy coding session could use up the credit and quietly stop
 * schools' search and "Related". Each hour, right after memory's own work,
 * Rahat's clock runs this:
 *
 *   - Once a day, from 9 AM in India, it reads the credit balance from
 *     Supermemory's billing summary (GET /v3/auth/billing, Supermemory's
 *     "Billing & usage" page, read 21 December 2026; it needs an owner's or
 *     admin's key, a scoped key is refused with 403). Below a quarter of the
 *     plan's monthly credit it emails the Rahat team.
 *   - Any hour, when Supermemory refused a copy for want of credit (a 402,
 *     counted by lib/memory/clock.ts), it emails that the credit has run out.
 *   - In the seven days before SUPERMEMORY_PLAN_ENDS (the last day of the
 *     startup programme's Scale plan), the morning's email reminds the team to
 *     choose the plan after it.
 *
 * Each kind of warning goes at most once an India day. What was read and sent
 * is kept in the run's own clock_runs summary (counts and kinds only), saved
 * by the route as soon as this returns so a run that dies later keeps it, and the
 * day's earlier summaries say what is already done, so no new table is needed.
 * When those cannot be read nothing is sent, so nobody is emailed twice.
 *
 * The email goes to RAHAT_TEAM_EMAIL, or the owner's address that already
 * receives replies to Rahat's emails. It says the balance and what to do; it
 * never carries the key. Nothing here throws.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { SendEmailInput, SendEmailResult } from "@/lib/email/resend";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import { hourInIndia } from "@/lib/board-circulars/watch";

type Db = SupabaseClient<Database>;

const BILLING_URL = "https://api.supermemory.ai/v3/auth/billing";

/** The hour in India from which the day's balance is read: the start of the owner's working day. */
export const CHECK_FROM_HOUR = 9;

/** How many days before the plan's last day the reminder starts. */
export const PLAN_REMINDER_DAYS = 7;

/** The owner's address, which already receives replies to Rahat's emails (lib/email/resend.ts). */
const OWNER_EMAIL = "harsh@userahat.com";

/** Where the clock's warnings to the Rahat team go. */
export function teamEmail(env: Record<string, string | undefined>): string {
  return env.RAHAT_TEAM_EMAIL?.trim() || OWNER_EMAIL;
}

/**
 * Each plan's monthly credit in US dollars (Supermemory's "Billing & usage"
 * page, 21 December 2026). Product ids carry an "api_" in front.
 */
const MONTHLY_CREDIT: Record<string, number> = { free: 5, pro: 20, max: 130, scale: 600 };

/** Below this many dollars the credit counts as low when the plan is unknown or has no fixed credit. */
const LOW_WHEN_UNKNOWN = 25;

/** The balance under which credit counts as low: a quarter of the plan's monthly credit. */
export function lowLine(plan: string | null): number {
  const name = (plan ?? "").toLowerCase().replace(/^api_/, "");
  const monthly = MONTHLY_CREDIT[name];
  return monthly === undefined ? LOW_WHEN_UNKNOWN : monthly / 4;
}

export type CreditReading =
  | { kind: "read"; balance: number; plan: string | null; resetDate: string | null }
  | { kind: "unreadable"; reason: string };

/** The balance from Supermemory's billing summary, or why it could not be read. Never throws. */
export async function readCredit(key: string, fetchFn: typeof fetch = fetch, timeoutMs = 10_000): Promise<CreditReading> {
  try {
    const res = await fetchFn(BILLING_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { kind: "unreadable", reason: String(res.status) };
    const body = (await res.json()) as { plan?: unknown; credits?: { balance?: unknown }; resetDate?: unknown };
    const balance = body?.credits?.balance;
    if (typeof balance !== "number" || !Number.isFinite(balance)) return { kind: "unreadable", reason: "no balance" };
    return {
      kind: "read",
      balance,
      plan: typeof body.plan === "string" ? body.plan : null,
      resetDate: typeof body.resetDate === "string" ? body.resetDate : null,
    };
  } catch {
    // The error may name the request; only the fact of it is kept.
    return { kind: "unreadable", reason: "network" };
  }
}

export type CreditWarningKind = "low" | "ran_out" | "plan_ending" | "cannot_read";

export type CreditWatch = {
  /** The day's balance check was done in this run (once a day): read or tried, and any warning it found emailed. */
  checked: boolean;
  /** The balance in dollars, to the cent, when it was read. */
  balance: number | null;
  /** Why the balance could not be read: the HTTP status, "no balance" or "network". */
  unreadable: string | null;
  /** The day's earlier runs could not be read, so nothing was read or sent. */
  dayUnread: boolean;
  /** The kinds of warning emailed in this run. */
  emailed: CreditWarningKind[];
  emailFailed: boolean;
};

export type CreditWatchDeps = {
  /** Rahat's Supermemory key (productKey), or null: then nothing is done. */
  key: string | null;
  /** Copies Supermemory refused for want of credit in this run's memory work. */
  outOfCredit: number;
  now: Date;
  env: Record<string, string | undefined>;
  read: (key: string) => Promise<CreditReading>;
  send: (email: SendEmailInput) => Promise<SendEmailResult>;
};

const idle = (): CreditWatch => ({ checked: false, balance: null, unreadable: null, dayUnread: false, emailed: [], emailFailed: false });

/** "29 December 2026" from "2026-12-29", or null when it is not a real day (2026-12-32). */
export function longDate(day: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

/** Statuses that mean the read will keep failing until someone acts: the key may not read billing, or the address is gone. */
const LASTING_REFUSALS = new Set(["401", "403", "404", "410"]);

const dollars = (n: number) => `$${n.toFixed(2)}`;

export async function runCreditWatch(db: Db, deps: CreditWatchDeps): Promise<CreditWatch> {
  const watch = idle();
  if (!deps.key) return watch;

  const today = todayInIndia(deps.now);
  const earlier = await db.from("clock_runs").select("summary").gte("started_at", `${today}T00:00:00+05:30`);
  if (earlier.error) {
    console.error("[clock] reading today's runs for the credit warning failed:", earlier.error.code, earlier.error.message);
    watch.dayUnread = true;
    return watch;
  }
  const done = (earlier.data ?? []).map((r) => ((r.summary ?? {}) as { credit?: Partial<CreditWatch> }).credit ?? {});
  const checkedToday = done.some((c) => c.checked === true);
  const emailedToday = new Set(done.flatMap((c) => (Array.isArray(c.emailed) ? c.emailed : [])));

  const due: CreditWarningKind[] = [];
  let planEndsOn: string | null = null;
  const lines: string[] = [];

  if (deps.outOfCredit > 0) {
    due.push("ran_out");
    lines.push(
      "Supermemory refused to save a copy of a school's memory because the credit has run out. Saving in Rahat still works, but search and \"Related\" stay quiet until credit is added. The copies that wait are sent by the clock once it is.",
    );
  }

  if (!checkedToday && hourInIndia(deps.now) >= CHECK_FROM_HOUR) {
    watch.checked = true;
    const reading = await deps.read(deps.key);
    if (reading.kind === "read") {
      watch.balance = Math.round(reading.balance * 100) / 100;
      if (reading.balance < lowLine(reading.plan)) {
        due.push("low");
        const renewed = reading.resetDate ? longDate(reading.resetDate.slice(0, 10)) : null;
        const reset = renewed ? ` The month's credit is renewed on ${renewed}.` : "";
        lines.push(
          `Supermemory's credit is low: ${dollars(reading.balance)} left${reading.plan ? ` on the ${reading.plan} plan` : ""}.${reset} Add credit in Supermemory's console before it runs out, or search and "Related" in Rahat go quiet.`,
        );
      }
    } else {
      watch.unreadable = reading.reason;
      console.error(`[clock] reading Supermemory's credit balance failed: ${reading.reason}`);
      // A refusal that will repeat every day means the warning cannot see the
      // balance at all, so the team is told rather than left with a log line.
      if (LASTING_REFUSALS.has(reading.reason)) {
        due.push("cannot_read");
        lines.push(
          `Rahat could not read Supermemory's credit balance (Supermemory answered ${reading.reason}), so it cannot warn before the credit runs out. A 401 or 403 means Rahat's Supermemory key may not read billing: replace it with an owner's or admin's key. A 404 or 410 means Supermemory moved its billing address: docs/operations.md, "Rahat's clock", says where to look.`,
        );
      }
    }

    const ends = deps.env.SUPERMEMORY_PLAN_ENDS?.trim() ?? "";
    const endsOn = longDate(ends);
    if (ends && !endsOn) console.error("[clock] SUPERMEMORY_PLAN_ENDS is not a day written YYYY-MM-DD; no reminder");
    if (endsOn && today >= addDays(ends, -PLAN_REMINDER_DAYS) && today <= ends) {
      due.push("plan_ending");
      lines.push(`Supermemory's plan ends on ${endsOn}. Choose the plan to move to after it, so Rahat's memory keeps its credit.`);
      planEndsOn = endsOn;
    }
  }

  const fresh = due.filter((k) => !emailedToday.has(k));
  if (fresh.length === 0) return watch;
  const text = due
    .map((k, i) => ({ k, line: lines[i] }))
    .filter(({ k }) => fresh.includes(k))
    .map(({ line }) => line);

  const subject = fresh.includes("ran_out")
    ? "Supermemory credit has run out"
    : fresh.includes("low")
      ? "Supermemory credit is low"
      : fresh.includes("cannot_read")
        ? "Rahat cannot read Supermemory's credit"
        : `Supermemory's plan ends on ${planEndsOn}`;
  const to = teamEmail(deps.env);
  const sent = await deps.send({
    to,
    subject,
    text: `${text.join("\n\n")}\n\nConsole: https://console.supermemory.ai/\n\nRahat's clock sends this at most once a day for each kind of warning.`,
  });
  if (sent.ok) watch.emailed = fresh;
  else {
    watch.emailFailed = true;
    // A morning warning that did not go is tried again next hour with a fresh read.
    if (fresh.some((k) => k !== "ran_out")) watch.checked = false;
    console.error("[clock] emailing the credit warning failed:", sent.skipped ? "no email key" : sent.error);
  }
  return watch;
}

/** How the watch went: failed when it could not read what it needed or its email did not go. */
export function creditOutcome(watch: CreditWatch): "ok" | "failed" {
  return watch.dayUnread || watch.unreadable !== null || watch.emailFailed ? "failed" : "ok";
}

/** Whether the watch did anything this hour, so an idle hour does not count in the run's outcome. */
export function creditHadWork(watch: CreditWatch): boolean {
  return watch.checked || watch.dayUnread || watch.emailed.length > 0 || watch.emailFailed;
}
