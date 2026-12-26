import Anthropic, { APIConnectionError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { SendEmailInput, SendEmailResult } from "@/lib/email/resend";
import {
  claudeCreditHadWork,
  claudeCreditOutcome,
  claudeFetch,
  claudeTrouble,
  noteClaudeFailure,
  runClaudeCreditWatch,
  takeClaudeOrganizations,
  takeClaudeRefusals,
  type ClaudeCreditDeps,
} from "./claude-credit";

/**
 * The warning when Claude refuses Rahat because its Anthropic credit is out
 * (#1812). On 23 December 2026 production's account had no credit, every CBSE
 * circular's reading failed, and nobody on Rahat's team was told.
 */

/** What Anthropic answered on 23 December 2026, as the client throws it. */
const answered = (status: number, type: string, message: string) =>
  APIError.generate(status, { type: "error", error: { type, message } }, undefined, new Headers());
const NO_CREDIT = () =>
  answered(400, "invalid_request_error", "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.");

describe("Why Claude refused", () => {
  it("Knows an account out of credit, however Anthropic says it", () => {
    expect(claudeTrouble(NO_CREDIT())).toBe("credit");
    expect(claudeTrouble(answered(402, "billing_error", "There is an issue with your billing."))).toBe("credit");
    expect(claudeTrouble(answered(400, "invalid_request_error", "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."))).toBe("credit");
    expect(claudeTrouble(answered(400, "invalid_request_error", "You have reached your specified workspace API usage limits."))).toBe("credit");
  });

  it("Knows a bad key, a limit on calls and an outage", () => {
    expect(claudeTrouble(answered(401, "authentication_error", "invalid x-api-key"))).toBe("setup");
    expect(claudeTrouble(answered(403, "permission_error", "no access"))).toBe("setup");
    expect(claudeTrouble(answered(404, "not_found_error", "model: claude-x"))).toBe("setup");
    expect(claudeTrouble(answered(400, "invalid_request_error", "This organization has been disabled."))).toBe("setup");
    expect(claudeTrouble(new Anthropic.AnthropicError("Could not resolve authentication method."))).toBeNull();
    expect(claudeTrouble(answered(429, "rate_limit_error", "slow down"))).toBe("busy");
    expect(claudeTrouble(answered(500, "api_error", "Internal server error"))).toBe("down");
    expect(claudeTrouble(answered(529, "overloaded_error", "Overloaded"))).toBe("down");
    expect(claudeTrouble(new APIConnectionError({ message: "Connection error." }))).toBe("down");
    expect(claudeTrouble(new APIConnectionTimeoutError())).toBe("down");
  });

  it("Finds no trouble of Rahat's account in an answer about the request itself", () => {
    expect(claudeTrouble(answered(400, "invalid_request_error", "messages.0.content.0.pdf.source.base64.data: The PDF specified was not valid."))).toBeNull();
    expect(claudeTrouble(answered(413, "request_too_large", "Request exceeds the maximum size"))).toBeNull();
    expect(claudeTrouble(new Error("Failed to parse structured output"))).toBeNull();
    expect(claudeTrouble("credit balance is too low")).toBeNull();
  });

  it("Counts the refusals for want of credit and those for the key or the account apart, nothing else, and hands each over once", () => {
    takeClaudeRefusals();
    noteClaudeFailure(NO_CREDIT());
    noteClaudeFailure(answered(529, "overloaded_error", "Overloaded"));
    noteClaudeFailure(answered(429, "rate_limit_error", "Slow down"));
    noteClaudeFailure(answered(401, "authentication_error", "invalid x-api-key"));
    noteClaudeFailure(NO_CREDIT());
    expect(takeClaudeRefusals()).toEqual({ credit: 2, setup: 1 });
    expect(takeClaudeRefusals()).toEqual({ credit: 0, setup: 0 });
  });
});

describe("Which Anthropic account answers Rahat", () => {
  it("Is noted from each answer of Claude's, a refusal included, and handed over once", async () => {
    const answers = [new Response("{}", { status: 400, headers: { "anthropic-organization-id": "org-1234" } }), new Response("{}", { headers: { "anthropic-organization-id": "org-1234" } }), new Response("{}")];
    vi.stubGlobal("fetch", vi.fn(async () => answers.shift()!));
    try {
      takeClaudeOrganizations();
      const claude = new Anthropic({ apiKey: "sk-test", maxRetries: 0, fetch: claudeFetch });
      await expect(claude.models.list()).rejects.toThrow();
      await claudeFetch("https://api.anthropic.com/v1/messages");
      await claudeFetch("https://api.anthropic.com/v1/messages");
      expect(takeClaudeOrganizations()).toEqual(["org-1234"]);
      expect(takeClaudeOrganizations()).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/** 24 December 2026 at the given hour in India (UTC+5:30). */
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 24, hour - 5, minute - 30));

/** The day's earlier runs, by what each kept of this warning (null for a run before it was built). */
function fakeDb(earlier: Array<{ emailed: string[] } | null>, error: { code: string; message: string } | null = null) {
  const gte = vi.fn(async () => (error ? { data: null, error } : { data: earlier.map((claudeCredit) => ({ claudeCredit })), error: null }));
  const select = vi.fn(() => ({ gte }));
  const from = vi.fn(() => ({ select }));
  return { db: { from } as unknown as SupabaseClient<Database>, from, select, gte };
}

function deps(over: Partial<ClaudeCreditDeps> = {}) {
  const send = vi.fn<(email: SendEmailInput) => Promise<SendEmailResult>>(async () => ({ ok: true }));
  return { send, all: { refused: { credit: 5, setup: 0 }, organizations: [], now: at(5), env: {}, send, endBy: Date.now() + 60_000, ...over } as ClaudeCreditDeps };
}

describe("Telling Rahat's team that Claude refuses for want of credit", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("At 5 AM on 24 December, when Claude refused five circulars because credit is out, the Rahat team gets one email saying so and where to add credit", async () => {
    const { db, gte } = fakeDb([]);
    const d = deps();
    const watch = await runClaudeCreditWatch(db, d.all);
    expect(gte).toHaveBeenCalledWith("started_at", "2026-12-24T00:00:00+05:30");
    expect(d.send).toHaveBeenCalledTimes(1);
    const email = d.send.mock.calls[0]![0];
    expect(email.to).toBe("harsh@userahat.com");
    expect(email.subject).toBe("Rahat's Anthropic credit has run out");
    expect(email.text).toContain("https://platform.claude.com/");
    expect(watch).toEqual({ refused: { credit: 5, setup: 0 }, dayUnread: false, emailed: ["credit"], emailFailed: [] });
    expect(claudeCreditOutcome(watch)).toBe("ok");
    expect(claudeCreditHadWork(watch)).toBe(true);
  });

  it("The email names the Anthropic account Rahat's key belongs to, so nobody looks at another account's credit", async () => {
    const known = deps({ organizations: ["org-1234"], refused: { credit: 1, setup: 1 } });
    await runClaudeCreditWatch(fakeDb([]).db, known.all);
    expect(known.send).toHaveBeenCalledTimes(2);
    for (const [email] of known.send.mock.calls) expect(email.text).toContain("belongs to the Anthropic organization org-1234");
    const unknown = deps();
    await runClaudeCreditWatch(fakeDb([]).db, unknown.all);
    expect(unknown.send.mock.calls[0]![0].text).toContain("First check that the account open in the Console is the one Rahat's key belongs to");
  });

  it("An email Resend already took under the day's key counts as sent, though the words changed since", async () => {
    const d = deps({ now: at(6) });
    d.send.mockResolvedValueOnce({ ok: false, skipped: false, error: "resend_409" });
    expect(await runClaudeCreditWatch(fakeDb([]).db, d.all)).toMatchObject({ emailed: ["credit"], emailFailed: [] });
  });

  it("At 6 AM the same day, still without credit, no second email goes", async () => {
    const { db } = fakeDb([null, { emailed: [] }, { emailed: ["credit"] }]);
    const d = deps({ now: at(6) });
    const watch = await runClaudeCreditWatch(db, d.all);
    expect(d.send).not.toHaveBeenCalled();
    expect(watch).toEqual({ refused: { credit: 5, setup: 0 }, dayUnread: false, emailed: [], emailFailed: [] });
  });

  it("When Claude refuses Rahat's key or account, the Rahat team gets one email a day in words of its own, saying where to check it", async () => {
    const d = deps({ refused: { credit: 0, setup: 5 } });
    const watch = await runClaudeCreditWatch(fakeDb([]).db, d.all);
    expect(d.send).toHaveBeenCalledTimes(1);
    const email = d.send.mock.calls[0]![0];
    expect(email.to).toBe("harsh@userahat.com");
    expect(email.subject).toBe("Claude is refusing Rahat's Anthropic key or account");
    expect(email.text).toContain("https://platform.claude.com/");
    expect(email.text).not.toMatch(/credit/i);
    expect(email.idempotencyKey).toBe("claude-setup/2026-12-24");
    expect(watch).toEqual({ refused: { credit: 0, setup: 5 }, dayUnread: false, emailed: ["setup"], emailFailed: [] });
    expect(claudeCreditHadWork(watch)).toBe(true);

    const next = deps({ refused: { credit: 0, setup: 5 }, now: at(6) });
    expect(await runClaudeCreditWatch(fakeDb([{ emailed: ["setup"] }]).db, next.all)).toMatchObject({ emailed: [] });
    expect(next.send).not.toHaveBeenCalled();
  });

  it("A key put right in the morning, with no credit behind it, still tells the team about the credit the same day", async () => {
    const d = deps({ refused: { credit: 3, setup: 1 }, now: at(6) });
    const watch = await runClaudeCreditWatch(fakeDb([{ emailed: ["setup"] }]).db, d.all);
    expect(d.send.mock.calls.map(([e]) => e.idempotencyKey)).toEqual(["claude-credit/2026-12-24"]);
    expect(watch).toMatchObject({ emailed: ["credit"], emailFailed: [] });
  });

  it("In an hour Claude refused nothing for the credit, the key or the account, nothing is read or sent", async () => {
    const { db, from } = fakeDb([]);
    const d = deps({ refused: { credit: 0, setup: 0 } });
    const watch = await runClaudeCreditWatch(db, d.all);
    expect(from).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
    expect(claudeCreditHadWork(watch)).toBe(false);
  });

  it("Goes to the team's address in RAHAT_TEAM_EMAIL in place of the owner's", async () => {
    const d = deps({ env: { RAHAT_TEAM_EMAIL: " team@userahat.com " } });
    await runClaudeCreditWatch(fakeDb([]).db, d.all);
    expect(d.send.mock.calls[0]![0].to).toBe("team@userahat.com");
  });

  it("Is the same words every time, whatever was refused, so it can hold no school's or child's details, and carries the day's key so Resend drops a repeat", async () => {
    const one = deps({ refused: { credit: 1, setup: 0 }, now: at(5) });
    const many = deps({ refused: { credit: 40, setup: 0 }, now: at(8, 45) });
    await runClaudeCreditWatch(fakeDb([]).db, one.all);
    await runClaudeCreditWatch(fakeDb([]).db, many.all);
    expect(many.send.mock.calls[0]![0]).toEqual(one.send.mock.calls[0]![0]);
    expect(one.send.mock.calls[0]![0].idempotencyKey).toBe("claude-credit/2026-12-24");
  });

  it("When the day's earlier runs cannot be read, nothing is sent, so nobody is emailed twice", async () => {
    const d = deps();
    const watch = await runClaudeCreditWatch(fakeDb([], { code: "42501", message: "permission denied" }).db, d.all);
    expect(d.send).not.toHaveBeenCalled();
    expect(watch.dayUnread).toBe(true);
    expect(claudeCreditOutcome(watch)).toBe("failed");
  });

  it("An email that fails, or is still going when the run must end, is not counted as sent, so the next hour tries again", async () => {
    const refused = deps();
    refused.send.mockResolvedValueOnce({ ok: false, skipped: false, error: "network" });
    const failed = await runClaudeCreditWatch(fakeDb([]).db, refused.all);
    expect(failed).toMatchObject({ emailed: [], emailFailed: ["credit"] });
    expect(claudeCreditOutcome(failed)).toBe("failed");

    const slow = deps({ endBy: Date.now() + 20 });
    slow.send.mockReturnValueOnce(new Promise(() => {}));
    expect(await runClaudeCreditWatch(fakeDb([]).db, slow.all)).toMatchObject({ emailed: [], emailFailed: ["credit"] });
  });
});
