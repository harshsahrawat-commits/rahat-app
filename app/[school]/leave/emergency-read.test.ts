import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { countedLeave, countedSpan, readEmergenciesToDecide, readMyEmergencyNews } from "./emergency-read";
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

describe("the emergencies an approver decides", () => {
  const people = [{ id: "sharma", name: "Mrs Sharma" }] as never;
  const day = { staff_id: "sharma", starts_on: "2026-11-19", ends_on: "2026-11-19" };
  const A = { ...day, absence_id: "a", reason: "unwell", note: "A fever this morning.", created_at: "2026-11-19T01:30:00Z" };
  const B = { ...day, absence_id: "b", reason: "family_emergency", note: "My father is in hospital.", created_at: "2026-11-19T05:00:00Z" };
  const half = { absence_id: "a", leave_type_id: "casual", starts_on: "2026-11-19", ends_on: "2026-11-19", back_on: null };
  const periods = [
    { id: "p1", name: "Period 1", starts_at: "08:00:00" },
    { id: "p2", name: "Period 2", starts_at: "08:40:00" },
    { id: "p5", name: "Period 5", starts_at: "11:00:00" },
  ];
  /** The undecided emergencies with leave, then every report of their days. */
  const reads = (cards: unknown[], reports: unknown[], facts: unknown[]): MockResponses => ({
    "leave_emergencies.select": (chain: CallRecord[]) => ({ data: chain.some((c) => c.method === "is") ? cards : reports }),
    "staff_leaves.select": { data: [half] },
    "leave_types.select": { data: [{ id: "casual", name: "Casual leave", paid: true }] },
    "rpc.leave_emergency_reports": { data: facts },
    "timetable_periods.select": { data: periods },
  });

  it("reads a day's only report on its own row, asking nothing more of the database", async () => {
    const a = actor(reads([A], [A], []));
    expect(await readEmergenciesToDecide(a, "2026-11-21", people)).toEqual([
      expect.objectContaining({ absenceId: "a", name: "Mrs Sharma", reports: [{ reason: "unwell", words: "A fever this morning.", periods: null }], countsAs: ["Casual leave"] }),
    ]);
    expect((a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.leave_emergency_reports")).toEqual([]);
  });

  it("reads every report of a day reported more than once, each with its periods in the day's order (#919)", async () => {
    // Periods 2 and 1 away unwell, then Period 5 for a family emergency: half a day between them, on the first one's leave.
    const [card] = await readEmergenciesToDecide(
      actor(
        reads([A], [A, B], [
          { absence_id: "a", period_ids: ["p2", "p1"], stands: true },
          { absence_id: "b", period_ids: ["p5"], stands: true },
        ]),
      ),
      "2026-11-21",
      people,
    );
    expect(card!.reports).toEqual([
      { reason: "unwell", words: "A fever this morning.", periods: ["Period 1", "Period 2"] },
      { reason: "family_emergency", words: "My father is in hospital.", periods: ["Period 5"] },
    ]);
  });

  it("leaves out a report taken back before its periods, also when the half day is on its leave", async () => {
    const [card] = await readEmergenciesToDecide(
      actor(
        reads([A], [A, B], [
          { absence_id: "a", period_ids: ["p1"], stands: false },
          { absence_id: "b", period_ids: ["p5"], stands: true },
        ]),
      ),
      "2026-11-21",
      people,
    );
    expect(card!.reports).toEqual([{ reason: "family_emergency", words: "My father is in hospital.", periods: ["Period 5"] }]);
  });

  it("keeps its own report when the database names none that stands, and never reads another person's or another day's", async () => {
    const other = { ...B, absence_id: "c", staff_id: "rao" };
    const later = { ...B, absence_id: "d", starts_on: "2026-11-20", ends_on: "2026-11-20" };
    const long = { ...B, absence_id: "e", ends_on: "2026-11-20" };
    const a = actor(reads([A], [A, other, later, long], []));
    const [card] = await readEmergenciesToDecide(a, "2026-11-21", people);
    expect(card!.reports).toEqual([{ reason: "unwell", words: "A fever this morning.", periods: null }]);
    expect((a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.leave_emergency_reports")).toEqual([]);
  });
});
