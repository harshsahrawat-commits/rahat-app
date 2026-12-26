import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNREACHABLE, askHandInLink, fetchHomework, handInHomework, handedInFileAt, homeworkFileAt, keepHandInFile } from "./parent-api";

/**
 * The homework calls of the parent screens' one data path (parent-api.ts): the
 * endpoints they talk to, the cookie and no cache, and the endpoint's own words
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

describe("fetchHomework", () => {
  it("asks the child's homework endpoint, with the cookie and no cache, and hands on the homework", async () => {
    const homework = { today: "2027-01-05", homework: [] };
    respond({ ok: true, homework });

    expect(await fetchHomework("a/b")).toEqual({ ok: true, value: homework });
    expect(calls[0]!.url).toBe("/api/parent/children/a%2Fb/homework");
    expect(calls[0]!.init).toMatchObject({ cache: "no-store", credentials: "same-origin" });
  });

  it("passes the endpoint's own refusal on, word for word", async () => {
    respond({ ok: false, error: "That child isn't on your list." }, 404);
    expect(await fetchHomework("x")).toEqual({ ok: false, error: "That child isn't on your list.", notYours: true }); // marked since #419
  });

  it("says Rahat couldn't be reached when nothing answers", async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(await fetchHomework("x")).toEqual({ ok: false, error: UNREACHABLE });
  });
});

describe("homeworkFileAt", () => {
  it("opens a worksheet at the child's own endpoint, ids escaped", () => {
    expect(homeworkFileAt("a/b", "w 1")).toBe("/api/parent/children/a%2Fb/homework/files/w%201");
  });
});

describe("handing homework in", () => {
  const sent = (n: number) => JSON.parse(String(calls[n]!.init.body)) as unknown;

  it("asks for a link, keeps the file and hands it in, each at the piece's own endpoint, ids escaped", async () => {
    respond({ ok: true, fileId: "f1", url: "https://store.test/up?token=t" });
    expect(await askHandInLink("a/b", "h 1", { type: "image/jpeg", size: 900 })).toEqual({ ok: true, value: { fileId: "f1", url: "https://store.test/up?token=t" } });
    respond({ ok: true, fileId: "f1", name: "Page 12.jpg" });
    expect(await keepHandInFile("a/b", "h 1", { fileId: "f1", type: "image/jpeg", name: "Page 12.jpg" })).toEqual({ ok: true, value: { fileId: "f1", name: "Page 12.jpg" } });
    respond({ ok: true });
    expect(await handInHomework("a/b", "h 1", ["f1", "f2"], ["f2"])).toEqual({ ok: true, value: null });

    const at = "/api/parent/children/a%2Fb/homework/h%201/hand-in";
    expect(calls.map((c) => [c.init.method, c.url])).toEqual([["POST", `${at}/files/link`], ["POST", `${at}/files`], ["POST", at]]);
    expect([sent(0), sent(1), sent(2)]).toEqual([
      { type: "image/jpeg", size: 900 },
      { fileId: "f1", type: "image/jpeg", name: "Page 12.jpg" },
      { files: ["f1", "f2"], shown: ["f2"] },
    ]);
  });

  it("passes the endpoint's own refusal on, word for word", async () => {
    respond({ ok: false, error: "This homework can't be handed in through Rahat now. Hand it in on paper." }, 409);
    expect(await handInHomework("x", "h", ["f1"], [])).toEqual({ ok: false, error: "This homework can't be handed in through Rahat now. Hand it in on paper." });
    // And whether the page has to read the homework again first.
    respond({ ok: false, error: "Check it.", moved: true }, 409);
    expect(await handInHomework("x", "h", ["f1"], [])).toEqual({ ok: false, error: "Check it.", moved: true });
  });

  it("opens a handed-in photo at the child's own endpoint, ids escaped", () => {
    expect(handedInFileAt("a/b", "w 1")).toBe("/api/parent/children/a%2Fb/homework/handed-in/w%201");
  });
});
