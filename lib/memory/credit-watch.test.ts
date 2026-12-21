import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { SendEmailInput, SendEmailResult } from "@/lib/email/resend";
import { creditOutcome, lowLine, readCredit, runCreditWatch, type CreditReading, type CreditWatchDeps } from "./credit-watch";

/**
 * The warning before Supermemory's credits run out (#452; the build plan's
 * guard rail 3): once a day the clock reads the balance and emails the Rahat
 * team when it is low, emails the day Supermemory first refuses a copy for
 * want of credit, and reminds in the week before the Scale plan ends. Each
 * kind of warning goes at most once an India day. The earlier runs of the day
 * are a fake of clock_runs; the read and the email are stand-ins.
 */

const KEY = "sm_test_key_never_in_an_email";

/** 22 December 2026 at the given hour in India (UTC+5:30). */
const at = (hour: number, day = 22) => new Date(Date.UTC(2026, 11, day, hour - 5, 30 - 30));

function fakeDb(earlier: Array<Record<string, unknown>>, error: { code: string; message: string } | null = null) {
  const gte = vi.fn(async () => (error ? { data: null, error } : { data: earlier.map((credit) => ({ summary: { credit } })), error: null }));
  const select = vi.fn(() => ({ gte }));
  const from = vi.fn(() => ({ select }));
  return { db: { from } as unknown as SupabaseClient<Database>, from, gte };
}

function deps(over: Partial<CreditWatchDeps> & { reading?: CreditReading } = {}) {
  const read = vi.fn<(key: string) => Promise<CreditReading>>(async () => over.reading ?? ({ kind: "read", balance: 400, plan: "scale", resetDate: "2027-01-01T00:00:00.000Z" } as CreditReading));
  const send = vi.fn<(email: SendEmailInput) => Promise<SendEmailResult>>(async () => ({ ok: true }));
  return {
    read,
    send,
    all: {
      key: KEY,
      outOfCredit: 0,
      now: at(9),
      env: {},
      read,
      send,
      ...over,
    } as CreditWatchDeps,
  };
}

describe("Warning the Rahat team before Supermemory's credits run out", () => {
  it("On 22 December at 9 AM, with $120 left of the Scale plan's $600, the clock emails the Rahat team that credit is low", async () => {
    const { db } = fakeDb([]);
    const d = deps({ reading: { kind: "read", balance: 120, plan: "scale", resetDate: "2027-01-01T00:00:00.000Z" } });
    const watch = await runCreditWatch(db, d.all);
    expect(d.read).toHaveBeenCalledWith(KEY);
    expect(d.send).toHaveBeenCalledTimes(1);
    const email = d.send.mock.calls[0][0];
    expect(email.to).toBe("harsh@userahat.com");
    expect(email.subject).toBe("Supermemory credit is low");
    expect(email.text).toContain("$120.00");
    expect(watch).toMatchObject({ checked: true, balance: 120, emailed: ["low"], emailFailed: false });
  });

  it("With $400 left of the Scale plan's $600, nobody is emailed", async () => {
    const { db } = fakeDb([]);
    const d = deps();
    const watch = await runCreditWatch(db, d.all);
    expect(d.send).not.toHaveBeenCalled();
    expect(watch).toMatchObject({ checked: true, balance: 400, emailed: [] });
  });

  it("Before 9 AM in India the balance is not read", async () => {
    const { db } = fakeDb([]);
    const d = deps({ now: at(8) });
    const watch = await runCreditWatch(db, d.all);
    expect(d.read).not.toHaveBeenCalled();
    expect(watch.checked).toBe(false);
  });

  it("A balance read at 9 AM is not read again at 10 AM the same day", async () => {
    const { db } = fakeDb([{ checked: true, emailed: [] }]);
    const d = deps({ now: at(10) });
    await runCreditWatch(db, d.all);
    expect(d.read).not.toHaveBeenCalled();
  });

  it("A low balance emailed at 9 AM is emailed again the next day at 9 AM while it is still low", async () => {
    const low: CreditReading = { kind: "read", balance: 90, plan: "scale", resetDate: null };
    const { db, gte } = fakeDb([]);
    const d = deps({ now: at(9, 23), reading: low });
    await runCreditWatch(db, d.all);
    expect(gte).toHaveBeenCalledWith("started_at", "2026-12-23T00:00:00+05:30");
    expect(d.send).toHaveBeenCalledTimes(1);
  });

  it("When Supermemory refuses a copy for want of credit at 2 PM, the Rahat team is emailed that credit has run out", async () => {
    const { db } = fakeDb([{ checked: true, emailed: [] }]);
    const d = deps({ now: at(14), outOfCredit: 1 });
    const watch = await runCreditWatch(db, d.all);
    expect(d.read).not.toHaveBeenCalled();
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(d.send.mock.calls[0][0].subject).toBe("Supermemory credit has run out");
    expect(watch.emailed).toEqual(["ran_out"]);
  });

  it("A second refusal at 3 PM the same day sends no second email", async () => {
    const { db } = fakeDb([{ checked: true, emailed: [] }, { emailed: ["ran_out"] }]);
    const d = deps({ now: at(15), outOfCredit: 3 });
    const watch = await runCreditWatch(db, d.all);
    expect(d.send).not.toHaveBeenCalled();
    expect(watch.emailed).toEqual([]);
  });

  it("A refusal the same day as a low-credit email still sends the run-out email", async () => {
    const { db } = fakeDb([{ checked: true, emailed: ["low"] }]);
    const d = deps({ now: at(16), outOfCredit: 1 });
    const watch = await runCreditWatch(db, d.all);
    expect(watch.emailed).toEqual(["ran_out"]);
  });

  it("Seven days before the Scale plan ends on 29 December, the email reminds the team to choose the plan after it", async () => {
    const { db } = fakeDb([]);
    const d = deps({ env: { SUPERMEMORY_PLAN_ENDS: "2026-12-29" } });
    const watch = await runCreditWatch(db, d.all);
    expect(watch.emailed).toEqual(["plan_ending"]);
    const email = d.send.mock.calls[0][0];
    expect(email.subject).toBe("Supermemory's plan ends on 29 December 2026");
  });

  it("Eight days before the Scale plan ends, and the day after it ended, there is no reminder", async () => {
    for (const ends of ["2026-12-30", "2026-12-21"]) {
      const { db } = fakeDb([]);
      const d = deps({ env: { SUPERMEMORY_PLAN_ENDS: ends } });
      await runCreditWatch(db, d.all);
      expect(d.send).not.toHaveBeenCalled();
    }
  });

  it("Low credit and the plan's end on the same morning go in one email", async () => {
    const { db } = fakeDb([]);
    const d = deps({ env: { SUPERMEMORY_PLAN_ENDS: "2026-12-25" }, reading: { kind: "read", balance: 10, plan: "scale", resetDate: null } });
    const watch = await runCreditWatch(db, d.all);
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(watch.emailed).toEqual(["low", "plan_ending"]);
  });

  it("When the balance cannot be read for a moment (the network), nobody is emailed and the run says why", async () => {
    const { db } = fakeDb([]);
    const d = deps({ reading: { kind: "unreadable", reason: "network" } });
    const watch = await runCreditWatch(db, d.all);
    expect(d.send).not.toHaveBeenCalled();
    expect(watch).toMatchObject({ checked: true, balance: null, unreadable: "network" });
    expect(creditOutcome(watch)).toBe("failed");
  });

  it("When Supermemory refuses the key (403) or the address is gone (404, 410), the Rahat team is told that Rahat cannot read the balance", async () => {
    for (const reason of ["403", "404", "410"]) {
      const { db } = fakeDb([]);
      const d = deps({ reading: { kind: "unreadable", reason } });
      const watch = await runCreditWatch(db, d.all);
      expect(watch.emailed).toEqual(["cannot_read"]);
      expect(d.send.mock.calls[0]![0].subject).toBe("Rahat cannot read Supermemory's credit");
      expect(d.send.mock.calls[0]![0].text).toContain(reason);
    }
  });

  it("A plan end that is not a real day, or a reset date Supermemory sends in another form, never stops the clock", async () => {
    const { db } = fakeDb([]);
    const d = deps({ env: { SUPERMEMORY_PLAN_ENDS: "2026-12-32" }, reading: { kind: "read", balance: 2, plan: "scale", resetDate: "1735689600" } });
    const watch = await runCreditWatch(db, d.all);
    expect(watch.emailed).toEqual(["low"]);
    expect(d.send.mock.calls[0]![0].text).not.toContain("renewed");
  });

  it("Without Rahat's Supermemory key nothing is read or sent", async () => {
    const { db, from } = fakeDb([]);
    const d = deps({ key: null });
    const watch = await runCreditWatch(db, d.all);
    expect(from).not.toHaveBeenCalled();
    expect(d.read).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
    expect(watch.checked).toBe(false);
  });

  it("When the day's earlier runs cannot be read, nothing is read or sent, so nobody is emailed twice", async () => {
    const { db } = fakeDb([], { code: "42501", message: "permission denied" });
    const d = deps({ outOfCredit: 1 });
    const watch = await runCreditWatch(db, d.all);
    expect(d.read).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
    expect(creditOutcome(watch)).toBe("failed");
  });

  it("A team address in RAHAT_TEAM_EMAIL receives the warning in place of the owner's", async () => {
    const { db } = fakeDb([]);
    const d = deps({ env: { RAHAT_TEAM_EMAIL: "team@userahat.com" }, reading: { kind: "read", balance: 1, plan: "scale", resetDate: null } });
    await runCreditWatch(db, d.all);
    expect(d.send.mock.calls[0][0].to).toBe("team@userahat.com");
  });

  it("No warning email carries the key", async () => {
    const { db } = fakeDb([]);
    const d = deps({ outOfCredit: 1, env: { SUPERMEMORY_PLAN_ENDS: "2026-12-25" }, reading: { kind: "read", balance: 1, plan: "scale", resetDate: null } });
    await runCreditWatch(db, d.all);
    expect(JSON.stringify(d.send.mock.calls)).not.toContain(KEY);
  });

  it("An email that fails to send is not counted as sent, so the next hour tries again", async () => {
    const { db } = fakeDb([]);
    const d = deps({ outOfCredit: 1 });
    d.send.mockResolvedValueOnce({ ok: false, skipped: false, error: "network" });
    const watch = await runCreditWatch(db, d.all);
    expect(watch).toMatchObject({ emailed: [], emailFailed: true });
    expect(creditOutcome(watch)).toBe("failed");
  });
});

describe("Where credit counts as low", () => {
  it("A quarter of the plan's monthly credit: $150 on Scale, $5 on Pro, and $25 when the plan is not known", () => {
    expect(lowLine("scale")).toBe(150);
    expect(lowLine("api_scale")).toBe(150);
    expect(lowLine("pro")).toBe(5);
    expect(lowLine(null)).toBe(25);
    expect(lowLine("enterprise")).toBe(25);
  });
});

describe("Reading Supermemory's credit balance", () => {
  it("Reads the balance, plan and reset date from Supermemory's billing summary with Rahat's key", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ plan: "scale", credits: { balance: 412.5, label: "USD" }, resetDate: "2027-01-01T00:00:00.000Z" }), { status: 200 }),
    );
    const reading = await readCredit(KEY, fetchFn as unknown as typeof fetch);
    expect(reading).toEqual({ kind: "read", balance: 412.5, plan: "scale", resetDate: "2027-01-01T00:00:00.000Z" });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.supermemory.ai/v3/auth/billing");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
  });

  it("A key that may not read billing (403) or an address that is gone (404) is unreadable, with the status as the reason", async () => {
    for (const status of [403, 404]) {
      const reading = await readCredit(KEY, (async () => new Response("{}", { status })) as unknown as typeof fetch);
      expect(reading).toEqual({ kind: "unreadable", reason: String(status) });
    }
  });

  it("An answer without a numeric balance is unreadable", async () => {
    const reading = await readCredit(KEY, (async () => new Response(JSON.stringify({ plan: "scale" }), { status: 200 })) as unknown as typeof fetch);
    expect(reading).toEqual({ kind: "unreadable", reason: "no balance" });
  });

  it("A network failure is unreadable and never throws", async () => {
    const reading = await readCredit(KEY, (async () => {
      throw new Error(`boom ${KEY}`);
    }) as unknown as typeof fetch);
    expect(reading).toEqual({ kind: "unreadable", reason: "network" });
  });
});

describe("A morning warning that could not be emailed", () => {
  it("Is tried again the next hour: the day's balance check does not count as done", async () => {
    const { db } = fakeDb([]);
    const d = deps({ reading: { kind: "read", balance: 3, plan: "scale", resetDate: null } });
    d.send.mockResolvedValueOnce({ ok: false, skipped: false, error: "network" });
    const watch = await runCreditWatch(db, d.all);
    expect(watch).toMatchObject({ checked: false, emailed: [], emailFailed: true });
  });
});
