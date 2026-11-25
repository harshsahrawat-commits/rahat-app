import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NightClockOutcome } from "@/lib/adapting/night-run";

// The address the database's rahat-night job calls. What is tested is its
// contract: nothing runs without the clock's secret or a service-role
// client, and the answer carries counts only. The steps themselves are
// lib/adapting/night-run.test.ts.
const { mockAdmin, mockRun } = vi.hoisted(() => ({ mockAdmin: vi.fn(), mockRun: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));
vi.mock("@/lib/adapting/night-run", () => ({ runNightClock: mockRun }));

import { POST } from "./route";

const SECRET = "n".repeat(40);
const DONE: NightClockOutcome = { phase: "send", nightOn: "2026-11-25", sent: 2, saved: 1, toAsk: 0, asked: 0, failed: 0, errors: 0, noKey: false };

const call = (authorization?: string) =>
  POST(new Request("https://app.example/api/clock/night", { method: "POST", headers: authorization ? { authorization } : {}, body: "{}" }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("RAHAT_CLOCK_SECRET", SECRET);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  mockAdmin.mockReturnValue({ from: vi.fn(), rpc: vi.fn() });
  mockRun.mockResolvedValue({ ...DONE });
});

describe("POST /api/clock/night", () => {
  it("runs nothing without the clock's secret, or with a wrong one", async () => {
    vi.stubEnv("RAHAT_CLOCK_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(503);
    vi.stubEnv("RAHAT_CLOCK_SECRET", SECRET);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call()).status).toBe(401);
    expect(mockRun).not.toHaveBeenCalled();
  });

  it("runs nothing without a service-role client", async () => {
    mockAdmin.mockImplementation(() => {
      throw new Error("no key");
    });
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "unconfigured" });
    expect(mockRun).not.toHaveBeenCalled();
  });

  it("runs the night's step with a minute to start direct calls in, and answers its counts, never cached", async () => {
    const before = Date.now();
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, night: DONE });
    const [, now, stopBy] = mockRun.mock.calls[0]!;
    expect(now).toBeInstanceOf(Date);
    expect(stopBy).toBeGreaterThanOrEqual(before + 60_000);
    expect(stopBy).toBeLessThanOrEqual(Date.now() + 60_000);
  });

  it("answers 500 when a step could not be done, so the database's log shows it", async () => {
    mockRun.mockResolvedValue({ ...DONE, errors: 1 });
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect((await res.json()).ok).toBe(false);
  });
});
