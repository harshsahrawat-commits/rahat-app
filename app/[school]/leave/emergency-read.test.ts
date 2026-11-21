import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { countedLeave, countedSpan, readMyEmergencyNews } from "./emergency-read";

const actor = (responses: MockResponses) => ({ supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: "school", staffId: "sharma" });

describe("the days an emergency still counts", () => {
  it("stops each piece the day before she came back, and reads only that emergency's pieces", () => {
    const leaves = [
      { absence_id: "a1", leave_type_id: "casual", starts_on: "2026-11-21", ends_on: "2026-11-22", back_on: null },
      { absence_id: "a1", leave_type_id: "unpaid", starts_on: "2026-11-23", ends_on: "2026-11-26", back_on: "2026-11-25" },
      { absence_id: "a2", leave_type_id: "casual", starts_on: "2026-11-27", ends_on: "2026-11-27", back_on: null },
    ];
    const counted = countedLeave(leaves, "a1");
    expect(counted.map((l) => [l.starts_on, l.endsOn])).toEqual([
      ["2026-11-21", "2026-11-22"],
      ["2026-11-23", "2026-11-24"],
    ]);
    expect(countedSpan(counted)).toEqual({ startsOn: "2026-11-21", endsOn: "2026-11-24" });
    expect(countedSpan([])).toBeNull();
  });
});

describe("her news of a decision on her emergency", () => {
  it("words the days the leave still counts once she came back early, not the days first reported", async () => {
    // Reported 21 to 24 November, back on the 22nd, decided leave without pay (the reviewer's case on #918).
    const news = await readMyEmergencyNews(
      actor({
        "leave_emergencies.select": {
          data: [{ absence_id: "a1", starts_on: "2026-11-21", ends_on: "2026-11-24", reason: "unwell", pay: "unpaid", decided_by: "verma", decided_at: "2026-11-22T06:00:00Z" }],
        },
        "staff.select": { data: [{ id: "verma", full_name: "Mr Verma" }] },
        "staff_leaves.select": { data: [{ absence_id: "a1", leave_type_id: "unpaid", starts_on: "2026-11-21", ends_on: "2026-11-24", back_on: "2026-11-22" }] },
      }),
      "2026-11-20T00:00:00Z",
    );
    expect(news).toEqual([expect.objectContaining({ absenceId: "a1", startsOn: "2026-11-21", endsOn: "2026-11-21", pay: "unpaid", deciderName: "Mr Verma" })]);
  });

  it("keeps the reported days when no leave row is left to count", async () => {
    const news = await readMyEmergencyNews(
      actor({
        "leave_emergencies.select": {
          data: [{ absence_id: "a1", starts_on: "2026-11-21", ends_on: "2026-11-21", reason: "other", pay: "paid", decided_by: null, decided_at: "2026-11-22T06:00:00Z" }],
        },
        "staff_leaves.select": { data: [] },
      }),
      "2026-11-20T00:00:00Z",
    );
    expect(news).toEqual([expect.objectContaining({ startsOn: "2026-11-21", endsOn: "2026-11-21", deciderName: null })]);
  });
});
