import { describe, expect, it, vi } from "vitest";
import type { LeaveKind, MyLeaveNow } from "@/app/[school]/leave/read";
import type { LeaveBalance, LeaveView } from "@/lib/leave/view";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ServerSupabase, StaffToolContext } from "./context";
import { balanceLine, countsInWords, kindNamed, leaveTools, REAL_LEAVE_TOOL_READS, type KindBalance, type LeaveToolReads } from "./leave";

// Leave from the Rahat bar (docs/leave.md, "From the Rahat bar"). Today is
// Tuesday 17 November 2026; Sunita teaches at the dev school, whose leave
// year runs from April.

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-sunita", schoolId: "school-dev", slug: "dev-school", today: "2026-11-17", sections: async () => [], who: { admin: false, codes: [] } };
const admin: StaffToolContext = { ...ctx, who: { admin: true, codes: [] } };
const ME = "staff-sunita";
const CASUAL = "11111111-1111-4111-8111-111111111111";
const MEDICAL = "22222222-2222-4222-8222-222222222222";
const MATERNITY = "33333333-3333-4333-8333-333333333333";

const KINDS: LeaveKind[] = [
  { id: CASUAL, name: "Casual leave", counts: "school_days" },
  { id: MEDICAL, name: "Medical leave", counts: "school_days" },
  { id: MATERNITY, name: "Maternity leave", counts: "all_days" },
];

const casual = (over: Partial<LeaveBalance> = {}): LeaveBalance => ({ typeId: CASUAL, name: "Casual leave", allowance: "year", allowed: 12, taken: 4, waiting: 0, left: 8, ...over });

const leave = (over: Partial<LeaveView> = {}): LeaveView => ({
  id: "lv1",
  staffId: ME,
  typeName: "Casual leave",
  startsOn: "2026-11-26",
  endsOn: "2026-11-27",
  half: null,
  source: "applied",
  state: "applied",
  backOn: null,
  note: null,
  declineReason: null,
  decidedBy: null,
  appliedAt: "2026-11-16T05:00:00Z",
  decidedAt: null,
  ...over,
});

const MINE: MyLeaveNow = {
  year: { startsOn: "2026-04-01", endsOn: "2027-03-31" },
  balances: [casual(), { typeId: MATERNITY, name: "Maternity leave", allowance: "each_time", allowed: 182, taken: 0, waiting: 0, left: null }],
  soon: [leave()],
};

function reads(over: Partial<LeaveToolReads> = {}) {
  return {
    me: vi.fn(async (): Promise<{ id: string; principal: boolean } | null> => ({ id: ME, principal: false })),
    away: vi.fn(async () => false),
    mine: vi.fn(async () => MINE),
    kinds: vi.fn(async () => KINDS),
    days: vi.fn(async () => 2),
    balance: vi.fn(async (): Promise<KindBalance | null> => ({ balance: casual(), paid: true })),
    onLeave: vi.fn(async () => []),
    ...over,
  } satisfies LeaveToolReads;
}

const tool = (r: LeaveToolReads, name: string, c: StaffToolContext = ctx) => leaveTools(c, r).find((t) => t.name === name)!;
const apply = (r: LeaveToolReads, input: Record<string, unknown>, c: StaffToolContext = ctx) =>
  tool(r, "apply_for_leave", c).run({ kind: "casual", from: "2026-11-20", to: "2026-11-21", half: null, note: null, ...input } as never, undefined);

describe("my_leave", () => {
  it("lists the person's own days of each kind and their leave still to come, with a button to their Leave page", async () => {
    const r = reads();
    const out = await tool(r, "my_leave").run({} as never, undefined);
    expect(r.mine).toHaveBeenCalledWith(ctx, ME);
    expect(out.output).toMatchObject({
      leaveYear: "1 April 2026 to 31 March 2027",
      days: [
        { kind: "Casual leave", allowed: 12, taken: 4, days: "8 of 12 days left" },
        { kind: "Maternity leave", days: "182 days each time" },
      ],
      stillToCome: [{ kind: "Casual leave", when: "26 to 27 November", standing: expect.any(String) }],
    });
    expect(out.links).toEqual([{ href: "/dev-school/leave", title: "Open Leave" }]);
  });

  it("says days waiting for a decision, and that none is still to come", async () => {
    const out = await tool(reads({ mine: vi.fn(async () => ({ ...MINE, balances: [casual({ waiting: 1.5 })], soon: [] })) }), "my_leave").run({} as never, undefined);
    expect(out.output).toMatchObject({ days: [{ waiting: "1.5 days waiting for a decision" }], stillToCome: expect.stringContaining("None") });
  });

  it("reads nothing for the admin, whose account takes no leave, or someone with no staff record", async () => {
    const r = reads();
    expect((await tool(r, "my_leave", admin).run({} as never, undefined)).output).toMatchObject({ notRead: expect.stringContaining("takes no leave") });
    expect(r.me).not.toHaveBeenCalled();
    expect((await tool(reads({ me: vi.fn(async () => null) }), "my_leave").run({} as never, undefined)).output).toMatchObject({ notRead: expect.stringContaining("no staff record") });
  });
});

describe("who_is_on_leave", () => {
  const ROWS = [
    { staffId: "a", name: "Ritu Sharma", startsOn: "2026-11-17", endsOn: "2026-11-17", half: true },
    { staffId: "a", name: "Ritu Sharma", startsOn: "2026-11-17", endsOn: "2026-11-17", half: true },
    { staffId: "b", name: "Amit Verma", startsOn: "2026-11-15", endsOn: "2026-11-19", half: false },
    { staffId: ME, name: "Sunita Teacher", startsOn: "2026-11-20", endsOn: "2026-11-20", half: true },
  ];

  it("reads a week from today by default, and names each person with their dates only, the person's own as You", async () => {
    const r = reads({ onLeave: vi.fn(async () => ROWS) });
    const out = await tool(r, "who_is_on_leave").run({ from: null, to: null } as never, undefined);
    expect(r.onLeave).toHaveBeenCalledWith(ctx, "2026-11-17", "2026-11-23");
    expect(out.output).toMatchObject({
      from: "Tuesday 17 November",
      to: "Monday 23 November",
      // Two halves of one day are the whole day away.
      onLeave: [{ name: "Ritu Sharma", when: "Tuesday 17 November" }, { name: "Amit Verma", when: "15 to 19 November" }, { name: "You", when: "Friday 20 November", half: "half a day" }],
    });
    expect((out.output as { onLeave: object[] }).onLeave[0]).not.toHaveProperty("half");
    // Names and dates only: no kind of leave, no note.
    expect(JSON.stringify(out.output)).not.toMatch(/Casual|Medical|kind"/);
    expect(out.line).toBe("3 on leave");
  });

  it("says nobody, and refuses more than 63 days or days the wrong way round", async () => {
    expect((await tool(reads(), "who_is_on_leave").run({ from: "2026-11-23", to: "2026-11-28" } as never, undefined)).output).toMatchObject({ nobody: expect.any(String) });
    const r = reads();
    expect((await tool(r, "who_is_on_leave").run({ from: "2026-11-17", to: "2027-01-19" } as never, undefined)).output).toMatchObject({ notRead: expect.stringContaining("63") });
    expect((await tool(r, "who_is_on_leave").run({ from: "2026-11-20", to: "2026-11-18" } as never, undefined)).output).toMatchObject({ notRead: expect.any(String) });
    expect(r.onLeave).not.toHaveBeenCalled();
    expect((await tool(reads(), "who_is_on_leave").run({ from: "2026-11-17", to: "2027-01-18" } as never, undefined)).output).not.toHaveProperty("notRead");
  });
});

describe("apply_for_leave", () => {
  it("proposes the kind they named, the days, what it counts and what they would have left, reading their own days", async () => {
    const r = reads();
    const out = await apply(r, { note: "Sister's wedding" });
    expect(r.days).toHaveBeenCalledWith(ctx, "school_days", "2026-11-20", "2026-11-21", null);
    expect(r.balance).toHaveBeenCalledWith(ctx, ME, CASUAL, "2026-11-20");
    expect(out.card).toEqual({
      tool: "apply_for_leave",
      title: "Apply for leave",
      proposal: {
        typeId: CASUAL,
        typeName: "Casual leave",
        startsOn: "2026-11-20",
        endsOn: "2026-11-21",
        half: null,
        note: "Sister's wedding",
        when: "Friday, 20 November 2026 to Saturday, 21 November 2026",
        counts: "2 school days",
        balance: "You have 8 of 12 days of Casual leave left this leave year. If this is approved, 6 will be left.",
      },
      cannotUndo: false,
    });
    expect(out.output).toMatchObject({ kind: "Casual leave", counts: "2 school days" });
  });

  it("marks a training she chose herself on the card, for a kind that uses her paid days", async () => {
    const out = await apply(reads({ kinds: vi.fn(async () => [{ ...KINDS[0]!, paidDays: true }]) }), { training: true });
    expect(out.card?.proposal).toMatchObject({ typeId: CASUAL, training: true });
  });

  it("proposes no training for a kind that does not use her paid days, and says which kinds do", async () => {
    const out = await apply(reads({ kinds: vi.fn(async () => [{ ...KINDS[0]!, paidDays: true }, { ...KINDS[1]!, paidDays: false }]) }), { kind: "medical", training: true });
    expect(out.card).toBeUndefined();
    expect(out.output).toMatchObject({ kinds: ["Casual leave"] });
  });

  it("sends the principal to the Leave page for a training she chose, since her own leave may have no approver", async () => {
    const out = await apply(reads({ me: vi.fn(async () => ({ id: ME, principal: true })), kinds: vi.fn(async () => [{ ...KINDS[0]!, paidDays: true }]) }), { training: true });
    expect(out.card).toBeUndefined();
    expect(JSON.stringify(out.output)).toMatch(/Leave page/);
  });

  it("says no kind here can carry a training when none uses her paid days, and offers only paid-day kinds when none was named", async () => {
    const none = await apply(reads({ kinds: vi.fn(async () => [{ ...KINDS[0]!, paidDays: false }]) }), { training: true });
    expect(none.card).toBeUndefined();
    expect(none.output).not.toHaveProperty("kinds");
    const unnamed = await apply(reads({ kinds: vi.fn(async () => [{ ...KINDS[0]!, paidDays: true }, { ...KINDS[1]!, paidDays: true }, { ...KINDS[2]!, paidDays: false }]) }), { kind: null, training: true });
    expect(unnamed.output).toMatchObject({ kinds: ["Casual leave", "Medical leave"] });
  });

  it("leaves training off the card when it was not one", async () => {
    const out = await apply(reads({ kinds: vi.fn(async () => [{ ...KINDS[0]!, paidDays: true }]) }), { training: false });
    expect(out.card?.proposal).not.toHaveProperty("training");
  });

  it("tells the model a training the school sends her to is Duty leave and one she chose is her own paid leave", () => {
    const text = tool(reads(), "apply_for_leave").description;
    expect(text).toMatch(/the school sends/i);
    expect(text).toMatch(/chose/i);
    expect(text).not.toContain("Training or school duty on a later day is Duty leave");
  });

  it("takes half of one day, and the only kind the school offers when they named none", async () => {
    const half = await apply(reads({ days: vi.fn(async () => 0.5) }), { to: null, half: "second" });
    expect(half.card?.proposal).toMatchObject({ endsOn: "2026-11-20", half: "second", when: "Friday, 20 November 2026, second half", counts: "half a school day" });
    const one = await apply(reads({ kinds: vi.fn(async () => [KINDS[1]!]) }), { kind: null });
    expect(one.card?.proposal).toMatchObject({ typeName: "Medical leave" });
  });

  it("asks which kind when they named none or one the school does not offer", async () => {
    for (const kind of [null, "special"]) {
      const out = await apply(reads(), { kind });
      expect(out.card).toBeUndefined();
      expect(out.output).toMatchObject({ kinds: ["Casual leave", "Medical leave", "Maternity leave"] });
    }
  });

  it("refuses what Apply refuses: a day gone, too far ahead, too long, the wrong way round, half of several days", async () => {
    const r = reads();
    for (const input of [{ from: "2026-11-16" }, { from: "2027-11-19", to: null }, { from: "2026-11-20", to: "2027-11-21" }, { from: "2026-11-21", to: "2026-11-20" }, { half: "first" }]) {
      expect((await apply(r, input)).card, JSON.stringify(input)).toBeUndefined();
    }
    expect(r.me).not.toHaveBeenCalled();
    // Tomorrow and a year ahead are leave to apply for.
    expect((await apply(reads(), { from: "2026-11-18", to: null })).card).toBeDefined();
    expect((await apply(reads(), { from: "2027-11-18", to: null })).card).toBeDefined();
  });

  it("sends today to report_absence: an emergency, told with its reason, never an application (docs/leave.md)", async () => {
    const r = reads();
    const out = await apply(r, { from: "2026-11-17", to: "2026-11-18" });
    expect(out.card).toBeUndefined();
    expect(out.output).toMatchObject({ useInstead: "report_absence", notProposed: expect.stringContaining("Today is an emergency") });
    expect(r.me).not.toHaveBeenCalled();
  });

  it("says they already have leave then, rather than proposing one the database would refuse", async () => {
    const out = await apply(reads(), { from: "2026-11-27", to: "2026-11-30" });
    expect(out.card).toBeUndefined();
    expect(out.output).toMatchObject({ notProposed: expect.stringContaining("Casual leave already waiting for a decision on 26 to 27 November") });
    // A leave they came back from early ends the day before.
    const back = await apply(reads({ mine: vi.fn(async () => ({ ...MINE, soon: [leave({ state: "approved", backOn: "2026-11-27" })] })) }), { from: "2026-11-27", to: "2026-11-30" });
    expect(back.card).toBeDefined();
  });

  it("tells the principal their own leave may be approved at once, and says when they are already marked away then", async () => {
    const r = reads({ me: vi.fn(async () => ({ id: ME, principal: true })) });
    const out = await apply(r, {});
    expect(r.away).toHaveBeenCalledWith(ctx, ME, "2026-11-20", "2026-11-21");
    expect(out.card?.proposal).toMatchObject({ principal: true });
    const away = await apply(reads({ me: vi.fn(async () => ({ id: ME, principal: true })), away: vi.fn(async () => true) }), {});
    expect(away.card).toBeUndefined();
    expect(away.output).toMatchObject({ notProposed: expect.stringContaining("Cancel absence") });
    // Anyone else's application waits for whoever approves it, so their absences are not asked.
    const teacher = reads();
    expect((await apply(teacher, {})).card?.proposal).not.toHaveProperty("principal");
    expect(teacher.away).not.toHaveBeenCalled();
  });

  it("proposes nothing for the admin, someone with no staff record, a school with no kind of leave, or days the school is closed", async () => {
    const r = reads();
    expect((await apply(r, {}, admin)).card).toBeUndefined();
    expect(r.me).not.toHaveBeenCalled();
    expect((await apply(reads({ me: vi.fn(async () => null) }), {})).card).toBeUndefined();
    const none = await apply(reads({ kinds: vi.fn(async () => []) }), {});
    expect(none.output).toMatchObject({ notProposed: expect.stringContaining("report_absence") });
    const closed = await apply(reads({ days: vi.fn(async () => 0) }), {});
    expect(closed.output).toMatchObject({ notProposed: expect.stringContaining("closed") });
  });
});

describe("the card's words", () => {
  it("finds a kind by its name whatever the spacing or case, else the only one whose name holds the word", () => {
    expect(kindNamed(KINDS, "CASUAL-LEAVE")?.id).toBe(CASUAL);
    expect(kindNamed(KINDS, "casual")?.id).toBe(CASUAL);
    expect(kindNamed(KINDS, "casual leaves")?.id).toBe(CASUAL);
    expect(kindNamed(KINDS, "medical")?.id).toBe(MEDICAL);
    expect(kindNamed(KINDS, "leave")).toBeNull();
    expect(kindNamed([...KINDS, { id: "x", name: "Casual leave (half pay)", counts: "school_days" }], "casual")).toBeNull();
    // As staff say them: CL, ML.
    expect(kindNamed(KINDS, "CL")?.id).toBe(CASUAL);
    expect(kindNamed([KINDS[0]!, KINDS[1]!], "m.l.")?.id).toBe(MEDICAL);
    // Medical leave and Maternity leave are both ML: Rahat asks which.
    expect(kindNamed(KINDS, "ML")).toBeNull();
    expect(kindNamed([...KINDS, { id: "c2", name: "Compensatory leave", counts: "school_days" }], "CL")).toBeNull();
    // The kind whose name holds the words comes before one whose name the words hold.
    const special = { id: "sc", name: "Special casual leave", counts: "school_days" as const };
    expect(kindNamed([...KINDS, special], "special casual")?.id).toBe("sc");
    expect(kindNamed([...KINDS, special], "casual leave for Friday")?.id).toBe(CASUAL);
  });

  it("counts school days or every day", () => {
    expect(countsInWords(2, "school_days")).toBe("2 school days");
    expect(countsInWords(1, "school_days")).toBe("1 school day");
    expect(countsInWords(0.5, "school_days")).toBe("half a school day");
    expect(countsInWords(84, "all_days")).toBe("84 days");
  });

  it("says what is left after it, counting what is waiting, and when it goes beyond what they have", () => {
    expect(balanceLine("Casual leave", { balance: casual(), paid: true }, 2)).toBe("You have 8 of 12 days of Casual leave left this leave year. If this is approved, 6 will be left.");
    expect(balanceLine("Casual leave", { balance: casual({ waiting: 1 }), paid: true }, 2)).toBe(
      "You have 8 of 12 days of Casual leave left this leave year. 1 day waiting for a decision. If this and what is waiting are all approved, 5 will be left.",
    );
    expect(balanceLine("Casual leave", { balance: casual({ left: 1 }), paid: true }, 3)).toBe(
      "You have 1 of 12 days of Casual leave left this leave year. If this is approved, you will be 2 days beyond what you have, and days beyond it are without pay.",
    );
    expect(balanceLine("Casual leave", { balance: casual({ left: -1, taken: 13 }), paid: true }, 0.5)).toMatch(/^You are 1 day beyond your 12 days of Casual leave this leave year\. If this is approved, you will be 1\.5 days beyond/);
    expect(balanceLine("Leave without pay", { balance: { typeId: "w", name: "Leave without pay", allowance: "none", allowed: null, taken: 0, waiting: 0, left: null }, paid: false }, 1)).toBe(
      "Leave without pay: nothing taken this year. This kind of leave is without pay.",
    );
    expect(balanceLine("Maternity leave", { balance: MINE.balances[1]!, paid: true }, 84)).toBe("Maternity leave: 182 days each time.");
  });
});

describe("the reads", () => {
  it("ask for the person's own staff row in this school, and their own days in the leave year of the first day", async () => {
    const mock = createMockSupabase({
      user: { id: "user-sunita" },
      responses: {
        "staff.select": { data: { id: ME, role: "principal" } },
        "staff_absences.select": { data: [{ id: "abs" }] },
        "rpc.leave_balances": { data: [{ leave_type_id: CASUAL, name: "Casual leave", paid: true, allowance: "year", retired: false, days_allowed: 12, days_taken: 4, days_waiting: 0, days_left: 8, year_starts_on: "2026-04-01", year_ends_on: "2027-03-31" }] },
        "rpc.leave_days": { data: 2 },
        "rpc.staff_on_leave": { data: [{ staff_id: "a", full_name: "Ritu Sharma", starts_on: "2026-11-17", ends_on: "2026-11-17", half: false }] },
      },
    });
    const c = { ...ctx, db: mock as unknown as ServerSupabase };
    expect(await REAL_LEAVE_TOOL_READS.me(c)).toEqual({ id: ME, principal: true });
    expect(await REAL_LEAVE_TOOL_READS.away(c, ME, "2026-11-20", "2026-11-21")).toBe(true);
    expect(mock.callsFor("staff_absences")).toEqual(
      expect.arrayContaining([
        { table: "staff_absences", method: "eq", args: ["staff_id", ME] },
        { table: "staff_absences", method: "is", args: ["withdrawn_at", null] },
        { table: "staff_absences", method: "lte", args: ["starts_on", "2026-11-21"] },
        { table: "staff_absences", method: "gte", args: ["ends_on", "2026-11-20"] },
      ]),
    );
    expect(mock.callsFor("staff")).toEqual(expect.arrayContaining([{ table: "staff", method: "eq", args: ["school_id", "school-dev"] }, { table: "staff", method: "eq", args: ["user_id", "user-sunita"] }]));
    expect(await REAL_LEAVE_TOOL_READS.balance(c, ME, CASUAL, "2027-05-03")).toEqual({ balance: casual(), paid: true });
    expect(mock.callsFor("rpc.leave_balances")[0]!.args[0]).toEqual({ p_school: "school-dev", p_staff: ME, p_day: "2027-05-03" });
    expect(await REAL_LEAVE_TOOL_READS.balance(c, ME, MEDICAL, "2027-05-03")).toBeNull();
    expect(await REAL_LEAVE_TOOL_READS.days(c, "school_days", "2026-11-20", "2026-11-21", null)).toBe(2);
    expect(mock.callsFor("rpc.leave_days")[0]!.args[0]).toEqual({ p_school: "school-dev", p_counts: "school_days", p_from: "2026-11-20", p_to: "2026-11-21", p_half: null });
    expect(await REAL_LEAVE_TOOL_READS.onLeave(c, "2026-11-17", "2026-11-23")).toEqual([{ staffId: "a", name: "Ritu Sharma", startsOn: "2026-11-17", endsOn: "2026-11-17", half: false }]);
    expect(mock.callsFor("rpc.staff_on_leave")[0]!.args[0]).toEqual({ p_school: "school-dev", p_from: "2026-11-17", p_to: "2026-11-23" });
  });
});
