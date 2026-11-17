import { describe, expect, it } from "vitest";
import { approverLeaveNews, myLeaveNews, type LeaveNewsRow } from "./info-items";

const SINCE = "2026-10-19T00:00:00+05:30";

const row = (o: Partial<LeaveNewsRow> = {}): LeaveNewsRow => ({
  id: "l1",
  staffId: "her",
  name: "Mrs Sharma",
  typeName: "Casual leave",
  startsOn: "2026-11-20",
  endsOn: "2026-11-21",
  half: null,
  source: "applied",
  state: "approved",
  backOn: null,
  declineReason: null,
  decidedBy: "vp",
  deciderName: "Mrs Verma",
  appliedAt: "2026-11-16T04:00:00Z",
  decidedAt: "2026-11-16T06:00:00Z",
  endedBy: null,
  endedAt: null,
  ...o,
});

describe("her own leave news", () => {
  it("tells her the answer, with who decided and the reason for a decline", () => {
    expect(myLeaveNews("dev-school", [row()], SINCE)).toEqual([
      {
        key: "leave-decided:l1:approved",
        what: "Your leave is approved: 20 to 21 November",
        detail: "Casual leave · Mrs Verma",
        arrivedAt: "2026-11-16T06:00:00Z",
        href: "/dev-school/leave",
        action: "Open Leave",
      },
    ]);
    expect(myLeaveNews("dev-school", [row({ state: "declined", declineReason: "Exams that week" })], SINCE)[0]).toMatchObject({
      key: "leave-decided:l1:declined",
      what: "Your leave was declined: 20 to 21 November",
      detail: 'Casual leave · Mrs Verma · "Exams that week"',
    });
  });

  it("tells her of leave recorded for her, and nothing of her own decision, a sick day or old news", () => {
    expect(myLeaveNews("dev-school", [row({ source: "recorded" })], SINCE)[0]).toMatchObject({ key: "leave-recorded:l1", what: "Leave recorded for you: 20 to 21 November" });
    expect(myLeaveNews("dev-school", [row({ decidedBy: "her" })], SINCE)).toEqual([]);
    expect(myLeaveNews("dev-school", [row({ source: "emergency", decidedBy: null, decidedAt: "2026-11-16T06:00:00Z" })], SINCE)).toEqual([]);
    expect(myLeaveNews("dev-school", [row({ decidedAt: "2026-10-01T06:00:00Z" })], SINCE)).toEqual([]);
    expect(myLeaveNews("dev-school", [row({ state: "cancelled" })], SINCE)).toEqual([]);
  });
});

describe("her approvers' leave news", () => {
  it("tells them of each sick day's leave, taken by itself", () => {
    const sick = row({ source: "emergency", startsOn: "2026-11-17", endsOn: "2026-11-17", decidedBy: null, deciderName: null, appliedAt: "2026-11-17T02:00:00Z" });
    expect(approverLeaveNews("dev-school", [sick], SINCE)).toEqual([
      {
        key: "leave-sick:l1",
        what: "Mrs Sharma is away sick: Tuesday 17 November",
        detail: "Taken from Casual leave, by itself",
        arrivedAt: "2026-11-17T02:00:00Z",
        href: "/dev-school/leave",
        action: "Open Leave",
      },
    ]);
  });

  it("tells them when she cancels or comes back early herself, never what they did", () => {
    const cancelled = row({ state: "cancelled", endedBy: "her", endedAt: "2026-11-17T03:00:00Z" });
    expect(approverLeaveNews("dev-school", [cancelled], SINCE)[0]).toMatchObject({
      key: "leave-cancelled:l1",
      what: "Mrs Sharma cancelled their leave: 20 to 21 November",
    });
    const back = row({ startsOn: "2026-11-16", backOn: "2026-11-18", endedBy: "her", endedAt: "2026-11-17T03:00:00Z" });
    expect(approverLeaveNews("dev-school", [back], SINCE)[0]).toMatchObject({
      key: "leave-back:l1",
      what: "Mrs Sharma is back from leave on Wednesday 18 November",
      detail: "Casual leave, 16 to 21 November",
    });
    expect(approverLeaveNews("dev-school", [row({ state: "cancelled", endedBy: "vp", endedAt: "2026-11-17T03:00:00Z" })], SINCE)).toEqual([]);
    expect(approverLeaveNews("dev-school", [row({ state: "withdrawn", decidedAt: null, endedBy: "her", endedAt: "2026-11-17T03:00:00Z" })], SINCE)).toEqual([]);
    expect(approverLeaveNews("dev-school", [row()], SINCE)).toEqual([]);
  });
});
