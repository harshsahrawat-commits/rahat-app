import { describe, expect, it } from "vitest";
import { inBell } from "@/lib/waiting/items";
import { emergencyDecideBy, emergencyReasonWords, emergencyWaitingItems, myEmergencyNews, type EmergencyToDecide } from "./emergencies";

const SHARMA_AWAY: EmergencyToDecide = {
  absenceId: "a1",
  staffId: "s1",
  name: "Mrs Sharma",
  startsOn: "2026-11-21",
  endsOn: "2026-11-21",
  reports: [{ reason: "family_emergency", words: "My father is in hospital.", periods: null }],
  countsAs: ["Casual leave"],
  decideBy: "2026-12-05",
  arrivedAt: "2026-11-21T01:45:00Z",
};

describe("same-day emergency leave in Waiting for you", () => {
  const [item] = emergencyWaitingItems("dev-school", [SHARMA_AWAY]);

  it("asks whoever approves her leave to decide paid or without pay, due on the last day to decide, opening To decide", () => {
    expect(item).toMatchObject({
      key: "leave-emergency:a1",
      what: "Mrs Sharma was away at short notice",
      detail: "Family emergency, Saturday 21 November: paid or without pay?",
      dueOn: "2026-12-05",
      arrived: "Sent",
      href: "/dev-school/leave#decide",
      action: "Decide",
    });
    // Her words stay on the Leave page, never in the list or the bell.
    expect(JSON.stringify(item)).not.toContain("hospital");
  });

  it("names each reason once when she reported some periods of the day more than once", () => {
    const reports = [
      { reason: "unwell", words: "A fever.", periods: ["Period 1", "Period 2"] },
      { reason: "family_emergency", words: null, periods: ["Period 5"] },
      { reason: "unwell", words: null, periods: ["Period 8"] },
    ];
    expect(emergencyWaitingItems("dev-school", [{ ...SHARMA_AWAY, reports }])[0]!.detail).toBe(
      "Unwell or medical and Family emergency, Saturday 21 November: paid or without pay?",
    );
  });

  it("counts the day it arrived in India, and is in the bell from then", () => {
    expect(item!.arrivedOn).toBe("2026-11-21");
    expect(inBell(item!, "2026-11-21")).toBe(true);
  });
});

describe("the words of an emergency", () => {
  it("names each reason, the one sent before reasons were required, and none", () => {
    expect(emergencyReasonWords("unwell")).toBe("Unwell or medical");
    expect(emergencyReasonWords("family_emergency")).toBe("Family emergency");
    expect(emergencyReasonWords("other")).toBe("Other emergency");
    expect(emergencyReasonWords("personal")).toBe("Personal");
    expect(emergencyReasonWords(null)).toBe("No reason given");
  });

  it("is decided within 14 days of its last day", () => {
    expect(emergencyDecideBy("2026-11-25")).toBe("2026-12-09");
  });
});

describe("the decision on her own emergency, in For your information", () => {
  const row = {
    absenceId: "a1",
    startsOn: "2026-11-21",
    endsOn: "2026-11-22",
    reason: "unwell",
    deciderName: "Mrs Rao",
    decidedAt: "2026-11-23T05:00:00Z",
  };

  it("tells her it stays paid, or is now without pay, and who decided", () => {
    expect(myEmergencyNews("dev-school", [{ ...row, pay: "paid" }], "2026-11-20T00:00:00+05:30")).toEqual([
      {
        key: "leave-emergency:a1:paid",
        what: "Your absence stays paid leave: 21 to 22 November",
        detail: "Unwell or medical · Mrs Rao",
        arrivedAt: "2026-11-23T05:00:00Z",
        href: "/dev-school/leave",
        action: "Open Leave",
      },
    ]);
    expect(myEmergencyNews("dev-school", [{ ...row, pay: "unpaid" }], "2026-11-20T00:00:00+05:30")[0]).toMatchObject({
      key: "leave-emergency:a1:unpaid",
      what: "Your absence is now leave without pay: 21 to 22 November",
    });
  });

  it("leaves out a decision older than the list", () => {
    expect(myEmergencyNews("dev-school", [{ ...row, pay: "paid" }], "2026-11-24T00:00:00+05:30")).toEqual([]);
  });
});
