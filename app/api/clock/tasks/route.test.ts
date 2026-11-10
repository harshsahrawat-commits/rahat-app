import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AwayOutcome } from "@/lib/agent/away";

// The address the database's five-minute job calls for "while I'm gone".
// What is tested is its contract: nothing runs without the clock's secret or
// without a usable signing key, the answer and the log carry counts only, and
// a call writes nothing to clock_runs, the hourly clock's heartbeat. The
// rule itself is lib/agent/away.test.ts.
const { mockAdmin, mockRunAway, mockRealAwayDeps } = vi.hoisted(() => ({ mockAdmin: vi.fn(), mockRunAway: vi.fn(), mockRealAwayDeps: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));
vi.mock("@/lib/supabase/away", () => ({ createAwayClient: vi.fn() }));
vi.mock("@/lib/agent/away-deps", () => ({ realAwayDeps: mockRealAwayDeps }));
vi.mock("@/lib/agent/away", async (original) => ({ ...(await original<typeof import("@/lib/agent/away")>()), runAway: mockRunAway }));

import { POST } from "./route";

const SECRET = "a".repeat(40);
const KEY = JSON.stringify({ ...generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }), kid: "kid-1" });
const DONE: AwayOutcome = { people: 2, ran: 3, skipped: 0, held: 1, prepared: 2, notStaff: 0, failed: 0, left: 0 };

/** The service-role client: the route hands it to the away deps and reads nothing with it itself. */
function wireAdmin() {
  const from = vi.fn();
  mockAdmin.mockReturnValue({ from });
  return { from };
}

const call = (authorization?: string) =>
  POST(new Request("https://app.example/api/clock/tasks", { method: "POST", headers: authorization ? { authorization } : {}, body: "{}" }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RAHAT_CLOCK_SECRET", SECRET);
  vi.stubEnv("RAHAT_AWAY_SIGNING_KEY", KEY);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  mockRunAway.mockResolvedValue({ ...DONE });
  mockRealAwayDeps.mockReturnValue({});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/clock/tasks", () => {
  it("runs the people due under their passes, answering and logging counts only, and leaves the hourly heartbeat alone", async () => {
    const { from } = wireAdmin();
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, outcome: "ok", away: DONE });
    expect(from).not.toHaveBeenCalled();
    expect(vi.mocked(console.info).mock.calls).toEqual([["[clock/tasks] ok", JSON.stringify(DONE)]]);
    expect(mockRealAwayDeps.mock.calls[0]![0]).toMatchObject({ key: { kid: "kid-1" } });
    expect(mockRunAway.mock.calls[0]![1]).toEqual({ stopBy: expect.any(Number) });
  });

  it("answers 401 to a wrong token, and 503 without the secret, running nothing", async () => {
    wireAdmin();
    expect((await call("Bearer wrong")).status).toBe(401);
    vi.stubEnv("RAHAT_CLOCK_SECRET", "short");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
    expect(mockRunAway).not.toHaveBeenCalled();
  });

  it("answers 503 without a usable signing key, and logs only what is wrong with it", async () => {
    wireAdmin();
    for (const key of ["", "not json", JSON.stringify({ kty: "EC", crv: "P-256", kid: "kid-1", x: "AAAA", y: "AAAA" })]) {
      vi.stubEnv("RAHAT_AWAY_SIGNING_KEY", key);
      const res = await call(`Bearer ${SECRET}`);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, error: "unconfigured" });
    }
    expect(mockRunAway).not.toHaveBeenCalled();
    const logged = vi.mocked(console.error).mock.calls.map((c) => String(c[0]));
    expect(logged).toEqual([
      "[clock/tasks] RAHAT_AWAY_SIGNING_KEY is missing; nothing ran",
      "[clock/tasks] RAHAT_AWAY_SIGNING_KEY is unreadable; nothing ran",
      "[clock/tasks] RAHAT_AWAY_SIGNING_KEY is public_only; nothing ran",
    ]);
  });

  it("says failed when nobody's tasks could be read", async () => {
    wireAdmin();
    mockRunAway.mockRejectedValue(new Error("rahat_away_due failed"));
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, outcome: "failed", away: null });
    expect(vi.mocked(console.info).mock.calls).toEqual([["[clock/tasks] failed", JSON.stringify({ failed: 1 })]]);
  });
});
