import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import type { DueDeps, DueTask } from "@/lib/agent/due";
import { inIndia } from "@/lib/agent/schedule";

const { mockStaffAsker, mockRealDueDeps, mockAfter, mockNote, mockCookies } = vi.hoisted(() => ({
  mockStaffAsker: vi.fn(),
  mockRealDueDeps: vi.fn(),
  mockAfter: vi.fn(),
  mockNote: vi.fn(),
  mockCookies: vi.fn(),
}));
vi.mock("@/lib/agent/ask", () => ({ staffAsker: mockStaffAsker }));
vi.mock("@/lib/agent/away-sign-in", () => ({ noteRememberedDevice: mockNote }));
vi.mock("next/headers", () => ({ cookies: mockCookies }));
vi.mock("@/lib/agent/due-deps", () => ({ realDueDeps: mockRealDueDeps }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: mockAfter,
}));

import { POST } from "./route";

const TASK: DueTask = {
  id: "dddddddd-0000-4000-8000-000000000001",
  title: "Friday marks",
  words: "Tell me which of my tests still have missing marks",
  weekdays: [5],
  onDate: null,
  at: "15:00",
  nextRunAt: "2026-11-06T09:30:00.000Z",
  skillId: null,
};

const post = (body: unknown) => new Request("http://localhost/api/rahat/due", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function dueDeps(over: Partial<DueDeps> = {}): DueDeps {
  return {
    due: async () => [TASK],
    rules: async () => ({ quiet: null, closed: () => false }),
    claim: async () => true,
    skillInUse: async () => true,
    run: async () => "run-1",
    ran: async () => {},
    now: () => inIndia("2026-11-06", "16:00"),
    ...over,
  };
}

const FOUND = { ok: true, asker: { userId: "user-sharma", schoolId: "school-dev", side: "staff", staffId: "staff-sharma" }, deps: {}, tools: [], db: {} };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockNote.mockResolvedValue("recorded");
  mockCookies.mockResolvedValue({ get: (name: string) => (name === "rahat-device" ? { value: "r.1762300000" } : undefined) });
});

describe("POST /api/rahat/due", () => {
  it("runs the person's due tasks under their own sign-in, hands the work to after(), and says how many ran", async () => {
    mockStaffAsker.mockResolvedValue(FOUND);
    const ran = vi.fn(async () => {});
    mockRealDueDeps.mockReturnValue(dueDeps({ ran }));
    const res = await POST(post({ school: "dev-school" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ran: 1, skipped: 0 });
    expect(mockStaffAsker).toHaveBeenCalledWith("dev-school");
    expect(mockRealDueDeps).toHaveBeenCalledWith(FOUND);
    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(mockAfter.mock.calls[0]![0]).toBeInstanceOf(Promise);
    expect(ran).toHaveBeenCalledWith(TASK.id, "run-1", inIndia("2026-11-06", "16:00"));
    // The visit records a remembered device first, under the person's own sign-in, from the device's marker.
    expect(mockNote).toHaveBeenCalledWith(FOUND.db, "r.1762300000", expect.any(Date));
  });

  it("refuses with words before any run: no school, signed out, not this school's staff, the school not answering", async () => {
    expect((await POST(post({}))).status).toBe(400);
    expect((await POST(new Request("http://localhost/api/rahat/due", { method: "POST", body: "not json" }))).status).toBe(400);
    for (const [refusal, status, error] of [
      ["sign_in", 401, BAR_WORDS.signIn],
      ["not_staff", 403, BAR_WORDS.notYours],
      ["try_again", 502, BAR_WORDS.unreachable],
    ] as const) {
      mockStaffAsker.mockResolvedValueOnce({ ok: false, refusal });
      const res = await POST(post({ school: "dev-school" }));
      expect(res.status).toBe(status);
      expect(await res.json()).toEqual({ ok: false, error });
    }
    expect(mockRealDueDeps).not.toHaveBeenCalled();
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it("says the school isn't answering when the runs fail, and keeps the failure off after()", async () => {
    mockStaffAsker.mockResolvedValue(FOUND);
    mockRealDueDeps.mockReturnValue(
      dueDeps({
        due: async () => {
          throw new Error("read failed");
        },
      }),
    );
    const res = await POST(post({ school: "dev-school" }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.unreachable });
    // The promise handed to after() settles without throwing.
    await expect(mockAfter.mock.calls[0]![0]).resolves.toBeUndefined();
  });
});
