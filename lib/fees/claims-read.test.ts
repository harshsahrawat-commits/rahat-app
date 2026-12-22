import { describe, expect, it } from "vitest";
import { waitingClaims } from "./claims-read";

const row = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  student_id: "kabir",
  way: "upi",
  reference: "412345678901",
  note: "NG4127-OCT-DEC",
  amount: "21000.00",
  paid_on: "2026-12-21",
  payer: "Sunita Mehta",
  claimed_at: "2026-12-21T10:00:00Z",
  students: { full_name: "Kabir Mehta", admission_no: "NG 4127" },
  fee_pay_claim_lines: [{ month: "2026-12-01" }, { month: "2026-10-01" }, { month: "2026-11-01" }, { month: "2026-10-01" }],
  ...over,
});

describe("Payments to confirm, as Mr Arun reads them", () => {
  it("lists the oldest first, each claim's months once each in order, and its amount in rupees", () => {
    const claims = waitingClaims([row({ id: "c2", claimed_at: "2026-12-22T09:00:00Z" }), row()]);
    expect(claims.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(claims[0]).toMatchObject({ child: "Kabir Mehta", admissionNo: "NG 4127", amount: 21000, months: ["2026-10-01", "2026-11-01", "2026-12-01"] });
  });
});
