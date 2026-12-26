import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNREACHABLE, fetchClubChoices, saveClubChoices } from "./parent-api";

/**
 * The yearly choice of clubs in the parent screens' one data path
 * (parent-api.ts): the endpoint both calls talk to, the cookie and no cache,
 * the choices sent in order, and the endpoint's own words passed on
 * unrewritten. Beside parent-api.test.ts, as groups-api.test.ts is.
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

describe("fetchClubChoices", () => {
  it("asks the child's club choices endpoint, with the cookie and no cache, and hands on what the school asks", async () => {
    const round = { id: "r1", lastDay: "2027-01-05", clubs: [], answer: null, askAgain: false };
    respond({ ok: true, round });

    expect(await fetchClubChoices("a/b")).toEqual({ ok: true, value: round });
    expect(calls[0]!.url).toBe("/api/parent/children/a%2Fb/club-choices");
    expect(calls[0]!.init).toMatchObject({ cache: "no-store", credentials: "same-origin" });
  });

  it("hands on nothing when the school asks nothing", async () => {
    respond({ ok: true, round: null });
    expect(await fetchClubChoices("x")).toEqual({ ok: true, value: null });
  });

  it("passes the endpoint's own refusal on, word for word", async () => {
    respond({ ok: false, error: "That child isn't on your list." }, 404);
    expect(await fetchClubChoices("x")).toEqual({ ok: false, error: "That child isn't on your list.", notYours: true });
  });
});

describe("saveClubChoices", () => {
  it("sends the first, the second and the third choice in that order", async () => {
    respond({ ok: true });

    expect(await saveClubChoices("a/b", { round: "r1", clubs: ["robotics", "music", "aero"] })).toEqual({ ok: true, value: null });
    expect(calls[0]!.url).toBe("/api/parent/children/a%2Fb/club-choices");
    expect(calls[0]!.init).toMatchObject({ method: "POST", cache: "no-store", credentials: "same-origin" });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ round: "r1", clubs: ["robotics", "music", "aero"] });
  });

  it("says Rahat couldn't be reached when nothing answers", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(await saveClubChoices("x", { round: "r1", clubs: [] })).toEqual({ ok: false, error: UNREACHABLE });
  });
});
