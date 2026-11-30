import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { LEAVERS_PER_CALL, leaversOutcome, runLeaversClock } from "./clock";

// A leaver's working files pass on Rahat's clock the day after her last day
// (L7a; migration 20261201140000). Whose files pass, and to whom, is the
// database's (documents_pass_on_leavers()); here the database is mocked.

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

const dbAnswering = (answer: { data: unknown; error: { code: string; message: string } | null }) => {
  const rpc = vi.fn(async () => answer);
  return { db: { rpc } as unknown as SupabaseClient<Database>, rpc };
};

describe("a leaver's working files on Rahat's clock", () => {
  it("passes the files of everyone whose last day has passed, a capped number of people an hour, and counts them", async () => {
    const { db, rpc } = dbAnswering({ data: 2, error: null });
    const r = await runLeaversClock(db);
    expect(rpc).toHaveBeenCalledWith("documents_pass_on_leavers", { p_limit: LEAVERS_PER_CALL });
    expect(r).toEqual({ failed: false, passed: 2 });
    expect(leaversOutcome(r)).toBe("ok");
  });

  it("counts a failed call as failed and logs no name, so the next hour tries again", async () => {
    const { db } = dbAnswering({ data: null, error: { code: "42501", message: "permission denied" } });
    const r = await runLeaversClock(db);
    expect(r).toEqual({ failed: true, passed: 0 });
    expect(leaversOutcome(r)).toBe("failed");
  });
});
