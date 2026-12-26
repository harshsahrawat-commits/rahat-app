import { describe, expect, it } from "vitest";
import { payCorrectionItems } from "./pay-correction-item";

describe("whoever looks after salaries hears of a correction made after the month was paid", () => {
  it("Ms Thomas (Finance; looks after salaries) is told that Mrs Sharma's Monday 14 December became paid leave after December was ticked paid, and by whom, opening December's Salaries page", () => {
    expect(
      payCorrectionItems("dev-school", [
        {
          absence_id: "a1",
          staff_id: "s1",
          staff_name: "Mrs Sharma",
          month: "2026-12-01",
          starts_on: "2026-12-14",
          ends_on: "2026-12-14",
          pay: "paid",
          corrected_at: "2026-12-31T06:00:00Z",
          corrector_name: "Mrs Rao",
        },
      ]),
    ).toEqual([
      {
        key: "pay-correction:a1:2026-12:2026-12-31T06:00:00Z",
        what: "Mrs Sharma's leave changed after December 2026 was paid",
        detail: "Monday 14 December is now paid leave · corrected by Mrs Rao",
        arrivedAt: "2026-12-31T06:00:00Z",
        href: "/dev-school/salaries/2026-12",
        action: "Open Salaries",
        keptByClearAll: true,
      },
    ]);
  });

  it("words unpaid leave too, and leaves the corrector out when their name is not known", () => {
    const [item] = payCorrectionItems("dev-school", [
      {
        absence_id: "a1",
        staff_id: "s1",
        staff_name: "Mrs Sharma",
        month: "2026-12-01",
        starts_on: "2026-12-14",
        ends_on: "2026-12-15",
        pay: "unpaid",
        corrected_at: "2026-12-31T06:00:00Z",
        corrector_name: null,
      },
    ]);
    expect(item!.detail).toBe("14 to 15 December is now unpaid leave");
  });
});
