import { describe, expect, it } from "vitest";
import { payPaidItems, payPaidKey } from "./pay-item";

/** A month of the person's own pay, paid, in "For your information" (docs/pay.md; the build order's reading 3). */

const TODAY = "2026-11-16";
const row = (month: string, version: number, paid_on: string | null, created_at: string) => ({ month, version, paid_on, created_at });

describe("a paid month in For your information", () => {
  it("says the month and the day paid, never the amount, and opens the month's payslip", () => {
    expect(payPaidItems("dev-school", [row("2026-10-01", 1, "2026-11-01", "2026-11-01T06:30:00Z")], TODAY)).toEqual([
      {
        key: payPaidKey("2026-10-01", "2026-11-01"),
        what: "October salary paid on 1 November",
        detail: "Your payslip for October 2026",
        arrivedAt: "2026-11-01T06:30:00Z",
        href: "/dev-school/pay/2026-10",
        action: "See the payslip",
      },
    ]);
    expect(payPaidKey("2026-10-01", "2026-11-01")).toBe("pay-paid:2026-10:2026-11-01");
  });

  it("reads only each month's version in force: none once it is back to not paid yet, the newer day after a change", () => {
    const items = payPaidItems(
      "dev-school",
      [
        // October ticked paid by mistake, then put back: no item.
        row("2026-10-01", 3, null, "2026-11-05T05:00:00Z"),
        row("2026-10-01", 2, "2026-11-01", "2026-11-04T05:00:00Z"),
        // September's day was corrected to 3 October: the corrected day only.
        row("2026-09-01", 2, "2026-10-03", "2026-11-02T05:00:00Z"),
        row("2026-09-01", 1, "2026-10-01", "2026-10-30T05:00:00Z"),
      ],
      TODAY,
    );
    expect(items.map((i) => [i.key, i.what])).toEqual([["pay-paid:2026-09:2026-10-03", "September salary paid on 3 October"]]);
  });

  it("arrives when the day paid was first recorded, so a correction that keeps the day is not news again", () => {
    // October was paid on 1 November, recorded that day; its amounts were put right on 10 November.
    const corrected = payPaidItems(
      "dev-school",
      [row("2026-10-01", 2, "2026-11-01", "2026-11-10T05:00:00Z"), row("2026-10-01", 1, "2026-11-01", "2026-11-01T05:00:00Z")],
      TODAY,
    );
    expect(corrected.map((i) => [i.key, i.arrivedAt])).toEqual([["pay-paid:2026-10:2026-11-01", "2026-11-01T05:00:00Z"]]);
    // August was paid and recorded in early September; a correction today keeps its day: long past, no line.
    expect(
      payPaidItems("dev-school", [row("2026-08-01", 2, "2026-09-01", "2026-11-15T05:00:00Z"), row("2026-08-01", 1, "2026-09-01", "2026-09-02T05:00:00Z")], TODAY),
    ).toEqual([]);
    // A day recorded after a "not paid yet" is news from then.
    expect(
      payPaidItems(
        "dev-school",
        [
          row("2026-09-01", 3, "2026-10-01", "2026-11-12T05:00:00Z"),
          row("2026-09-01", 2, null, "2026-10-05T05:00:00Z"),
          row("2026-09-01", 1, "2026-10-01", "2026-10-02T05:00:00Z"),
        ],
        TODAY,
      ).map((i) => i.arrivedAt),
    ).toEqual(["2026-11-12T05:00:00Z"]);
  });

  it("keeps an item 30 days in India's days from when it was recorded", () => {
    // 18 October 00:30 in India is still 17 October in UTC: day 30 counts from India's day.
    const items = payPaidItems(
      "dev-school",
      [row("2026-09-01", 1, "2026-10-01", "2026-10-17T19:00:00Z"), row("2026-08-01", 1, "2026-09-01", "2026-10-17T18:00:00Z")],
      TODAY,
    );
    expect(items.map((i) => i.key)).toEqual(["pay-paid:2026-09:2026-10-01"]);
  });
});
