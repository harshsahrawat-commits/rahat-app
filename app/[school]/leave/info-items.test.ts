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
  enderName: null,
  endedAt: null,
  ...o,
});

describe("her own leave news", () => {
  it("tells her when whoever approves her leave cancels it or says she is back, never what she did herself", () => {
    const byApprover = { endedBy: "vp", enderName: "Mrs Verma", endedAt: "2026-11-18T03:00:00Z" };
    // Approved before the news began, cancelled since: one item, the cancelling.
    expect(myLeaveNews("dev-school", [row({ state: "cancelled", decidedAt: "2026-10-01T06:00:00Z", ...byApprover })], SINCE)).toEqual([
      {
        key: "leave-ended:l1:cancelled",
        what: "Your leave was cancelled: 20 to 21 November",
        detail: "Casual leave · Mrs Verma",
        arrivedAt: "2026-11-18T03:00:00Z",
        href: "/dev-school/leave",
        action: "Open Leave",
      },
    ]);
    // Approved and cancelled since: still only the cancelling, since the approval no longer stands.
    expect(myLeaveNews("dev-school", [row({ state: "cancelled", ...byApprover })], SINCE).map((i) => i.key)).toEqual(["leave-ended:l1:cancelled"]);
    // Said back early by her approver: told with the day she is back.
    const back = row({ startsOn: "2026-11-16", backOn: "2026-11-18", decidedAt: "2026-10-01T06:00:00Z", ...byApprover });
    expect(myLeaveNews("dev-school", [back], SINCE)).toEqual([
      {
        key: "leave-ended:l1:back:2026-11-18",
        what: "Your leave now ends early: you are back on Wednesday 18 November",
        detail: "Casual leave, 16 to 21 November · Mrs Verma",
        arrivedAt: "2026-11-18T03:00:00Z",
        href: "/dev-school/leave",
        action: "Open Leave",
      },
    ]);
    // Her last day named ahead of time by her approver: told with the last day, since the day after may be one the school is closed.
    const ahead = row({ startsOn: "2026-11-16", endsOn: "2026-12-18", backOn: "2026-12-05", decidedAt: "2026-10-01T06:00:00Z", ...byApprover });
    expect(myLeaveNews("dev-school", [ahead], SINCE)[0]).toMatchObject({
      key: "leave-ended:l1:back:2026-12-05",
      what: "Your leave now ends early: its last day is Friday 4 December",
    });
    // What she ended herself, a sick day's leave, and an ending before the news began are no news to her.
    const old = { decidedAt: "2026-10-01T06:00:00Z" };
    expect(myLeaveNews("dev-school", [row({ state: "cancelled", ...old, endedBy: "her", endedAt: "2026-11-18T03:00:00Z" })], SINCE)).toEqual([]);
    expect(myLeaveNews("dev-school", [row({ state: "cancelled", source: "emergency", ...old, ...byApprover })], SINCE)).toEqual([]);
    expect(myLeaveNews("dev-school", [row({ state: "cancelled", ...old, ...byApprover, endedAt: "2026-10-02T03:00:00Z" })], SINCE)).toEqual([]);
  });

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
  it("tells them of each same-day absence's leave, counted at once", () => {
    const sick = row({ source: "emergency", startsOn: "2026-11-17", endsOn: "2026-11-17", decidedBy: null, deciderName: null, appliedAt: "2026-11-17T02:00:00Z" });
    expect(approverLeaveNews("dev-school", [sick], SINCE)).toEqual([
      {
        key: "leave-sick:l1",
        what: "Mrs Sharma is away at short notice: Tuesday 17 November",
        detail: "Counts as Casual leave",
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
      key: "leave-back:l1:2026-11-18",
      what: "Mrs Sharma is back from leave on Wednesday 18 November",
      detail: "Casual leave, 16 to 21 November",
    });
    // She names an earlier last day ahead of time, then an earlier one still: each is news, by its last day.
    const ahead = row({ startsOn: "2026-11-16", endsOn: "2026-12-18", backOn: "2026-12-05", endedBy: "her", endedAt: "2026-11-17T03:00:00Z" });
    expect(approverLeaveNews("dev-school", [ahead], SINCE)[0]).toMatchObject({
      key: "leave-back:l1:2026-12-05",
      what: "Mrs Sharma's leave now ends early, on Friday 4 December",
    });
    expect(approverLeaveNews("dev-school", [{ ...ahead, backOn: "2026-11-28" }], SINCE)[0]).toMatchObject({
      key: "leave-back:l1:2026-11-28",
      what: "Mrs Sharma's leave now ends early, on Friday 27 November",
    });
    expect(approverLeaveNews("dev-school", [row({ state: "cancelled", endedBy: "vp", endedAt: "2026-11-17T03:00:00Z" })], SINCE)).toEqual([]);
    expect(approverLeaveNews("dev-school", [row({ state: "withdrawn", decidedAt: null, endedBy: "her", endedAt: "2026-11-17T03:00:00Z" })], SINCE)).toEqual([]);
    expect(approverLeaveNews("dev-school", [row()], SINCE)).toEqual([]);
  });
});
