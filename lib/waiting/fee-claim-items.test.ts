import { describe, expect, it } from "vitest";
import { feeClaimItems } from "./fee-claim-items";

const kabir = { id: "kabir", fullName: "Kabir Mehta" };
const claim = (over: Partial<Parameters<typeof feeClaimItems>[1][number]> = {}) => ({
  id: "c1",
  studentId: "kabir",
  amount: 7000,
  reference: "412345678901",
  statusNote: "Not in our statement by 28 December",
  statusAt: "2026-12-28T06:00:00Z",
  ...over,
});

describe("a payment the school did not receive, in the family's For your information", () => {
  it("check 7: Sunita is told the school didn't receive her ₹7,000 for Kabir, with the school's note, and it opens Fees", () => {
    expect(feeClaimItems(kabir, [claim()], "2026-12-28")).toEqual([
      {
        key: "fee-claim:c1:not-received",
        what: "The school didn't receive your payment of ₹7,000 for Kabir Mehta",
        detail: "Reference 412345678901 · The school's note: Not in our statement by 28 December",
        arrivedAt: "2026-12-28T06:00:00Z",
        href: "/parent/fees",
        action: "Open fees",
        keptByClearAll: true,
      },
    ]);
  });

  it("says the months are owed again when the school wrote no note, and keeps the item 30 days", () => {
    expect(feeClaimItems(kabir, [claim({ statusNote: null })], "2026-12-28")[0]!.detail).toBe("Reference 412345678901 · Those months are owed again.");
    expect(feeClaimItems(kabir, [claim()], "2027-01-26")).toHaveLength(1);
    expect(feeClaimItems(kabir, [claim()], "2027-01-27")).toHaveLength(0);
  });

  it("belongs to its own child only", () => {
    expect(feeClaimItems({ id: "riya", fullName: "Riya Mehta" }, [claim()], "2026-12-28")).toEqual([]);
  });
});
