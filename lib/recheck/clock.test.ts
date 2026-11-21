import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { recheckOutcome, runRecheckClock } from "./clock";

/**
 * Re-checking covers on Rahat's clock, with the database mocked: the counts
 * recheck_all() gives are kept, and a failure is logged, never thrown. What
 * it raises and withdraws is the database's, proven in the tenant-isolation
 * suite.
 */

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runRecheckClock", () => {
  it("keeps the hour's counts", async () => {
    const db = createMockSupabase({ user: null, responses: { "rpc.recheck_all": { data: { schools: 2, raised: 1, withdrawn: 3, lapsed: 0, offered_back: 1 } } } });
    const r = await runRecheckClock(db as never);
    expect(r).toEqual({ failed: false, counts: { schools: 2, raised: 1, withdrawn: 3, lapsed: 0, offered_back: 1 } });
    expect(recheckOutcome(r)).toBe("ok");
  });

  it("logs a failure and carries on", async () => {
    const db = createMockSupabase({ user: null, responses: { "rpc.recheck_all": { error: { code: "42501", message: "permission denied" } } } });
    const r = await runRecheckClock(db as never);
    expect(r).toEqual({ failed: true, counts: null });
    expect(recheckOutcome(r)).toBe("failed");
    expect(console.error).toHaveBeenCalled();
  });
});
