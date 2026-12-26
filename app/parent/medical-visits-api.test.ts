import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNREACHABLE, fetchMedicalVisits } from "./parent-api";

/**
 * The medical room visits read of the parent screens' one data path (parent-api.ts): the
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

describe("fetchMedicalVisits", () => {
  it("asks the child's medical visits endpoint, with the cookie and no cache, and hands on the visits", async () => {
    const visits = [{ id: "v1", cameAt: "2026-12-22T05:10:00+00:00" }];
    respond({ ok: true, visits });

    expect(await fetchMedicalVisits("a/b")).toEqual({ ok: true, value: visits });
    expect(calls[0]!.url).toBe("/api/parent/children/a%2Fb/medical-visits");
    expect(calls[0]!.init).toMatchObject({ cache: "no-store", credentials: "same-origin" });
  });

  it("passes the endpoint's own refusal on, word for word", async () => {
    respond({ ok: false, error: "That child isn't on your list." }, 404);
    expect(await fetchMedicalVisits("x")).toEqual({ ok: false, error: "That child isn't on your list.", notYours: true }); // marked since #419
  });

  it("says Rahat couldn't be reached when nothing answers", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(await fetchMedicalVisits("x")).toEqual({ ok: false, error: UNREACHABLE });
  });
});
