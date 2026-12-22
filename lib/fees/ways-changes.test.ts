import { describe, expect, it } from "vitest";
import { waysChangeItem, waysChangeLines, waysChangeTouches, waysPageView, type WaysChange } from "./ways-changes";

const SCHOOL_UPI = { upi_on: true, upi_id: "nextgen.school@okaxis", upi_name: "NextGen Public School", upi_merchant_code: null, bank_on: false, bank_holder: null, bank_account: null, bank_ifsc: null, bank_name: null };

const change = (c: Partial<WaysChange>): WaysChange => ({
  id: "c1",
  changedAt: "2026-12-22T09:30:00Z",
  byName: "Mrs Rao",
  before: SCHOOL_UPI,
  after: SCHOOL_UPI,
  ...c,
});

describe("the changes to a school's ways to pay", () => {
  it("Mrs Rao, the admin, moving NextGen's UPI ID to nextgen@hdfcbank tells Mrs Kapoor, the principal, what it was and what it is now", () => {
    const item = waysChangeItem("nextgen", change({ after: { ...SCHOOL_UPI, upi_id: "nextgen@hdfcbank" } }));
    expect(item).toEqual({
      key: "fee-ways:c1",
      what: "Mrs Rao changed the school's UPI details",
      detail: "UPI ID: nextgen.school@okaxis → nextgen@hdfcbank",
      arrivedAt: "2026-12-22T09:30:00Z",
      href: "/nextgen/fees/ways#changes",
      action: "See changes",
    });
  });

  it("the school's first ways to pay are compared with both ways off, as the database compares them", () => {
    expect(waysChangeLines(change({ before: null }))).toEqual([
      { field: "UPI", was: "Off", now: "On" },
      { field: "UPI ID", was: "None", now: "nextgen.school@okaxis" },
      { field: "UPI name", was: "None", now: "NextGen Public School" },
    ]);
  });

  it("switching the bank on with its account names the bank details, and more than three lines end with how many more", () => {
    const bank = { ...SCHOOL_UPI, bank_on: true, bank_holder: "NextGen Public School", bank_account: "50100123456789", bank_ifsc: "HDFC0001234", bank_name: "HDFC Bank" };
    const c = change({ after: bank });
    expect(waysChangeTouches(c)).toBe("bank");
    expect(waysChangeItem("nextgen", c)?.detail).toBe(
      "Bank transfer: Off → On · Account holder: None → NextGen Public School · Account number: None → 50100123456789 · and 2 more",
    );
    expect(waysChangeItem("nextgen", change({ after: { ...bank, upi_on: false } }))?.what).toBe("Mrs Rao changed the school's UPI and bank details");
  });

  it("a change whose maker's staff row is gone still tells, from someone", () => {
    expect(waysChangeItem("nextgen", change({ byName: null, after: { ...SCHOOL_UPI, upi_on: false } }))?.what).toBe("Someone changed the school's UPI details");
  });

  it("a change that changed nothing, or only from empty to empty, makes no item", () => {
    expect(waysChangeItem("nextgen", change({}))).toBeNull();
    expect(waysChangeItem("nextgen", change({ before: { ...SCHOOL_UPI, bank_name: "" }, after: SCHOOL_UPI }))).toBeNull();
  });
});

describe("who Online payments opens for", () => {
  const view = (p: Partial<Parameters<typeof waysPageView>[0]>) => waysPageView({ keeps: false, admin: false, principal: false, feesOn: true, ...p });

  it("shows Mrs Rao, the admin, the form, and Mr Arun, who keeps fees, and Mrs Kapoor, the principal, the details read-only", () => {
    expect(view({ keeps: true, admin: true })).toBe("form");
    expect(view({ keeps: true })).toBe("seen");
    expect(view({ principal: true })).toBe("seen");
  });

  it("is not there for a teacher, nor for anyone once the school switches fees off, Mrs Kapoor and Mrs Rao included (review of #1555)", () => {
    expect(view({})).toBeNull();
    expect(view({ principal: true, feesOn: false })).toBeNull();
    expect(view({ keeps: true, admin: true, feesOn: false })).toBeNull();
  });
});
