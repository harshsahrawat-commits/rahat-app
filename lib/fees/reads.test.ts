import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The fee pages open only for whoever keeps fees at the school of the address,
// as the database answers it (schools_i_keep_fees()); everyone else finds the
// page not there (docs/fees.md, part 2; #1505's review planted `return true`
// in keepsFeesAt and no test noticed).

const { mockStaffForPage } = vi.hoisted(() => ({ mockStaffForPage: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));

import { feesForPage, keepsFeesAt, readChildTaxYears, readFeePlan, readLeaverOwed, readTaxHeads } from "./reads";

const SCHOOL = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

function actorWith(responses: MockResponses) {
  return { supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL };
}

describe("who may open the fee pages", () => {
  beforeEach(() => mockStaffForPage.mockReset());

  it("Mr Arun (Accounts; keeps fees) opens them at his own school", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_fees": { data: [SCHOOL] } });
    expect(await keepsFeesAt(actor)).toBe(true);
    mockStaffForPage.mockResolvedValue(actor);
    expect(await feesForPage("nextgen-a")).toBe(actor);
  });

  it("Mrs Iyer (teacher), who keeps no fees, finds them not there", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_fees": { data: [] } });
    expect(await keepsFeesAt(actor)).toBe(false);
    mockStaffForPage.mockResolvedValue(actor);
    expect(await feesForPage("nextgen-b")).toBeNull();
  });

  it("someone who keeps fees at another school only finds this school's pages not there", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_fees": { data: [OTHER] } });
    expect(await keepsFeesAt(actor)).toBe(false);
    mockStaffForPage.mockResolvedValue(actor);
    expect(await feesForPage("nextgen-c")).toBeNull();
  });

  it("someone who is not staff of the school finds them not there, without asking the database", async () => {
    mockStaffForPage.mockResolvedValue(null);
    expect(await feesForPage("nextgen-d")).toBeNull();
  });

  it("a failed answer from the database shows an error, never the pages", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_fees": { error: { message: "down" } } });
    await expect(keepsFeesAt(actor)).rejects.toThrow();
  });
});

/**
 * What a leaving child's family still owes reaches only whoever keeps fees
 * (Accounts, the admin), who follows it up in the notice period (Harsh,
 * 2 December 2026, option a; audit F-021, item d55). Nobody new learns what
 * a family owes.
 */
describe("what a leaving child's family still owes, on the child's page", () => {
  const KABIR = "33333333-3333-3333-3333-333333333333";
  const Y2026 = "44444444-4444-4444-4444-444444444444";
  const Y2027 = "55555555-5555-5555-5555-555555555555";
  const SESSIONS = [
    { id: Y2026, starts_on: "2026-04-01", ends_on: "2027-03-31" },
    { id: Y2027, starts_on: "2027-04-01", ends_on: "2028-03-31" },
  ];
  type Line = { month: string; paid: number };
  const tuition = ({ month, paid }: Line) => ({ month, head_id: "h1", head: "Tuition", choice: null, amount: 7000, concession: 0, due: 7000, due_on: `${month.slice(0, 8)}10`, paid });
  /** A school whose current session is `current`, its sessions set up so far, and Kabir's tuition in each session, as fee_child_months() gives it. */
  const school = (current: string, lines: Record<string, Line[]>, sessions = SESSIONS) =>
    ({
      "rpc.schools_i_keep_fees": { data: [SCHOOL] },
      // Like the database: only the sessions that started on or before the day asked about.
      "academic_sessions.select": (chain) => {
        const day = chain.find((c) => c.method === "lte" && c.args[0] === "starts_on")?.args[1] as string;
        return { data: sessions.filter((x) => x.starts_on <= day) };
      },
      "schools.select": { data: { current_session_id: current } },
      "students.select": { data: { id: KABIR, full_name: "Kabir Rao", admission_no: "1042" } },
      "rpc.fee_child_months": (chain) => ({ data: (lines[(chain[0].args[0] as { p_session: string }).p_session] ?? []).map(tuition) }),
      "fee_child_choices.select": { data: [] },
      "fee_child_concessions.select": { data: [] },
    }) satisfies MockResponses;
  const owing = school(Y2026, {
    [Y2026]: [
      { month: "2026-11-01", paid: 7000 },
      { month: "2026-12-01", paid: 0 },
      { month: "2027-01-01", paid: 7000 },
    ],
  });
  const sessionsRead = (actor: ReturnType<typeof actorWith>) =>
    (actor.supabase as unknown as { callsFor: (t: string) => { args: unknown[] }[] }).callsFor("rpc.fee_child_months").map((c) => (c.args[0] as { p_session: string }).p_session);

  it("Mr Arun (Accounts; keeps fees) sees that Kabir, leaving on 15 January 2027, still owes ₹7,000 for December", async () => {
    expect(await readLeaverOwed(actorWith(owing), KABIR, "2027-01-15")).toEqual({ amount: 7000, months: ["2026-12-01"], onFeesPage: true });
  });

  it("Kabir's family has only told the school his last day is 15 January 2027: ₹14,000 for December and January, never February or March", async () => {
    // Nothing is recorded yet, so the database still charges him to the end of the session.
    const told = school(Y2026, {
      [Y2026]: ["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"].map((month) => ({ month, paid: 0 })),
    });
    expect(await readLeaverOwed(actorWith(told), KABIR, "2027-01-15")).toEqual({ amount: 14000, months: ["2026-12-01", "2027-01-01"], onFeesPage: true });
  });

  it("on 20 March 2027 Kabir's last day is recorded as 10 April 2027, in the next session: February and March's ₹14,000 still show, never 'No fees owed'", async () => {
    const actor = actorWith(school(Y2026, { [Y2026]: [{ month: "2027-02-01", paid: 0 }, { month: "2027-03-01", paid: 0 }] }));
    expect(await readLeaverOwed(actor, KABIR, "2027-04-10")).toEqual({ amount: 14000, months: ["2027-02-01", "2027-03-01"], onFeesPage: true });
    expect(sessionsRead(actor).sort()).toEqual([Y2026, Y2027].sort());
  });

  // #1606: the fees page now reaches last session's months under Earlier years, so "Open fees" shows (#2010's first review).
  it("Kabir left on 15 February 2027 owing February, and the school has moved on to 2027-28: ₹7,000 still shows, with 'Open fees' to his page, where Earlier years holds 2026-27", async () => {
    const actor = actorWith(school(Y2027, { [Y2026]: [{ month: "2027-02-01", paid: 0 }] }));
    expect(await readLeaverOwed(actor, KABIR, "2027-02-15")).toEqual({ amount: 7000, months: ["2027-02-01"], onFeesPage: true });
    expect(sessionsRead(actor)).toEqual([Y2026]);
  });

  // Part 46's first review of #1577, finding 1: every session that began by the last day is counted, not only
  // the one holding the day and the current one, so no month owed in an earlier session is left out.
  it("Kabir leaves on 15 April 2027 owing February and March, with April paid and the school already in 2027-28: ₹14,000 still shows, never 'No fees owed', with 'Open fees' to his page, where Earlier years holds 2026-27 (#1606)", async () => {
    const actor = actorWith(
      school(Y2027, {
        [Y2026]: [{ month: "2027-02-01", paid: 0 }, { month: "2027-03-01", paid: 0 }],
        [Y2027]: [{ month: "2027-04-01", paid: 7000 }],
      }),
    );
    expect(await readLeaverOwed(actor, KABIR, "2027-04-15")).toEqual({ amount: 14000, months: ["2027-02-01", "2027-03-01"], onFeesPage: true });
    expect(sessionsRead(actor).sort()).toEqual([Y2026, Y2027].sort());
  });

  it("Kabir leaves on 15 April 2027 owing February and March, and April too in 2027-28: ₹21,000 for all three months, with 'Open fees', since his page holds 2027-28 and, under Earlier years, 2026-27 (#1606)", async () => {
    const actor = actorWith(
      school(Y2027, {
        [Y2026]: [{ month: "2027-02-01", paid: 0 }, { month: "2027-03-01", paid: 0 }],
        [Y2027]: [{ month: "2027-04-01", paid: 0 }],
      }),
    );
    expect(await readLeaverOwed(actor, KABIR, "2027-04-15")).toEqual({ amount: 21000, months: ["2027-02-01", "2027-03-01", "2027-04-01"], onFeesPage: true });
  });

  it("Kabir leaves on 15 April 2027 owing March and, in 2027-28, April too, while the school is still in 2026-27: ₹14,000, with no 'Open fees', since his page does not reach 2027-28 before it is made current", async () => {
    const actor = actorWith(
      school(Y2026, {
        [Y2026]: [{ month: "2027-03-01", paid: 0 }],
        [Y2027]: [{ month: "2027-04-01", paid: 0 }],
      }),
    );
    expect(await readLeaverOwed(actor, KABIR, "2027-04-15")).toEqual({ amount: 14000, months: ["2027-03-01", "2027-04-01"], onFeesPage: false });
  });

  it("on 20 March 2027 Kabir's last day is recorded as 10 April 2027 before the school has set up 2027-28: February and March's ₹14,000 still show", async () => {
    const actor = actorWith(school(Y2026, { [Y2026]: [{ month: "2027-02-01", paid: 0 }, { month: "2027-03-01", paid: 0 }] }, [SESSIONS[0]]));
    expect(await readLeaverOwed(actor, KABIR, "2027-04-10")).toEqual({ amount: 14000, months: ["2027-02-01", "2027-03-01"], onFeesPage: true });
  });

  // Part 46's second review of #1577, finding 2: with nothing owed so far and the last day's session not set up, "No fees owed." was shown.
  it("in March 2027 Kabir's family tells the school he leaves on 15 April 2027, fees paid up to March and 2027-28 not set up yet: nothing shows, never 'No fees owed'", async () => {
    const actor = actorWith(school(Y2026, { [Y2026]: [{ month: "2027-02-01", paid: 7000 }, { month: "2027-03-01", paid: 7000 }] }, [SESSIONS[0]]));
    expect(await readLeaverOwed(actor, KABIR, "2027-04-15")).toBeNull();
  });

  it("once 2027-28 is set up and April is paid too, Kabir's family reads 'No fees owed'", async () => {
    const actor = actorWith(
      school(Y2027, { [Y2026]: [{ month: "2027-03-01", paid: 7000 }], [Y2027]: [{ month: "2027-04-01", paid: 7000 }] }),
    );
    expect(await readLeaverOwed(actor, KABIR, "2027-04-15")).toEqual({ amount: 0, months: [], onFeesPage: true });
  });

  // Part 48's third review of #1577, finding 1: a session with dates is not yet charging anything; only one that holds
  // fee lines for Kabir is (fee_months_of() needs a fee plan and a place in the session).
  it("in March 2027 the admin has added 2027-28 but started no fee plan for it, and Kabir's family tells the school he leaves on 15 April 2027 with fees paid up to March: nothing shows, never 'No fees owed'", async () => {
    const actor = actorWith(school(Y2026, { [Y2026]: [{ month: "2027-02-01", paid: 7000 }, { month: "2027-03-01", paid: 7000 }] }));
    expect(await readLeaverOwed(actor, KABIR, "2027-04-15")).toBeNull();
  });

  // Part 48's third review of #1577, finding 2: a whole month is charged in the session that ends in it, so a last day
  // after the session's last day but in the same month is still that session's.
  it("2026-27 ends on 20 March 2027 and 2027-28 begins on 1 April; Kabir's last day is 25 March and March is paid: 'No fees owed'", async () => {
    const gap = [{ id: Y2026, starts_on: "2026-04-01", ends_on: "2027-03-20" }, SESSIONS[1]];
    const actor = actorWith(school(Y2026, { [Y2026]: [{ month: "2027-03-01", paid: 7000 }] }, gap));
    expect(await readLeaverOwed(actor, KABIR, "2027-03-25")).toEqual({ amount: 0, months: [], onFeesPage: true });
  });

  it("Kabir's last day is 31 March 2027, the last day of 2026-27, with March paid and 2027-28 not set up yet: 'No fees owed'", async () => {
    const actor = actorWith(school(Y2026, { [Y2026]: [{ month: "2027-03-01", paid: 7000 }] }, [SESSIONS[0]]));
    expect(await readLeaverOwed(actor, KABIR, "2027-03-31")).toEqual({ amount: 0, months: [], onFeesPage: true });
  });

  it("Mrs Iyer (office; admits children), who keeps no fees, is told nothing, and no fee is read for her", async () => {
    const actor = actorWith({ ...owing, "rpc.schools_i_keep_fees": { data: [] } });
    expect(await readLeaverOwed(actor, KABIR, "2027-01-15")).toBeNull();
    expect((actor.supabase as unknown as { callsFor: (t: string) => unknown[] }).callsFor("students")).toEqual([]);
  });

  // Was "a last day no session of the school holds" (2030): part 46's first review of #1577, finding 1, showed that a day
  // no session holds yet (10 April typed before 2027-28 exists) must still show what is owed, so only a day before
  // every session shows nothing.
  it("a last day before any of the school's sessions began shows nothing rather than a wrong ₹0", async () => {
    const actor = actorWith(owing);
    expect(await readLeaverOwed(actor, KABIR, "2025-01-15")).toBeNull();
    expect(sessionsRead(actor)).toEqual([]);
  });

  it("the sessions asked for are this school's, started on or before the last day", async () => {
    const actor = actorWith(owing);
    await readLeaverOwed(actor, KABIR, "2027-01-15");
    const calls = (actor.supabase as unknown as { callsFor: (t: string) => { method: string; args: unknown[] }[] }).callsFor("academic_sessions");
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }),
        expect.objectContaining({ method: "lte", args: ["starts_on", "2027-01-15"] }),
      ]),
    );
    expect((actor.supabase as unknown as { callsFor: (t: string) => { method: string; args: unknown[] }[] }).callsFor("schools")).toEqual(
      expect.arrayContaining([expect.objectContaining({ method: "eq", args: ["id", SCHOOL] })]),
    );
  });
});

describe("the Fee plan page", () => {
  it("leaves out the Library's own head, which has no amounts to type and nobody may change", async () => {
    const actor = actorWith({
      "fee_plans.select": { data: { id: OTHER, concessions_combine: "larger" } },
      "fee_heads.select": { data: [] },
      "fee_concessions.select": { data: [] },
    });
    await readFeePlan(actor, OTHER);
    const calls = (actor.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("fee_heads");
    expect(calls.filter((c) => c.method === "neq").map((c) => c.args)).toEqual([["charged_by", "library"]]);
  });
});

// Accounts' side of the yearly fee certificate for income tax (docs/fees.md, part 9).
describe("marking which fees count for income tax, and a child's tax years", () => {
  const page = (rows: unknown[]) => (chain: { method: string; args: unknown[] }[]) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? rows : [] });

  it("check 4: in April 2027 Mr Arun finds last session's heads beside the new session's, the newest first, with Transport still to be marked", async () => {
    const actor = actorWith({
      "fee_plans.select": { data: [{ id: "plan-26", session_id: "s-26" }, { id: "plan-27", session_id: "s-27" }, { id: "plan-28", session_id: "s-28" }] },
      "academic_sessions.select": { data: [{ id: "s-28", name: "2028-29" }, { id: "s-27", name: "2027-28" }, { id: "s-26", name: "2026-27" }] },
      "fee_heads.select": page([
        { id: "h1", plan_id: "plan-26", name: "Tuition", counts_for_tax: true },
        { id: "h2", plan_id: "plan-26", name: "Transport", counts_for_tax: null },
        { id: "h3", plan_id: "plan-27", name: "Tuition", counts_for_tax: false },
      ]),
    });
    // The 2028-29 plan has no heads yet, so there is nothing to mark there.
    expect(await readTaxHeads(actor)).toEqual([
      { sessionId: "s-27", session: "2027-28", heads: [{ id: "h3", name: "Tuition", counts: false }] },
      { sessionId: "s-26", session: "2026-27", heads: [{ id: "h1", name: "Tuition", counts: true }, { id: "h2", name: "Transport", counts: null }] },
    ]);
    const calls = (actor.supabase as unknown as { calls: { table: string; method: string; args: unknown[] }[] }).calls;
    // The Library's own head is Rahat's: it never counts, and Mr Arun is not asked about it.
    expect(calls).toContainEqual({ table: "fee_heads", method: "neq", args: ["charged_by", "library"] });
    for (const table of ["fee_plans", "academic_sessions", "fee_heads"]) {
      expect(calls, table).toContainEqual({ table, method: "eq", args: ["school_id", SCHOOL] });
    }
  });

  it("a school with no fee plan yet has nothing to mark", async () => {
    expect(await readTaxHeads(actorWith({ "fee_plans.select": { data: [] } }))).toEqual([]);
  });

  it("check 8: Mr Arun reads Kabir's years from the database, which answers only whoever keeps fees here", async () => {
    const actor = actorWith({
      "rpc.fees_tax_years": { data: [{ tax_year: 2026, state: "due", counted: 60000, unsaid: [], issue_id: null, number: null, issued_on: null, paid_to: null, total: null, stands: null }] },
    });
    expect(await readChildTaxYears(actor, "kabir")).toEqual([{ year: 2026, state: "due", counted: 60000, unsaid: [], certificate: null }]);
    expect((actor.supabase as unknown as { calls: unknown[] }).calls).toContainEqual({ table: "rpc.fees_tax_years", method: "rpc", args: [{ s: SCHOOL, stu: "kabir" }] });
  });

  it("a failed read shows an error, never a child with no years or a plan with nothing to mark", async () => {
    await expect(readChildTaxYears(actorWith({ "rpc.fees_tax_years": { error: { message: "down" } } }), "kabir")).rejects.toThrow();
    await expect(readTaxHeads(actorWith({ "fee_plans.select": { error: { message: "down" } } }))).rejects.toThrow();
  });
});
