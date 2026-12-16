import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNREACHABLE, fetchResults } from "./parent-api";

/**
 * The results read of the parent screens' one data path (parent-api.ts): the
 * endpoint it talks to, the cookie and no cache, and the endpoint's own words
 * passed on unrewritten. Beside parent-api.test.ts rather than inside it, so
 * the marks flow and the notices flow change different files.
 */

const originalFetch = globalThis.fetch;
let calls: Array<{ url: string; init: RequestInit }>;

function respond(body: unknown, status = 200) {
  globalThis.fetch = vi.fn((url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  calls = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("fetchResults", () => {
  it("asks the child's results endpoint, with the cookie and no cache, and hands on the results", async () => {
    const results = { sessions: ["2026-27"], tests: [] };
    respond({ ok: true, results });

    expect(await fetchResults("a/b")).toEqual({ ok: true, value: results });
    expect(calls[0]!.url).toBe("/api/parent/children/a%2Fb/results");
    expect(calls[0]!.init).toMatchObject({ cache: "no-store", credentials: "same-origin" });
  });

  it("passes the endpoint's own refusal on, word for word", async () => {
    respond({ ok: false, error: "That child isn't on your list." }, 404);
    expect(await fetchResults("x")).toEqual({ ok: false, error: "That child isn't on your list.", notYours: true }); // marked since #419
  });

  it("says Rahat couldn't be reached when nothing answers", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(await fetchResults("x")).toEqual({ ok: false, error: UNREACHABLE });
  });
});
