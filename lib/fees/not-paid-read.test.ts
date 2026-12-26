import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readEarlierYearsOwed, readFeesTile, readNotPaid } from "./not-paid-read";

/**
 * The principal's fees tile (docs/fees.md, part 8; the fees plan's check 9):
 * numbers only, for the principal and the admin, once the school keeps fees
 * in Rahat. Who may read the whole school's fees is fee_school_months()'s and
 * fee_family_links()'s rule, proven in the tenant-isolation suite; here, who
 * is asked, what is added up, and that a failed read is said, not hidden.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const SESSION = "00000000-0000-4000-8000-0000000000e1";
const TODAY = "2026-12-11";

function actor(role: string, responses: MockResponses) {
  return { supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL, role };
}

const month = (student_id: string, m: string, due: number, paid = 0) => ({
  student_id,
  month: `2026-${m}-01`,
  due,
  due_on: `2026-${m}-10`,
  paid,
  waiting: 0,
});

// Kabir and Meera share Sunita; Rohan has paid nothing since October.
const SCHOOL_FEES: MockResponses = {
  "schools.select": { data: { current_session_id: SESSION } },
  "academic_sessions.select": { data: { id: SESSION, name: "2026-27" } },
  "rpc.fee_school_months": {
    data: [month("kabir", "11", 7000, 7000), month("kabir", "12", 7000), month("meera", "12", 5000), month("rohan", "11", 5000), month("rohan", "12", 5000)],
  },
  "rpc.fee_family_links": {
    data: [
      { student_id: "kabir", guardian_id: "sunita" },
      { student_id: "meera", guardian_id: "sunita" },
      { student_id: "rohan", guardian_id: "rohans-mother" },
    ],
  },
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readFeesTile", () => {
  it("asks nothing for anyone but the principal and the admin", async () => {
    const a = actor("custom", SCHOOL_FEES);
    expect(await readFeesTile(a, TODAY)).toBeNull();
    expect((a.supabase as unknown as { calls: unknown[] }).calls).toHaveLength(0);
  });

  it("check 9: the principal reads ₹7,000 of ₹29,000 paid and 2 families late, Kabir and Meera counted once", async () => {
    const tile = await readFeesTile(actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [SCHOOL] } }), TODAY);
    expect(tile).toEqual({ paid: 7000, due: 29000, late: 2 });
  });

  it("gives the admin the same tile once she keeps fees at the school", async () => {
    const tile = await readFeesTile(actor("admin", { ...SCHOOL_FEES, "rpc.schools_i_keep_fees": { data: [SCHOOL] } }), TODAY);
    expect(tile).toEqual({ paid: 7000, due: 29000, late: 2 });
  });

  it("check 10: no tile at a school without the fees module", async () => {
    expect(await readFeesTile(actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: false }, "rpc.schools_i_principal": { data: [SCHOOL] } }), TODAY)).toBeNull();
    expect(await readFeesTile(actor("admin", { ...SCHOOL_FEES, "rpc.schools_i_keep_fees": { data: [] } }), TODAY)).toBeNull();
  });

  it("no tile for a principal's account the database does not count as the principal, nor while nothing is charged", async () => {
    expect(await readFeesTile(actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [] } }), TODAY)).toBeNull();
    expect(
      await readFeesTile(actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [SCHOOL] }, "rpc.fee_school_months": { data: [] } }), TODAY),
    ).toBeNull();
  });

  it("says the read failed rather than showing a number", async () => {
    const tile = await readFeesTile(
      actor("principal", { ...SCHOOL_FEES, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [SCHOOL] }, "rpc.fee_family_links": { error: { message: "down" } } }),
      TODAY,
    );
    expect(tile).toEqual({ failed: true });
  });
});

// Rohan was in 7-A until October and moved to 7-B in November; the rows come oldest first, as the read asks.
const ENROLMENTS = [
  { student_id: "rohan", valid_from: "2026-04-01", students: { full_name: "Rohan Gupta", admission_no: "R-7" }, sections: { name: "A", class_levels: { name: "Class 7", short_name: "7" } } },
  { student_id: "rohan", valid_from: "2026-11-01", students: { full_name: "Rohan Gupta", admission_no: "R-7" }, sections: { name: "B", class_levels: { name: "Class 7", short_name: "7" } } },
  { student_id: "kabir", valid_from: "2026-04-01", students: { full_name: "Kabir Rao", admission_no: "K-3" }, sections: { name: "A", class_levels: { name: "Class 3", short_name: "3" } } },
  { student_id: "meera", valid_from: "2026-04-01", students: { full_name: "Meera Rao", admission_no: "M-5" }, sections: { name: "B", class_levels: { name: "Class 5", short_name: "5" } } },
];
type Call = { method: string; args: unknown[] };
// Answers the first page only, and keeps to a `.lte("valid_from", …)` the read asks for, as Postgres would.
const firstPageOnly = (rows: { valid_from: string }[]) => (chain: Call[]) => {
  const upTo = chain.find((c) => c.method === "lte" && c.args[0] === "valid_from")?.args[1] as string | undefined;
  const kept = upTo === undefined ? rows : rows.filter((r) => r.valid_from <= upTo);
  return { data: chain.find((c) => c.method === "range")?.args[0] === 0 ? kept : [], error: null };
};

describe("readNotPaid", () => {
  it("names each late child where they are now: Rohan, who moved from 7-A to 7-B in November, shows under 7-B", async () => {
    const a = actor("principal", { ...SCHOOL_FEES, "enrollments.select": firstPageOnly(ENROLMENTS) as never });
    const { late } = await readNotPaid(a, SESSION, TODAY);
    const rohan = late.flatMap((f) => f.names).find((c) => c.id === "rohan");
    expect(rohan).toEqual({ id: "rohan", name: "Rohan Gupta", admissionNo: "R-7", section: expect.stringContaining("B") });
    expect(rohan?.section).not.toContain("A");
    const order = (a.supabase as unknown as { callsFor: (t: string) => Call[] }).callsFor("enrollments").filter((c) => c.method === "order");
    expect(order[0].args).toEqual(["valid_from", { ascending: true }]);
  });

  it("a move recorded ahead counts from its first day: on 11 December Rohan, moving to 7-C from 1 January, still shows under 7-B", async () => {
    const ahead = [
      ...ENROLMENTS,
      { student_id: "rohan", valid_from: "2027-01-01", students: { full_name: "Rohan Gupta", admission_no: "R-7" }, sections: { name: "C", class_levels: { name: "Class 7", short_name: "7" } } },
    ];
    const { late } = await readNotPaid(actor("principal", { ...SCHOOL_FEES, "enrollments.select": firstPageOnly(ahead) as never }), SESSION, TODAY);
    const rohan = late.flatMap((f) => f.names).find((c) => c.id === "rohan");
    expect(rohan?.section).toContain("B");
    expect(rohan?.section).not.toContain("C");
  });

  it("lists Kabir and Meera, one family, together and by name", async () => {
    const { late } = await readNotPaid(actor("principal", { ...SCHOOL_FEES, "enrollments.select": firstPageOnly(ENROLMENTS) as never }), SESSION, TODAY);
    const sunitas = late.find((f) => f.children.includes("kabir"));
    expect(sunitas?.names.map((c) => c.name)).toEqual(["Kabir Rao", "Meera Rao"]);
  });

  it("Kabir, whose last day at school is 15 January 2027, carries that day beside his name; Meera and Rohan, who are not leaving, carry none (audit d55)", async () => {
    const leavers = { data: [{ student_id: "kabir", last_day: "2027-01-15" }] };
    const a = actor("custom", { ...SCHOOL_FEES, "enrollments.select": firstPageOnly(ENROLMENTS) as never, "rpc.fee_leavers": leavers });
    const { late } = await readNotPaid(a, SESSION, TODAY);
    const names = late.flatMap((f) => f.names);
    expect(names.find((c) => c.id === "kabir")?.lastDay).toBe("2027-01-15");
    expect(names.find((c) => c.id === "meera")).not.toHaveProperty("lastDay");
    expect(names.find((c) => c.id === "rohan")).not.toHaveProperty("lastDay");
    const asked = (a.supabase as unknown as { callsFor: (t: string) => { method: string; args: unknown[] }[] }).callsFor("rpc.fee_leavers");
    expect(asked[0].args).toEqual([{ s: SCHOOL }]);
  });

  it("throws when who is leaving cannot be read, so Mr Arun is never shown a leaver as staying", async () => {
    await expect(
      readNotPaid(
        actor("custom", { ...SCHOOL_FEES, "enrollments.select": firstPageOnly(ENROLMENTS) as never, "rpc.fee_leavers": { data: null, error: { message: "down" } } }),
        SESSION,
        TODAY,
      ),
    ).rejects.toBeTruthy();
  });

  it("throws when the children's names cannot be read, so the page says so instead of listing nameless families", async () => {
    await expect(
      readNotPaid(actor("principal", { ...SCHOOL_FEES, "enrollments.select": { data: null, error: { message: "down" } } }), SESSION, TODAY),
    ).rejects.toBeTruthy();
  });
});

// ─── Last year's unpaid fees after Make current (#1606, docs/fees.md, part 10) ───

const LAST_YEAR = "00000000-0000-4000-8000-0000000000d1";
const lastYear = (student_id: string, m: string, due: number, paid = 0) => ({
  student_id,
  month: `2026-${m}-01`,
  due,
  due_on: `2026-${m}-10`,
  paid,
  waiting: 0,
});
// In 2025-26 Kabir's family left February and March unpaid; Rohan paid everything.
const EARLIER: MockResponses = {
  ...SCHOOL_FEES,
  "rpc.schools_i_keep_fees": { data: [SCHOOL] },
  "rpc.fees_earlier_sessions": { data: [{ session_id: LAST_YEAR, name: "2025-26", starts_on: "2025-04-01" }] },
  "rpc.fee_school_months": ((chain: Call[]) => {
    const asked = (chain[0].args[0] as { p_session: string }).p_session;
    return asked === LAST_YEAR
      ? { data: [lastYear("kabir", "02", 7000), lastYear("kabir", "03", 7000), lastYear("rohan", "03", 5000, 5000)], error: null }
      : SCHOOL_FEES["rpc.fee_school_months"];
  }) as never,
};

describe("last year's unpaid fees after Make current", () => {
  it("Mr Arun's Fees page reads ₹14,000 still owed from 2025-26 by 1 family, apart from this year's", async () => {
    const owed = await readEarlierYearsOwed(actor("teacher", EARLIER), TODAY);
    expect(owed).toEqual([{ id: LAST_YEAR, name: "2025-26", owed: 14000, families: 1 }]);
  });

  it("money Kabir's family said it paid for March and Mr Arun has not confirmed yet is not counted as still owed: ₹7,000 for February, 1 family", async () => {
    const waiting = {
      ...EARLIER,
      "rpc.fee_school_months": { data: [lastYear("kabir", "02", 7000), { ...lastYear("kabir", "03", 7000), waiting: 7000 }] },
    };
    expect(await readEarlierYearsOwed(actor("teacher", waiting), TODAY)).toEqual([{ id: LAST_YEAR, name: "2025-26", owed: 7000, families: 1 }]);
  });

  it("a year whose only family's months all wait for Mr Arun to confirm has no line on the Fees page; Fees not paid lists it", async () => {
    const waiting = { ...EARLIER, "rpc.fee_school_months": { data: [{ ...lastYear("kabir", "03", 7000), waiting: 7000 }] } };
    expect(await readEarlierYearsOwed(actor("teacher", waiting), TODAY)).toEqual([]);
  });

  it("a year with nothing left to pay is left out", async () => {
    const paid = { ...EARLIER, "rpc.fee_school_months": { data: [lastYear("kabir", "03", 7000, 7000)] } };
    expect(await readEarlierYearsOwed(actor("teacher", paid), TODAY)).toEqual([]);
  });

  it("the principal's tile stays this year only: ₹7,000 of ₹29,000 and 2 families, and it never asks for earlier years", async () => {
    const a = actor("principal", { ...EARLIER, "rpc.fees_on": { data: true }, "rpc.schools_i_principal": { data: [SCHOOL] } });
    expect(await readFeesTile(a, TODAY)).toEqual({ paid: 7000, due: 29000, late: 2 });
    expect((a.supabase as unknown as { callsFor: (t: string) => Call[] }).callsFor("rpc.fees_earlier_sessions")).toHaveLength(0);
  });
});
