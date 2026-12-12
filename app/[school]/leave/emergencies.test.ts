import { describe, expect, it } from "vitest";
import { inBell } from "@/lib/waiting/items";
import { emergencyDecideBy, emergencyReasonWords, emergencyReportPartWords, emergencyWaitingItems, myEmergencyNews, type EmergencyToDecide } from "./emergencies";

const SHARMA_AWAY: EmergencyToDecide = {
  absenceId: "a1",
  staffId: "s1",
  name: "Mrs Sharma",
  startsOn: "2026-11-21",
  endsOn: "2026-11-21",
  reports: [{ reason: "family_emergency", words: "My father is in hospital.", part: null }],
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
    const day = { startsOn: "2026-11-21", endsOn: "2026-11-21", cameBack: false };
    const reports = [
      { reason: "unwell", words: "A fever.", part: { ...day, periods: ["Period 1", "Period 2"] } },
      { reason: "family_emergency", words: null, part: { ...day, periods: ["Period 5"] } },
      { reason: "unwell", words: null, part: { ...day, periods: ["Period 8"] } },
    ];
    expect(emergencyWaitingItems("dev-school", [{ ...SHARMA_AWAY, reports }])[0]!.detail).toBe(
      "Unwell or medical and Family emergency, Saturday 21 November: paid or without pay?",
    );
  });

  it("says what each report was for: every period by name, the whole day, or its days until she came back", () => {
    const day = { startsOn: "2026-11-19", endsOn: "2026-11-19", cameBack: false };
    // Every period, never "and 2 more": the approver reads which lessons each reason was for.
    expect(emergencyReportPartWords({ ...day, periods: ["Period 1", "Period 2", "Period 3", "Period 4", "Period 5", "Period 6", "Period 7"] }, true)).toBe(
      "Period 1, Period 2, Period 3, Period 4, Period 5, Period 6 and Period 7",
    );
    // A period since removed from the bell times still reads as some periods, never as nothing.
    expect(emergencyReportPartWords({ ...day, periods: [] }, true)).toBe("Some periods");
    expect(emergencyReportPartWords({ ...day, periods: null }, true)).toBe("The whole day");
    // Away for the whole day, back part-way, then away again for Period 7: the first report was not the whole day.
    expect(emergencyReportPartWords({ ...day, periods: null, cameBack: true }, true)).toBe("The whole day, until they came back");
    // On a card of several days each report says its day or days.
    expect(emergencyReportPartWords({ ...day, periods: ["Period 7"] }, false)).toBe("Period 7 on Thursday 19 November");
    expect(emergencyReportPartWords({ startsOn: "2026-11-18", endsOn: "2026-11-19", periods: null, cameBack: true }, false)).toBe("18 to 19 November, until they came back");
    expect(emergencyReportPartWords({ startsOn: "2026-11-18", endsOn: "2026-11-19", periods: null, cameBack: true }, true)).toBe("18 to 19 November, until they came back");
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

  it("once Mrs Rao (admin) corrects Mrs Kapoor's mistaken Unpaid leave, Mrs Sharma is told her absence is now paid leave, and by whom; the correction stands in place of the decision", () => {
    const corrected = { ...row, pay: "paid" as const, correctedAt: "2026-11-25T06:00:00Z", correctorName: "Mrs Rao" };
    expect(myEmergencyNews("dev-school", [corrected], "2026-11-20T00:00:00+05:30")).toEqual([
      {
        key: "leave-emergency:a1:corrected:2026-11-25T06:00:00Z",
        what: "Your absence is now paid leave: 21 to 22 November",
        detail: "Unwell or medical · corrected by Mrs Rao",
        arrivedAt: "2026-11-25T06:00:00Z",
        href: "/dev-school/leave",
        action: "Open Leave",
      },
    ]);
    expect(myEmergencyNews("dev-school", [{ ...corrected, pay: "unpaid" }], "2026-11-24T00:00:00+05:30")[0]).toMatchObject({
      what: "Your absence is now leave without pay: 21 to 22 November",
    });
    // A correction older than the list is not news; the decision behind it is older still.
    expect(myEmergencyNews("dev-school", [corrected], "2026-11-26T00:00:00+05:30")).toEqual([]);
  });

  it("leaves out a decision older than the list", () => {
    expect(myEmergencyNews("dev-school", [{ ...row, pay: "paid" }], "2026-11-24T00:00:00+05:30")).toEqual([]);
  });
});
