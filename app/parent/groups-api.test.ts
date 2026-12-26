import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNREACHABLE, fetchGroups } from "./parent-api";

/**
 * The house, clubs and teams read of the parent screens' one data path
 * (parent-api.ts): the endpoint it talks to, the cookie and no cache, and the
 * endpoint's own words passed on unrewritten. Beside parent-api.test.ts
 * rather than inside it, so each flow changes its own file.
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

describe("fetchGroups", () => {
  it("asks the child's groups endpoint, with the cookie and no cache, and hands on the house, clubs and teams", async () => {
    const groups = [{ id: "g1", kind: "club", name: "Chess Club", colour: null, note: "Fridays, last period", post: null, inCharge: ["Sunita Teacher Test"] }];
    respond({ ok: true, groups });

    expect(await fetchGroups("a/b")).toEqual({ ok: true, value: groups });
    expect(calls[0]!.url).toBe("/api/parent/children/a%2Fb/groups");
    expect(calls[0]!.init).toMatchObject({ cache: "no-store", credentials: "same-origin" });
  });

  it("passes the endpoint's own refusal on, word for word", async () => {
    respond({ ok: false, error: "That child isn't on your list." }, 404);
    expect(await fetchGroups("x")).toEqual({ ok: false, error: "That child isn't on your list.", notYours: true });
  });

  it("says Rahat couldn't be reached when nothing answers", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(await fetchGroups("x")).toEqual({ ok: false, error: UNREACHABLE });
  });
});
