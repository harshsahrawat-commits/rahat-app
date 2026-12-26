import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { SendEmailInput, SendEmailResult } from "@/lib/email/resend";
import { firecrawlFile, firecrawlPage, takeFirecrawlRefusal } from "./firecrawl";
import {
  firecrawlCreditHadWork,
  firecrawlCreditOutcome,
  readFirecrawlCredit,
  runFirecrawlCreditWatch,
  type FirecrawlCreditDeps,
  type FirecrawlReading,
} from "./firecrawl-credit";

/**
 * The warning about the credit that checking CBSE's page runs on (#1820).
 * From 23 to 26 December 2026 Firecrawl refused the check every morning and
 * nobody on Rahat's team was told; the account still showed 1,000 credits.
 */

/** 27 December 2026 at the given hour in India (UTC+5:30). */
const at = (hour: number, minute = 37) => new Date(Date.UTC(2026, 11, 27, hour - 5, minute - 30));
const left = (remaining: number, plan: number | null = 1500): FirecrawlReading => ({ kind: "read", remaining, plan, periodEnds: "2026-12-30T00:00:00Z" });

function fakeDb(earlier: unknown[] = [], error: { code: string; message: string } | null = null) {
  const gte = vi.fn(async () => (error ? { data: null, error } : { data: earlier.map((firecrawlCredit) => ({ firecrawlCredit })), error: null }));
  const from = vi.fn(() => ({ select: vi.fn(() => ({ gte })) }));
  return { db: { from } as unknown as SupabaseClient<Database>, from, gte };
}

function deps(reading: FirecrawlReading, over: Partial<FirecrawlCreditDeps> = {}) {
  const send = vi.fn<(email: SendEmailInput) => Promise<SendEmailResult>>(async () => ({ ok: true }));
  const read = vi.fn(async () => reading);
  return { send, read, all: { key: "fc-secret", refusal: null, now: at(5), env: {}, read, send, stopBy: Date.now() + 60_000, ...over } as FirecrawlCreditDeps };
}
const NO_CREDIT = { kind: "ran_out" as const, what: "page" as const, said: "Insufficient credits to perform this request." };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Warning Rahat's team about the credit for checking CBSE's page", () => {
  it("On 27 December, with 300 of the month's 1,500 credits left, the Rahat team is told once that credit is low, before the check stops", async () => {
    const d = deps(left(300));
    const { db, gte } = fakeDb();
    const watch = await runFirecrawlCreditWatch(db, d.all);
    expect(gte).toHaveBeenCalledWith("started_at", "2026-12-27T00:00:00+05:30");
    expect(d.send).toHaveBeenCalledTimes(1);
    const email = d.send.mock.calls[0]![0];
    expect(email.to).toBe("harsh@userahat.com");
    expect(email.subject).toBe("Credit for checking CBSE's page is low");
    expect(email.text).toContain("300 credits");
    expect(email.text).toContain("30 December 2026");
    expect(email.idempotencyKey).toBe("firecrawl-low/2026-12-27");
    expect(watch).toMatchObject({ checked: true, remaining: 300, plan: 1500, emailed: "low" });

    const later = deps(left(290), { now: at(6) });
    expect(await runFirecrawlCreditWatch(fakeDb([null, watch]).db, later.all)).toMatchObject({ checked: false, emailed: null });
    expect(later.read).not.toHaveBeenCalled();
    expect(later.send).not.toHaveBeenCalled();
  });

  it("Counts credit as low under a quarter of the plan, and never lower than 100 credits, about a week of CBSE's busiest days", async () => {
    const emailedAt = async (remaining: number, plan: number | null) => (await runFirecrawlCreditWatch(fakeDb().db, deps(left(remaining, plan)).all)).emailed;
    expect(await emailedAt(375, 1500)).toBeNull();
    expect(await emailedAt(374, 1500)).toBe("low");
    expect(await emailedAt(100, 0)).toBeNull();
    expect(await emailedAt(99, 0)).toBe("low");
    expect(await emailedAt(99, null)).toBe("low");
  });

  it("When Firecrawl refuses the check for want of credit while 1,000 credits are left, the team is told both, and never that the account is empty", async () => {
    const d = deps(left(1000), { refusal: NO_CREDIT });
    const watch = await runFirecrawlCreditWatch(fakeDb().db, d.all);
    const email = d.send.mock.calls[0]![0];
    expect(email.subject).toBe("CBSE's page could not be checked: Firecrawl refused for want of credit");
    expect(email.text).toContain("1,000 credits are left");
    expect(email.text).toContain("may not be empty");
    expect(watch).toMatchObject({ refused: NO_CREDIT, remaining: 1000, emailed: "ran_out" });

    const empty = deps(left(0), { refusal: NO_CREDIT });
    await runFirecrawlCreditWatch(fakeDb().db, empty.all);
    expect(empty.send).toHaveBeenCalledTimes(1);
    expect(empty.send.mock.calls[0]![0].text).not.toContain("may not be empty");
  });

  it("A refused key is told in words of its own, and a balance Rahat may not read is told too, so the warning never goes blind", async () => {
    const key = deps({ kind: "unreadable", reason: "401" }, { refusal: { kind: "key_refused", what: "page", said: null } });
    expect(await runFirecrawlCreditWatch(fakeDb().db, key.all)).toMatchObject({ emailed: "key_refused" });
    expect(key.send.mock.calls.map(([e]) => e.subject)).toEqual(["CBSE's page could not be checked: Firecrawl refused Rahat's key"]);

    const blind = deps({ kind: "unreadable", reason: "403" });
    const watch = await runFirecrawlCreditWatch(fakeDb().db, blind.all);
    expect(watch).toMatchObject({ unreadable: "403", emailed: "cannot_read" });
    expect(firecrawlCreditOutcome(watch)).toBe("failed");

    const passing = deps({ kind: "unreadable", reason: "network" });
    expect(await runFirecrawlCreditWatch(fakeDb().db, passing.all)).toMatchObject({ checked: false, unreadable: "network", emailed: null });
    expect(passing.send).not.toHaveBeenCalled();
  });

  it("When Firecrawl answers without saying how many credits are left, the team is told that day, and told Firecrawl's answer has changed", async () => {
    const d = deps({ kind: "unreadable", reason: "no balance" });
    const watch = await runFirecrawlCreditWatch(fakeDb().db, d.all);
    expect(watch).toMatchObject({ unreadable: "no balance", emailed: "cannot_read" });
    const email = d.send.mock.calls[0]![0];
    expect(email.subject).toBe("Rahat cannot read Firecrawl's credit");
    expect(email.text).toContain("Firecrawl answered, but without the number of credits");
    expect(email.text).not.toContain("no balance");

    const later = deps({ kind: "unreadable", reason: "no balance" }, { now: at(6) });
    await runFirecrawlCreditWatch(fakeDb([watch]).db, later.all);
    expect(later.send).not.toHaveBeenCalled();
  });

  it("Any refusal that will repeat is told, and a busy or failing Firecrawl is only tried again the next hour", async () => {
    const emailedFor = async (reason: string) => (await runFirecrawlCreditWatch(fakeDb().db, deps({ kind: "unreadable", reason }).all)).emailed;
    for (const reason of ["400", "401", "402", "403", "404", "410", "422"]) expect(await emailedFor(reason), reason).toBe("cannot_read");
    for (const reason of ["408", "429", "500", "503", "network"]) expect(await emailedFor(reason), reason).toBeNull();
  });

  it("An email that did not go is tried again the next hour, still saying the morning's check was refused", async () => {
    const d = deps(left(0), { refusal: NO_CREDIT });
    d.send.mockResolvedValueOnce({ ok: false, skipped: false, error: "network" });
    const first = await runFirecrawlCreditWatch(fakeDb().db, d.all);
    expect(first).toMatchObject({ checked: false, emailed: null, emailFailed: true });
    expect(firecrawlCreditOutcome(first)).toBe("failed");
    const next = deps(left(0), { now: at(6) });
    expect(await runFirecrawlCreditWatch(fakeDb([first]).db, next.all)).toMatchObject({ checked: true, emailed: "ran_out" });
  });

  it("A refusal met when the hour had no time left is told the next hour", async () => {
    const late = deps(left(0), { refusal: NO_CREDIT, stopBy: Date.now() - 1 });
    const first = await runFirecrawlCreditWatch(fakeDb().db, late.all);
    expect(late.read).not.toHaveBeenCalled();
    expect(first).toMatchObject({ checked: false, refused: NO_CREDIT, emailed: null });
    const next = deps(left(0), { now: at(6) });
    expect(await runFirecrawlCreditWatch(fakeDb([first]).db, next.all)).toMatchObject({ emailed: "ran_out" });
  });

  it("A site Firecrawl will not fetch is never told as a bad key, and a circular's PDF is not told as the page", async () => {
    const d = deps(left(1000), { refusal: { kind: "not_allowed", what: "file", said: "This website is not supported." } });
    expect(await runFirecrawlCreditWatch(fakeDb().db, d.all)).toMatchObject({ emailed: "not_allowed" });
    const email = d.send.mock.calls[0]![0];
    expect(email.subject).toBe("A CBSE circular could not be fetched: Firecrawl refused the request");
    expect(email.text).toContain("The key itself still works");
    expect(email.text).toContain("This website is not supported.");
    expect(email.text).toContain("1,000 credits are left");
  });

  it("A circular Firecrawl refuses every day does not hide that credit is low", async () => {
    const d = deps(left(50), { refusal: { kind: "not_allowed", what: "file", said: null } });
    await runFirecrawlCreditWatch(fakeDb().db, d.all);
    const email = d.send.mock.calls[0]![0];
    expect(email.subject).toBe("A CBSE circular could not be fetched: Firecrawl refused the request, and credit is low");
    expect(email.text).toContain("50 credits are left");
  });

  it("A refusal met after a low-credit email that could not be recorded goes under a key of its own", async () => {
    const d = deps(left(290), { now: at(6), refusal: NO_CREDIT });
    await runFirecrawlCreditWatch(fakeDb([{ checked: false, emailed: null, emailFailed: true }]).db, d.all);
    expect(d.send.mock.calls[0]![0].idempotencyKey).toBe("firecrawl-ran_out/2026-12-27");
  });

  it("A refusal met after the day's credit was read is still told, once", async () => {
    const read = await runFirecrawlCreditWatch(fakeDb().db, deps(left(1000)).all);
    const later = deps(left(1000), { now: at(6), refusal: NO_CREDIT });
    const told = await runFirecrawlCreditWatch(fakeDb([read]).db, later.all);
    expect(told).toMatchObject({ emailed: "ran_out" });
    const again = deps(left(1000), { now: at(7) });
    await runFirecrawlCreditWatch(fakeDb([read, told]).db, again.all);
    expect(again.send).not.toHaveBeenCalled();
  });

  it("An email Resend already took under the day's key counts as sent, and one that never answers does not hold up the run", async () => {
    const twice = deps(left(290), { now: at(6) });
    twice.send.mockResolvedValueOnce({ ok: false, skipped: false, error: "resend_409" });
    expect(await runFirecrawlCreditWatch(fakeDb().db, twice.all)).toMatchObject({ checked: true, emailed: "low", emailFailed: false });

    vi.useFakeTimers();
    try {
      const silent = deps(left(290));
      silent.send.mockReturnValueOnce(new Promise(() => {}));
      const run = runFirecrawlCreditWatch(fakeDb().db, silent.all);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(await run).toMatchObject({ checked: false, emailFailed: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("Reads and sends nothing before 5 AM, without a key, or when the day's earlier runs cannot be read", async () => {
    const early = deps(left(0), { now: at(4) });
    expect(firecrawlCreditHadWork(await runFirecrawlCreditWatch(fakeDb().db, early.all))).toBe(false);
    const none = deps(left(0), { key: null });
    expect(firecrawlCreditHadWork(await runFirecrawlCreditWatch(fakeDb().db, none.all))).toBe(false);
    const unread = deps(left(0));
    const watch = await runFirecrawlCreditWatch(fakeDb([], { code: "42501", message: "permission denied" }).db, unread.all);
    expect(watch.dayUnread).toBe(true);
    expect(firecrawlCreditOutcome(watch)).toBe("failed");
    for (const d of [early, none, unread]) {
      expect(d.read).not.toHaveBeenCalled();
      expect(d.send).not.toHaveBeenCalled();
    }
  });

  it("With plenty of credit it is read once a day and nobody is emailed", async () => {
    const d = deps(left(1400));
    const watch = await runFirecrawlCreditWatch(fakeDb().db, d.all);
    expect(watch).toMatchObject({ checked: true, remaining: 1400, emailed: null });
    expect(firecrawlCreditOutcome(watch)).toBe("ok");
    expect(d.send).not.toHaveBeenCalled();
  });
});

describe("Reading Firecrawl's credit", () => {
  const answering = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("Asks Firecrawl's credit usage address with Rahat's key and keeps the credits left, the plan's and the period's end", async () => {
    const f = answering(200, { success: true, data: { remainingCredits: 1000, planCredits: 1500, billingPeriodStart: null, billingPeriodEnd: "2026-12-30T00:00:00Z" } });
    expect(await readFirecrawlCredit("fc-secret", f)).toEqual({ kind: "read", remaining: 1000, plan: 1500, periodEnds: "2026-12-30T00:00:00Z" });
    const [url, init] = vi.mocked(f).mock.calls[0]!;
    expect(url).toBe("https://api.firecrawl.dev/v2/team/credit-usage");
    expect((init!.headers as Record<string, string>).Authorization).toBe("Bearer fc-secret");
  });

  it("Says why it could not be read, and never throws", async () => {
    expect(await readFirecrawlCredit("k", answering(403, {}))).toEqual({ kind: "unreadable", reason: "403" });
    expect(await readFirecrawlCredit("k", answering(200, { success: true, data: {} }))).toEqual({ kind: "unreadable", reason: "no balance" });
    const page = vi.fn(async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch;
    expect(await readFirecrawlCredit("k", page)).toEqual({ kind: "unreadable", reason: "no balance" });
    expect(await readFirecrawlCredit("k", vi.fn(async () => Promise.reject(new Error("down"))) as unknown as typeof fetch)).toEqual({ kind: "unreadable", reason: "network" });
  });

  it("A refused check of CBSE's page is handed over once, with Firecrawl's own words cut short and no key in them", async () => {
    takeFirecrawlRefusal();
    await firecrawlPage({ FIRECRAWL_API_KEY: "fc-secret" }, answering(402, { success: false, error: `Key fc-secret:\n limit reached ${"x".repeat(500)}` }))();
    const refusal = takeFirecrawlRefusal();
    expect(refusal?.kind).toBe("ran_out");
    expect(refusal?.said).toMatch(/^Key \[key\]: limit reached x/);
    expect(refusal?.said?.length).toBeLessThanOrEqual(200);
    expect(takeFirecrawlRefusal()).toBeNull();
    await firecrawlPage({ FIRECRAWL_API_KEY: "fc-secret" }, answering(401, {}))();
    expect(takeFirecrawlRefusal()).toEqual({ kind: "key_refused", what: "page", said: null });
    await firecrawlFile({ FIRECRAWL_API_KEY: "fc-secret" }, answering(403, { error: "This website is not supported." }))("https://cbse.gov.in/a.pdf");
    expect(takeFirecrawlRefusal()).toEqual({ kind: "not_allowed", what: "file", said: "This website is not supported." });
  });
});
