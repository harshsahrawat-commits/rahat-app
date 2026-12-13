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

  it("ends a piece she came back from on the last day before it that counts, never a closed day between (#1041)", () => {
    // Saturday 21 to Monday 23 November, back on Monday morning: Sunday the 22nd was never leave.
    const satToMon = [{ absence_id: "a1", leave_type_id: "casual", starts_on: "2026-11-21", ends_on: "2026-11-23", back_on: "2026-11-23" }];
    const sundaysOff = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0;
    expect(countedLeave(satToMon, "a1", sundaysOff).map((l) => [l.starts_on, l.endsOn])).toEqual([["2026-11-21", "2026-11-21"]]);
    // Friday 20 to Monday 23 with Saturday off too: it ran to Friday.
    const friToMon = [{ ...satToMon[0]!, starts_on: "2026-11-20" }];
    const weekendsOff = (day: string) => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
    expect(countedLeave(friToMon, "a1", weekendsOff).map((l) => l.endsOn)).toEqual(["2026-11-20"]);
    // A piece with no day that counts before she came back (its first day made a holiday since) counts nothing, as the database says (#1040).
    expect(countedLeave(satToMon, "a1", weekendsOff)).toEqual([]);
    // Back on its first day: nothing of it counts.
    expect(countedLeave([{ ...satToMon[0]!, back_on: "2026-11-21" }], "a1", sundaysOff)).toEqual([]);
  });

  it("ends a piece she did not come back early from on its last open day, once its own last day is made a holiday (#1056)", () => {
    // Wednesday 25 to Friday 27 November, and the district then closed schools on Friday: it ran to Thursday.
    const wedToFri = [{ absence_id: "a1", leave_type_id: "casual", starts_on: "2026-11-25", ends_on: "2026-11-27", back_on: null }];
    const fridayClosed = (day: string) => day !== "2026-11-27";
    expect(countedLeave(wedToFri, "a1", fridayClosed).map((l) => [l.starts_on, l.endsOn])).toEqual([["2026-11-25", "2026-11-26"]]);
    // Back after its last day, as when she said so on the Monday after: the same.
    expect(countedLeave([{ ...wedToFri[0]!, back_on: "2026-11-30" }], "a1", fridayClosed).map((l) => l.endsOn)).toEqual(["2026-11-26"]);
    // A closed day in the middle stays inside the span: only the last day moves.
    expect(countedLeave(wedToFri, "a1", (day) => day !== "2026-11-26").map((l) => l.endsOn)).toEqual(["2026-11-27"]);
    // Every day of it made a holiday: it counts nothing, as the database says its report no longer stands (#1040).
    expect(countedLeave(wedToFri, "a1", () => false)).toEqual([]);
  });
});

/** The school's calendar this session: Saturdays open, and Friday 27 November closed for a holiday. */
const calendarReads: MockResponses = {
  "academic_sessions.select": { data: [{ id: "ses", starts_on: "2026-04-01", ends_on: "2027-03-31" }] },
  "calendar_weeks.select": { data: [{ session_id: "ses", id: "w", class_level_id: null, saturdays: "all" }] },
  "calendar_days.select": {
    data: [
      { session_id: "ses", id: "d", kind: "closed", name: "Holiday", starts_on: "2026-11-27", ends_on: "2026-11-27", whole_school: true, marks_due_on: null, created_at: "2026-11-01T00:00:00Z", calendar_day_classes: [] },
    ],
  },
};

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

  it("an emergency the admin corrected to paid leave is her news, naming who corrected it, with every day it counts", async () => {
    const news = await readMyEmergencyNews(
      actor({
        "leave_emergencies.select": {
          data: [
            {
              absence_id: "a1", starts_on: "2026-12-14", ends_on: "2026-12-14", reason: "family_emergency", pay: "paid",
              decided_by: "kapoor", decided_at: "2026-12-14T06:00:00Z", corrected_by: "rao", corrected_at: "2026-12-15T06:00:00Z",
            },
          ],
        },
        "staff.select": { data: [{ id: "kapoor", full_name: "Mrs Kapoor" }, { id: "rao", full_name: "Mrs Rao" }] },
        "staff_leaves.select": { data: [{ absence_id: "a1", leave_type_id: "casual", starts_on: "2026-12-14", ends_on: "2026-12-14", back_on: null }] },
        "leave_types.select": { data: [{ id: "casual", paid: true }] },
      }),
      "2026-12-10T00:00:00Z",
    );
    expect(news).toEqual([
      expect.objectContaining({ absenceId: "a1", startsOn: "2026-12-14", endsOn: "2026-12-14", pay: "paid", deciderName: "Mrs Kapoor", correctorName: "Mrs Rao", correctedAt: "2026-12-15T06:00:00Z" }),
    ]);
  });

  it("words the last day the school was open before she came back, not a closed day between (#1041)", async () => {
    // Reported Wednesday 25 to Monday 30 November, back on Saturday the 28th: Friday the 27th was a holiday, so it ran to Thursday.
    const a = actor({
      ...calendarReads,
      "leave_emergencies.select": {
        data: [{ absence_id: "a1", starts_on: "2026-11-25", ends_on: "2026-11-30", reason: "unwell", pay: "unpaid", decided_by: null, decided_at: "2026-11-28T06:00:00Z" }],
      },
      "staff_leaves.select": { data: [{ absence_id: "a1", leave_type_id: "unpaid", starts_on: "2026-11-25", ends_on: "2026-11-30", back_on: "2026-11-28" }] },
      "leave_types.select": { data: [{ id: "unpaid", paid: false }] },
    });
    expect(await readMyEmergencyNews(a, "2026-11-20T00:00:00Z")).toEqual([expect.objectContaining({ startsOn: "2026-11-25", endsOn: "2026-11-26" })]);
  });

  it("words the last day the school was open when her own last day was made a holiday since (#1056)", async () => {
    // Reported Wednesday 25 to Friday 27 November, not back early, and Friday the 27th made a holiday since: it ran to Thursday.
    const a = actor({
      ...calendarReads,
      "leave_emergencies.select": {
        data: [{ absence_id: "a1", starts_on: "2026-11-25", ends_on: "2026-11-27", reason: "unwell", pay: "unpaid", decided_by: null, decided_at: "2026-11-28T06:00:00Z" }],
      },
      "staff_leaves.select": { data: [{ absence_id: "a1", leave_type_id: "unpaid", starts_on: "2026-11-25", ends_on: "2026-11-27", back_on: null }] },
      "leave_types.select": { data: [{ id: "unpaid", paid: false }] },
    });
    expect(await readMyEmergencyNews(a, "2026-11-20T00:00:00Z")).toEqual([expect.objectContaining({ startsOn: "2026-11-25", endsOn: "2026-11-26" })]);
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

  it("reads no calendar when no leave is left to count", async () => {
    const a = actor({
      "leave_emergencies.select": {
        data: [{ absence_id: "a1", starts_on: "2026-11-21", ends_on: "2026-11-24", reason: "other", pay: "unpaid", decided_by: null, decided_at: "2026-11-21T03:00:00Z" }],
      },
      "staff_leaves.select": { data: [] },
      "leave_types.select": { data: [{ id: "unpaid", paid: false }] },
    });
    expect(await readMyEmergencyNews(a, "2026-11-20T00:00:00Z")).toEqual([]);
    expect((a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("calendar_days")).toEqual([]);
  });

  it("names only the paid days when it stays paid leave, not the days without pay from the start", async () => {
    // 23 to 26 November: two Casual days, then without pay once her days ran out (the reviewer's (g) on #918).
    const news = await readMyEmergencyNews(
      actor({
        "leave_emergencies.select": {
          data: [{ absence_id: "a1", starts_on: "2026-11-23", ends_on: "2026-11-26", reason: "unwell", pay: "paid", decided_by: null, decided_at: "2026-11-27T06:00:00Z" }],
        },
        "staff_leaves.select": {
          data: [
            { absence_id: "a1", leave_type_id: "casual", starts_on: "2026-11-23", ends_on: "2026-11-24", back_on: null },
            { absence_id: "a1", leave_type_id: "unpaid", starts_on: "2026-11-25", ends_on: "2026-11-26", back_on: null },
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
    expect(news).toEqual([expect.objectContaining({ startsOn: "2026-11-23", endsOn: "2026-11-24", pay: "paid", deciderName: null })]);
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
  const on19 = { startsOn: "2026-11-19", endsOn: "2026-11-19", cameBack: false };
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
      expect.objectContaining({ absenceId: "a", name: "Mrs Sharma", reports: [{ reason: "unwell", words: "A fever this morning.", part: null }], countsAs: ["Casual leave"] }),
    ]);
    expect((a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.leave_emergency_reports")).toEqual([]);
  });

  it("reads every report of a day reported more than once, each with its periods in the day's order (#919)", async () => {
    // Periods 2 and 1 away unwell, then Period 5 for a family emergency: half a day between them, on the first one's leave.
    const [card] = await readEmergenciesToDecide(
      actor(
        reads([A], [A, B], [
          { absence_id: "a", period_ids: ["p2", "p1"], stands: true, last_on: "2026-11-19", came_back: false },
          { absence_id: "b", period_ids: ["p5"], stands: true, last_on: "2026-11-19", came_back: false },
        ]),
      ),
      "2026-11-21",
      people,
    );
    expect(card!.reports).toEqual([
      { reason: "unwell", words: "A fever this morning.", part: { ...on19, periods: ["Period 1", "Period 2"] } },
      { reason: "family_emergency", words: "My father is in hospital.", part: { ...on19, periods: ["Period 5"] } },
    ]);
  });

  it("reads a report of several days she came back from with another report of the day she came back (#919)", async () => {
    // Away from the 18th to the 20th, back part-way through the 19th, then away again for Period 5 that day:
    // the 19th's half day is on the long report's leave, so its card reads both.
    const long = { ...A, starts_on: "2026-11-18", ends_on: "2026-11-20" };
    const longLeave = [
      { absence_id: "a", leave_type_id: "casual", starts_on: "2026-11-18", ends_on: "2026-11-20", back_on: "2026-11-19" },
      { absence_id: "a", leave_type_id: "casual", starts_on: "2026-11-19", ends_on: "2026-11-19", back_on: null },
    ];
    const facts = [
      { absence_id: "a", period_ids: null, stands: true, last_on: "2026-11-19", came_back: true },
      { absence_id: "b", period_ids: ["p5"], stands: true, last_on: "2026-11-19", came_back: false },
    ];
    const [card] = await readEmergenciesToDecide(actor({ ...reads([long], [long, B], facts), "staff_leaves.select": { data: longLeave } }), "2026-11-21", people);
    expect(card).toMatchObject({ startsOn: "2026-11-18", endsOn: "2026-11-19" });
    expect(card!.reports).toEqual([
      { reason: "unwell", words: "A fever this morning.", part: { startsOn: "2026-11-18", endsOn: "2026-11-19", periods: null, cameBack: true } },
      { reason: "family_emergency", words: "My father is in hospital.", part: { ...on19, periods: ["Period 5"] } },
    ]);
    // A report of the day after she came back is another day's: the long report no longer stands for it.
    const next = { ...B, starts_on: "2026-11-20", ends_on: "2026-11-20" };
    const nextLeave = [{ absence_id: "b", leave_type_id: "casual", starts_on: "2026-11-20", ends_on: "2026-11-20", back_on: null }];
    const [alone] = await readEmergenciesToDecide(
      actor({ ...reads([next], [long, next], [facts[0]!, { ...facts[1]!, last_on: "2026-11-20" }]), "staff_leaves.select": { data: nextLeave } }),
      "2026-11-21",
      people,
    );
    expect(alone!.reports).toEqual([{ reason: "family_emergency", words: "My father is in hospital.", part: { startsOn: "2026-11-20", endsOn: "2026-11-20", periods: ["Period 5"], cameBack: false } }]);
  });

  it("spans the card to the last day the school was open before she came back (#1041)", async () => {
    // Mrs Sharma reported on Saturday 21 November for Monday too, and on Monday morning said she is back.
    const sat = { ...A, starts_on: "2026-11-21", ends_on: "2026-11-23" };
    const satLeave = [{ absence_id: "a", leave_type_id: "casual", starts_on: "2026-11-21", ends_on: "2026-11-23", back_on: "2026-11-23" }];
    const [card] = await readEmergenciesToDecide(actor({ ...calendarReads, ...reads([sat], [sat], []), "staff_leaves.select": { data: satLeave } }), "2026-11-23", people);
    expect(card).toMatchObject({ startsOn: "2026-11-21", endsOn: "2026-11-21" });
  });

  it("spans the card to the last open day when its own last day was made a holiday since, and asks nothing once every day was (#1056)", async () => {
    // Mrs Sharma reported on Wednesday 25 November for Friday too, and Friday the 27th was then made a holiday.
    const wed = { ...A, starts_on: "2026-11-25", ends_on: "2026-11-27" };
    const wedLeave = [{ absence_id: "a", leave_type_id: "casual", starts_on: "2026-11-25", ends_on: "2026-11-27", back_on: null }];
    const [card] = await readEmergenciesToDecide(actor({ ...calendarReads, ...reads([wed], [wed], []), "staff_leaves.select": { data: wedLeave } }), "2026-11-27", people);
    expect(card).toMatchObject({ startsOn: "2026-11-25", endsOn: "2026-11-26" });
    // A report of the holiday alone no longer stands: no card asks the approver to decide it.
    const fri = { ...A, starts_on: "2026-11-27", ends_on: "2026-11-27" };
    const friLeave = [{ absence_id: "a", leave_type_id: "casual", starts_on: "2026-11-27", ends_on: "2026-11-27", back_on: null }];
    expect(await readEmergenciesToDecide(actor({ ...calendarReads, ...reads([fri], [fri], []), "staff_leaves.select": { data: friLeave } }), "2026-11-27", people)).toEqual([]);
  });

  it("leaves out a report taken back before its periods, also when the half day is on its leave", async () => {
    const [card] = await readEmergenciesToDecide(
      actor(
        reads([A], [A, B], [
          { absence_id: "a", period_ids: ["p1"], stands: false, last_on: null, came_back: true },
          { absence_id: "b", period_ids: ["p5"], stands: true, last_on: "2026-11-19", came_back: false },
        ]),
      ),
      "2026-11-21",
      people,
    );
    expect(card!.reports).toEqual([{ reason: "family_emergency", words: "My father is in hospital.", part: { ...on19, periods: ["Period 5"] } }]);
  });

  it("keeps its own report when the database names none that stands, and never reads another person's or another day's", async () => {
    const other = { ...B, absence_id: "c", staff_id: "rao" };
    const later = { ...B, absence_id: "d", starts_on: "2026-11-20", ends_on: "2026-11-20" };
    const a = actor(reads([A], [A, other, later], []));
    const [card] = await readEmergenciesToDecide(a, "2026-11-21", people);
    expect(card!.reports).toEqual([{ reason: "unwell", words: "A fever this morning.", part: null }]);
    expect((a.supabase as unknown as { callsFor: (t: string) => CallRecord[] }).callsFor("rpc.leave_emergency_reports")).toEqual([]);
  });
});
