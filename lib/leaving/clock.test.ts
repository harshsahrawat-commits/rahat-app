import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { LEAVERS_PER_CALL, leaversOutcome, runLeaversClock } from "./clock";

// A leaver's working files pass on Rahat's clock the day after her last day
// (L7a; migration 20261201140000), and sorted files then follow their parts'
// holders each hour (F-068; migration 20261212030000). Whose files pass, and to
// whom, is the database's (documents_pass_on_leavers(), documents_follow_parts());
// here the database is mocked.

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

type Answer = { data: unknown; error: { code: string; message: string } | null };

const dbAnswering = (answers: Record<string, Answer>) => {
  const rpc = vi.fn(async (name: string) => answers[name]);
  return { db: { rpc } as unknown as SupabaseClient<Database>, rpc };
};

const DENIED = { data: null, error: { code: "42501", message: "permission denied" } };

describe("a leaver's working files on Rahat's clock", () => {
  it("passes the files of everyone whose last day has passed, a capped number of people an hour, and counts them", async () => {
    const { db, rpc } = dbAnswering({
      documents_pass_on_leavers: { data: 2, error: null },
      documents_follow_parts: { data: 0, error: null },
    });
    const r = await runLeaversClock(db);
    expect(rpc).toHaveBeenCalledWith("documents_pass_on_leavers", { p_limit: LEAVERS_PER_CALL });
    expect(r).toEqual({ failed: false, passed: 2, moved: 0 });
    expect(leaversOutcome(r)).toBe("ok");
  });

  it("moves sorted files on to whoever holds their part now, a capped number of people an hour, and counts them", async () => {
    const { db, rpc } = dbAnswering({
      documents_pass_on_leavers: { data: 0, error: null },
      documents_follow_parts: { data: 3, error: null },
    });
    const r = await runLeaversClock(db);
    expect(rpc).toHaveBeenCalledWith("documents_follow_parts", { p_limit: LEAVERS_PER_CALL });
    expect(r).toEqual({ failed: false, passed: 0, moved: 3 });
    expect(leaversOutcome(r)).toBe("ok");
  });

  it("counts a failed call as failed and logs no name, so the next hour tries again", async () => {
    const { db } = dbAnswering({ documents_pass_on_leavers: DENIED, documents_follow_parts: DENIED });
    const r = await runLeaversClock(db);
    expect(r).toEqual({ failed: true, passed: 0, moved: 0 });
    expect(leaversOutcome(r)).toBe("failed");
  });

  it("still moves files to their new holders when passing on fails, and the hour counts as failed", async () => {
    const { db } = dbAnswering({
      documents_pass_on_leavers: DENIED,
      documents_follow_parts: { data: 1, error: null },
    });
    const r = await runLeaversClock(db);
    expect(r).toEqual({ failed: true, passed: 0, moved: 1 });
    expect(leaversOutcome(r)).toBe("failed");
  });
});
