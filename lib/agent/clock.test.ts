import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { rahatOutcome, runRahatClock } from "./clock";

describe("runRahatClock", () => {
  it("runs the records upkeep once and keeps its counts, and only its counts", async () => {
    const db = createMockSupabase({
      responses: { "rpc.rahat_records_upkeep": { data: { chats_removed: 3, cards_expired: 1, note: "never kept" }, error: null } },
    });
    const counts = await runRahatClock(db as never);
    expect(counts).toEqual({ failed: false, chats_removed: 3, cards_expired: 1 });
    expect(db.callsFor("rpc.rahat_records_upkeep")).toHaveLength(1);
    expect(rahatOutcome(counts)).toBe("ok");
  });

  it("reports a failed call without throwing, so the next hour tries again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = createMockSupabase({ responses: { "rpc.rahat_records_upkeep": { data: null, error: { code: "42501", message: "permission denied" } } } });
    const counts = await runRahatClock(db as never);
    expect(counts).toEqual({ failed: true });
    expect(rahatOutcome(counts)).toBe("failed");
  });
});
