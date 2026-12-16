import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNREACHABLE, fetchRemarks } from "./parent-api";

/**
 * The remarks read of the parent screens' one data path (parent-api.ts): the
 * endpoint it talks to, the cookie and no cache, and the endpoint's own words
 * passed on unrewritten. Beside parent-api.test.ts rather than inside it, so
 * each flow changes its own file.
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

describe("fetchRemarks", () => {
  it("asks the child's remarks endpoint, with the cookie and no cache, and hands on the remarks", async () => {
    const remarks = { meetings: [{ sharedAt: "2026-11-21T10:00:00+00:00", remarks: [] }] };
    respond({ ok: true, remarks });

    expect(await fetchRemarks("a/b")).toEqual({ ok: true, value: remarks });
    expect(calls[0]!.url).toBe("/api/parent/children/a%2Fb/remarks");
    expect(calls[0]!.init).toMatchObject({ cache: "no-store", credentials: "same-origin" });
  });

  it("passes the endpoint's own refusal on, word for word", async () => {
    respond({ ok: false, error: "That child isn't on your list." }, 404);
    expect(await fetchRemarks("x")).toEqual({ ok: false, error: "That child isn't on your list.", notYours: true }); // marked since #419
  });

  it("says Rahat couldn't be reached when nothing answers", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(await fetchRemarks("x")).toEqual({ ok: false, error: UNREACHABLE });
  });
});
