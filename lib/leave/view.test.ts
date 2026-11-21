import { describe, expect, it } from "vitest";
import {
  applyWindow,
  balanceInWords,
  datesInWords,
  dayInWords,
  inPageOrder,
  leaveAction,
  leaveStatus,
  waitingInWords,
  type LeaveBalance,
  type LeaveView,
} from "./view";

const TODAY = "2026-11-17";

const leave = (o: Partial<LeaveView> = {}): LeaveView => ({
  id: "l1",
  staffId: "s1",
  typeName: "Casual leave",
  startsOn: "2026-11-20",
  endsOn: "2026-11-21",
  half: null,
  source: "applied",
  state: "applied",
  backOn: null,
  note: null,
  declineReason: null,
  decidedBy: null,
  appliedAt: "2026-11-17T04:00:00Z",
  decidedAt: null,
  ...o,
});

describe("a leave's dates in words", () => {
  it("names one day with its weekday, and half of it", () => {
    expect(dayInWords("2026-11-20")).toBe("Friday 20 November");
    expect(datesInWords("2026-11-20", "2026-11-20")).toBe("Friday 20 November");
    expect(datesInWords("2026-11-20", "2026-11-20", "first")).toBe("Friday 20 November, first half");
    expect(datesInWords("2026-11-20", "2026-11-20", "second")).toBe("Friday 20 November, second half");
    expect(datesInWords("2026-11-20", "2026-11-20", "periods")).toBe("Friday 20 November, some periods");
  });

  it("names a span within a month, across months and across years", () => {
    expect(datesInWords("2026-11-20", "2026-11-21")).toBe("20 to 21 November");
    expect(datesInWords("2026-11-30", "2026-12-02")).toBe("30 November to 2 December");
    expect(datesInWords("2026-12-29", "2027-01-02")).toBe("29 December 2026 to 2 January 2027");
  });
});

describe("the button a leave of hers carries", () => {
  it("takes back an application, cancels an approved leave not begun, and says she is back while one runs", () => {
    expect(leaveAction(leave(), TODAY)).toBe("withdraw");
    expect(leaveAction(leave({ state: "approved" }), TODAY)).toBe("cancel");
    expect(leaveAction(leave({ state: "approved", startsOn: TODAY }), TODAY)).toBe("back");
    expect(leaveAction(leave({ state: "approved", source: "recorded", startsOn: "2026-11-16", endsOn: TODAY }), TODAY)).toBe("back");
  });

  it("carries none for a sick day's leave, one she is back from, one over, or one decided otherwise", () => {
    expect(leaveAction(leave({ state: "approved", source: "emergency", startsOn: TODAY }), TODAY)).toBeNull();
    expect(leaveAction(leave({ state: "approved", startsOn: "2026-11-16", backOn: TODAY }), TODAY)).toBeNull();
    expect(leaveAction(leave({ state: "approved", startsOn: "2026-11-10", endsOn: "2026-11-12" }), TODAY)).toBeNull();
    for (const state of ["declined", "withdrawn", "cancelled"] as const) expect(leaveAction(leave({ state }), TODAY), state).toBeNull();
  });

  it("carries none once she said she is back on its last day, which still counts", () => {
    const lastDay = leave({ state: "approved", startsOn: "2026-11-16", endsOn: TODAY, decidedBy: "Mrs Verma", saidBackToday: true });
    expect(leaveAction(lastDay, TODAY)).toBeNull();
    expect(leaveStatus(lastDay, TODAY)).toBe("Back today, after the school day began, so today still counts");
  });
});

describe("where a leave stands", () => {
  it("says who decided it, and when she came back", () => {
    expect(leaveStatus(leave(), TODAY)).toBe("Waiting for a decision");
    expect(leaveStatus(leave({ state: "approved", decidedBy: "Mrs Verma" }), TODAY)).toBe("Approved by Mrs Verma");
    expect(leaveStatus(leave({ state: "approved", decidedBy: "Mrs Verma", endsOn: "2026-11-12", startsOn: "2026-11-10" }), TODAY)).toBe(
      "Approved by Mrs Verma, taken",
    );
    expect(leaveStatus(leave({ state: "approved", source: "recorded", decidedBy: "Mrs Verma" }), TODAY)).toBe("Recorded by Mrs Verma");
    expect(leaveStatus(leave({ state: "declined", decidedBy: "Mrs Verma" }), TODAY)).toBe("Declined by Mrs Verma");
    expect(leaveStatus(leave({ state: "approved", backOn: "2026-11-21" }), TODAY)).toBe("Back on Saturday 21 November");
    expect(leaveStatus(leave({ state: "withdrawn" }), TODAY)).toBe("Taken back");
    expect(leaveStatus(leave({ state: "cancelled" }), TODAY)).toBe("Cancelled");
  });

  it("calls a sick day's leave counted by itself", () => {
    expect(leaveStatus(leave({ state: "approved", source: "emergency" }), TODAY)).toBe("Away at short notice, counted by itself");
    expect(leaveStatus(leave({ state: "approved", source: "emergency", backOn: "2026-11-21" }), TODAY)).toBe(
      "Away at short notice, counted by itself. Back on Saturday 21 November",
    );
  });
});

describe("her leave in the page's order", () => {
  it("puts what waits or is still to come first, soonest first, then the rest, latest first", () => {
    const order = inPageOrder(
      [
        leave({ id: "old", state: "approved", startsOn: "2026-10-01", endsOn: "2026-10-02" }),
        leave({ id: "later", startsOn: "2026-12-01", endsOn: "2026-12-01" }),
        leave({ id: "soon", state: "approved", startsOn: "2026-11-18", endsOn: "2026-11-18" }),
        leave({ id: "declined", state: "declined", startsOn: "2026-11-25", endsOn: "2026-11-25" }),
      ],
      TODAY,
    );
    expect(order.map((l) => l.id)).toEqual(["soon", "later", "declined", "old"]);
  });
});

describe("a kind of leave's days in a line", () => {
  const b = (o: Partial<LeaveBalance>): LeaveBalance => ({ typeId: "t", name: "Casual leave", allowance: "year", allowed: 12, taken: 5, waiting: 0, left: 7, ...o });

  it("counts what is left of a yearly kind, and the days over", () => {
    expect(balanceInWords(b({}))).toBe("7 of 12 days left");
    expect(balanceInWords(b({ left: 0.5 }))).toBe("0.5 of 12 days left");
    expect(balanceInWords(b({ left: 0, allowed: 1 }))).toBe("0 of 1 day left");
    expect(balanceInWords(b({ left: -2 }))).toBe("2 days over: those days are without pay");
  });

  it("gives days each time, or what was taken of a kind counting against nothing", () => {
    expect(balanceInWords(b({ allowance: "each_time", allowed: 182, left: null }))).toBe("182 days each time");
    expect(balanceInWords(b({ allowance: "none", allowed: null, left: null, taken: 2 }))).toBe("2 days taken this year");
    expect(balanceInWords(b({ allowance: "none", allowed: null, left: null, taken: 0 }))).toBe("Nothing taken this year");
    expect(waitingInWords({ waiting: 1 })).toBe("1 day waiting for a decision");
    expect(waitingInWords({ waiting: 0 })).toBeNull();
  });
});

describe("the days a leave may start on", () => {
  it("is today up to a year ahead, or from a month back for an approver recording one", () => {
    expect(applyWindow(TODAY, false)).toEqual({ from: TODAY, to: "2027-11-18" });
    expect(applyWindow(TODAY, true)).toEqual({ from: "2026-10-17", to: "2027-11-18" });
  });
});
