import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Who a misheard name meant (POST /api/speech/meant), with the session, the
 * person and the answer mocked: who is refused before anything is asked, and
 * what comes back when a step fails. What is sent to the model and whose
 * children it may point at is proven in lib/speech/meant-page.test.ts.
 */
const { mockSession, mockStaff, mockWho } = vi.hoisted(() => ({ mockSession: vi.fn(), mockStaff: vi.fn(), mockWho: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockSession }));
vi.mock("@/lib/school/staff-actor", () => ({ staffActorAt: mockStaff }));
vi.mock("@/lib/speech/meant-page", async (original) => ({ ...(await original<typeof import("@/lib/speech/meant-page")>()), whoWasMeant: mockWho }));

import { POST } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const ASKED = { school: SCHOOL, page: { kind: "marks", testId: "aaaaaaaa-0000-4000-8000-00000000000a" }, said: "swavik", doubtful: ["swavik"] };
const SOUVIK = [[{ id: "souvik", name: "Souvik Das" }]];

function ask(body: unknown = ASKED) {
  const text = JSON.stringify(body);
  return POST(new Request("https://app.userahat.com/api/speech/meant", { method: "POST", body: text, headers: { "content-length": String(text.length) } }));
}

let n = 0;
beforeEach(() => {
  vi.stubEnv("HEARD_NAMES", "on");
  vi.stubEnv("ANTHROPIC_API_KEY", "a-key-for-the-test");
  mockSession.mockReset().mockResolvedValue({ supabase: {}, user: { id: `teacher-${++n}` } });
  mockStaff.mockReset().mockResolvedValue({ ok: true, actor: { staffId: "rao" } });
  mockWho.mockReset().mockResolvedValue(SOUVIK);
});
afterEach(() => vi.unstubAllEnvs());

describe("asking who a misheard name meant", () => {
  it("answers Mrs Rao with the child to offer, and lets nothing keep a copy", async () => {
    const res = await ask();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, children: SOUVIK });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(mockStaff).toHaveBeenCalledWith({}, `teacher-${n}`, { id: SCHOOL });
  });

  it.each([
    ["the switch is off", 404, () => vi.stubEnv("HEARD_NAMES", "")],
    ["there is no key for the model", 404, () => vi.stubEnv("ANTHROPIC_API_KEY", "")],
    ["nobody is signed in", 401, () => mockSession.mockResolvedValue(null)],
    ["the person is a parent, or staff of another school", 403, () => mockStaff.mockResolvedValue({ ok: false, refusal: "not_staff" })],
    ["the school does not answer", 502, () => mockStaff.mockResolvedValue({ ok: false, refusal: "try_again" })],
  ])("asks nothing when %s", async (_, status, given) => {
    given();
    const res = await ask();
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ ok: false });
    expect(mockWho).not.toHaveBeenCalled();
  });

  it("refuses a teacher whose page it is not", async () => {
    mockWho.mockResolvedValue(null);
    expect((await ask()).status).toBe(403);
  });

  it("refuses a body that is not a question, or is too long to be one", async () => {
    expect((await ask({ ...ASKED, doubtful: [] })).status).toBe(400);
    expect((await ask({ ...ASKED, said: "a".repeat(9_000) })).status).toBe(413);
    expect(mockWho).not.toHaveBeenCalled();
  });

  it("says no more than that it failed when the model fails, and logs no word or name", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mockWho.mockRejectedValue(new Error("swavik could not be found among Souvik Das"));
    const res = await ask();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false });
    expect(log.mock.calls.flat().join(" ")).not.toMatch(/swavik|Souvik/i);
    log.mockRestore();
  });

  it("stops a screen stuck in a loop at 30 questions a minute", async () => {
    mockSession.mockResolvedValue({ supabase: {}, user: { id: "one-teacher" } });
    for (let i = 0; i < 30; i++) expect((await ask()).status).toBe(200);
    const res = await ask();
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
