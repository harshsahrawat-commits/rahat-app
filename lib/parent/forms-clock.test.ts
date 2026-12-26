import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { formsClockHadWork, formsOutcome, runFormsClock } from "./forms-clock";

// Rahat asks families by itself to check a child's details before an official
// form (Harsh, 22 December 2026; migration 20261225040000). Whom it asks, and
// that it asks once, is the database's (family_forms_due()) and tested in
// supabase/rls.integration.test.ts; here the database is mocked.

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

describe("asking families before an official form, on Rahat's clock", () => {
  it("On 1 September the hourly clock asks the families, with nobody in the office pressing anything, and counts them", async () => {
    const { db, rpc } = dbAnswering({ data: 214, error: null });
    const r = await runFormsClock(db);
    expect(rpc.mock.calls).toEqual([["ask_families_before_forms"]]);
    expect(r).toEqual({ failed: false, asked: 214 });
    expect(formsOutcome(r)).toBe("ok");
    expect(formsClockHadWork(r)).toBe(true);
  });

  it("an hour with nobody to ask is an idle one", async () => {
    const r = await runFormsClock(dbAnswering({ data: 0, error: null }).db);
    expect(r).toEqual({ failed: false, asked: 0 });
    expect(formsClockHadWork(r)).toBe(false);
  });

  it("a failed call is logged and counted as failed, so the next hour tries again", async () => {
    const r = await runFormsClock(dbAnswering({ data: null, error: { code: "42501", message: "permission denied" } }).db);
    expect(r).toEqual({ failed: true, asked: 0 });
    expect(formsOutcome(r)).toBe("failed");
    expect(formsClockHadWork(r)).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("[clock]"), "42501", "permission denied");
  });
});
