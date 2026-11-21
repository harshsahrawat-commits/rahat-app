import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { countedLeave, countedSpan, readMyEmergencyNews } from "./emergency-read";
import { readPeopleIApprove, stillHere } from "./read";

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

  it("says nothing of a decision once its emergency counts no leave any more", async () => {
    // Decided without pay, then taken back before school began: her leave is cancelled, so no day counts (the reviewer's (f) on #918).
    const news = await readMyEmergencyNews(
      actor({
        "leave_emergencies.select": {
          data: [{ absence_id: "a1", starts_on: "2026-11-21", ends_on: "2026-11-24", reason: "other", pay: "unpaid", decided_by: "verma", decided_at: "2026-11-21T03:00:00Z" }],
        },
        "staff.select": { data: [{ id: "verma", full_name: "Mr Verma" }] },
        "staff_leaves.select": { data: [] },
        "leave_types.select": { data: [{ id: "unpaid", paid: false }] },
      }),
      "2026-11-20T00:00:00Z",
    );
    expect(news).toEqual([]);
  });

  it("names only the paid days when it stays paid leave, not the days without pay from the start", async () => {
    // 21 to 26 November: two Casual days, then without pay once her days ran out (the reviewer's (g) on #918).
    const news = await readMyEmergencyNews(
      actor({
        "leave_emergencies.select": {
          data: [{ absence_id: "a1", starts_on: "2026-11-21", ends_on: "2026-11-26", reason: "unwell", pay: "paid", decided_by: null, decided_at: "2026-11-27T06:00:00Z" }],
        },
        "staff_leaves.select": {
          data: [
            { absence_id: "a1", leave_type_id: "casual", starts_on: "2026-11-21", ends_on: "2026-11-22", back_on: null },
            { absence_id: "a1", leave_type_id: "unpaid", starts_on: "2026-11-23", ends_on: "2026-11-26", back_on: null },
          ],
        },
        "leave_types.select": {
          data: [
            { id: "casual", paid: true },
            { id: "unpaid", paid: false },
          ],
        },
      }),
      "2026-11-20T00:00:00Z",
    );
    expect(news).toEqual([expect.objectContaining({ startsOn: "2026-11-21", endsOn: "2026-11-22", pay: "paid", deciderName: null })]);
  });
});

describe("the people whose emergencies an approver still decides", () => {
  it("keeps someone who has left, however long ago, for their emergency, and leaves them out of everything else", async () => {
    const a = actor({
      "rpc.staff_i_approve_leave": { data: ["sharma", "rao"] },
      "staff.select": {
        data: [
          { id: "rao", full_name: "Mrs Rao", left_on: null },
          { id: "sharma", full_name: "Mrs Sharma", left_on: "2026-10-25" },
        ],
      },
    });
    // Her emergency ran from 20 October to 19 November and her last day was recorded as 25 October: it is still decided
    // until 3 December, 14 days after the emergency's own last day, so her last day sets no limit here.
    const everyone = await readPeopleIApprove(a.supabase, "school", "2026-11-21", { withLeavers: true });
    expect(everyone).toEqual([
      { id: "rao", name: "Mrs Rao", leftOn: null },
      { id: "sharma", name: "Mrs Sharma", leftOn: "2026-10-25" },
    ]);
    expect((a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("staff")).not.toContainEqual(expect.objectContaining({ method: "or" }));
    expect(stillHere(everyone, "2026-11-21")).toEqual([{ id: "rao", name: "Mrs Rao", leftOn: null }]);
    // Without them, only the staff still here are read, as before.
    const b = actor({ "rpc.staff_i_approve_leave": { data: ["rao"] }, "staff.select": { data: [{ id: "rao", full_name: "Mrs Rao", left_on: null }] } });
    expect(await readPeopleIApprove(b.supabase, "school", "2026-11-21")).toEqual([{ id: "rao", name: "Mrs Rao" }]);
    expect((b.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("staff")).toContainEqual(
      expect.objectContaining({ method: "or", args: ["left_on.is.null,left_on.gte.2026-11-21"] }),
    );
  });
});
