import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { payTileWords, readPayTile } from "./tile";

/**
 * The principal's salaries tile (docs/pay.md; the owner's 3a): numbers only,
 * for the principal and the admin (Harsh, 13 December 2026), this month once anything is recorded for it, else
 * the month before. Who may count is pay_month_counts()'s rule, proven in the
 * tenant-isolation suite; here, which month, who is asked and what it says.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const TODAY = "2026-11-03";

function actor(role: string, responses: MockResponses) {
  return { supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL, role };
}

const counts = (byMonth: Record<string, [number, number, number]>) => (chain: { args: unknown[] }[]) => {
  const month = (chain[0]!.args[0] as { p_month: string }).p_month;
  const c = byMonth[month];
  return c ? { data: [{ on_staff: c[0], recorded: c[1], paid: c[2] }] } : { error: { message: "down" } };
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readPayTile", () => {
  it("asks nothing for anyone but a principal's account", async () => {
    const a = actor("custom", {});
    expect(await readPayTile(a, TODAY)).toBeNull();
    expect((a.supabase as unknown as { calls: unknown[] }).calls).toHaveLength(0);
  });

  it("is nothing for a principal's account the database does not count as the principal (an in-charge of some Classes)", async () => {
    expect(await readPayTile(actor("principal", { "rpc.schools_i_principal": { data: [] } }), TODAY)).toBeNull();
  });

  it("counts for Anita, the admin, as for the principal, without asking whether she is the principal (Harsh, 13 December 2026)", async () => {
    const a = actor("admin", { "rpc.schools_i_pay": { data: [SCHOOL] }, "rpc.pay_month_counts": counts({ "2026-11-01": [60, 3, 3], "2026-10-01": [60, 60, 60] }) });
    expect(await readPayTile(a, TODAY)).toEqual({ month: "2026-11-01", counts: { onStaff: 60, recorded: 3, paid: 3 }, recordsThem: true });
  });

  it("gives no tile, rather than a failed count, to an admin whose first day at the school has not come, whom the database does not yet let count", async () => {
    expect(await readPayTile(actor("admin", { "rpc.schools_i_pay": { data: [] }, "rpc.pay_month_counts": { error: { message: "pay_not_yours" } } }), TODAY)).toBeNull();
  });

  it("counts this month once anything is recorded for it", async () => {
    const tile = await readPayTile(
      actor("principal", {
        "rpc.schools_i_principal": { data: [SCHOOL] },
        "rpc.pay_month_counts": counts({ "2026-11-01": [60, 3, 3], "2026-10-01": [60, 60, 60] }),
      }),
      TODAY,
    );
    expect(tile).toEqual({ month: "2026-11-01", counts: { onStaff: 60, recorded: 3, paid: 3 } });
  });

  it("counts the month before while nothing is recorded for this one", async () => {
    const tile = await readPayTile(
      actor("principal", {
        "rpc.schools_i_principal": { data: [SCHOOL] },
        "rpc.pay_month_counts": counts({ "2026-11-01": [60, 0, 0], "2026-10-01": [60, 59, 58] }),
      }),
      TODAY,
    );
    expect(tile).toEqual({ month: "2026-10-01", counts: { onStaff: 60, recorded: 59, paid: 58 } });
  });

  it("says a read failed rather than showing a count or nothing", async () => {
    expect(await readPayTile(actor("principal", { "rpc.schools_i_principal": { error: { message: "down" } } }), TODAY)).toEqual({ failed: true });
    expect(
      await readPayTile(actor("principal", { "rpc.schools_i_principal": { data: [SCHOOL] }, "rpc.pay_month_counts": counts({}) }), TODAY),
    ).toEqual({ failed: true });
    expect(
      await readPayTile(
        actor("principal", { "rpc.schools_i_principal": { data: [SCHOOL] }, "rpc.pay_month_counts": counts({ "2026-11-01": [60, 0, 0] }) }),
        TODAY,
      ),
    ).toEqual({ failed: true });
  });
});

describe("payTileWords", () => {
  it("tells Anita, the admin, who records salaries herself, where to record them, rather than sending her to the accounts office", () => {
    expect(payTileWords({ month: "2026-10-01", counts: { onStaff: 60, recorded: 0, paid: 0 }, recordsThem: true }).detail).toBe("Record them under Salaries.");
  });

  it("says how many of the staff are paid for the month, and how many are recorded but not paid yet, with no amount", () => {
    expect(payTileWords({ month: "2026-10-01", counts: { onStaff: 60, recorded: 59, paid: 58 } })).toEqual({
      label: "Salaries",
      count: "58 of 60",
      line: "staff paid for October 2026",
      detail: "1 recorded, not paid yet",
      failed: false,
    });
    expect(payTileWords({ month: "2026-10-01", counts: { onStaff: 60, recorded: 60, paid: 60 } }).detail).toBeNull();
  });

  it("says nothing is recorded yet rather than 0 of 60, and says a failed count in words", () => {
    expect(payTileWords({ month: "2026-10-01", counts: { onStaff: 60, recorded: 0, paid: 0 } })).toEqual({
      label: "Salaries",
      count: null,
      line: "No salaries recorded on Rahat for October 2026 yet.",
      detail: "The accounts office records them on Rahat.",
      failed: false,
    });
    expect(payTileWords({ failed: true })).toMatchObject({ count: null, failed: true });
  });
});
