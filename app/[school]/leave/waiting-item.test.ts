import { describe, expect, it } from "vitest";
import { inBell, standing } from "@/lib/waiting/items";
import { leaveWaitingItems } from "./waiting-item";

const apply = (startsOn: string, endsOn: string, appliedAt: string) =>
  leaveWaitingItems("dev-school", [{ id: "l1", name: "Mrs Sharma", typeName: "Casual leave", startsOn, endsOn, half: null, appliedAt }])[0]!;

describe("leave in Waiting for you", () => {
  const [item] = leaveWaitingItems("dev-school", [
    {
      id: "l1",
      name: "Mrs Sharma",
      typeName: "Casual leave",
      startsOn: "2027-02-01",
      endsOn: "2027-02-02",
      half: null,
      appliedAt: "2026-11-16T20:00:00Z",
    },
  ]);

  it("asks the approver to decide, due on its first day, opening To decide", () => {
    expect(item).toMatchObject({
      key: "leave:l1",
      what: "Mrs Sharma asks for leave",
      detail: "Casual leave, 1 to 2 February",
      dueOn: "2027-02-01",
      arrived: "Applied",
      href: "/dev-school/leave#decide",
      action: "Decide",
    });
  });

  it("counts the day it arrived in India", () => {
    expect(item!.arrivedOn).toBe("2026-11-17");
  });
});

// Harsh, 5 December 2026 (audit F-134, "Fixed window now, estimator later"): like other work, a leave application
// enters the bell about two days before it starts, not from the day it arrived.
describe("when Mrs Kapoor's bell counts Mrs Sharma's application for leave on Thursday 17 December", () => {
  const item = apply("2026-12-17", "2026-12-17", "2026-12-01T05:00:00Z");

  it("counts it from Tuesday 15 December", () => {
    expect(inBell(item, "2026-12-15")).toBe(true);
    expect(inBell(item, "2026-12-16")).toBe(true);
  });

  it("does not count it on Monday 14 December or before", () => {
    expect(inBell(item, "2026-12-14")).toBe(false);
    expect(inBell(item, "2026-12-01")).toBe(false);
  });

  it("keeps it in her Waiting for you before the 15th, ready to decide, as a later item", () => {
    expect(item).toMatchObject({ href: "/dev-school/leave#decide", action: "Decide", dueOn: "2026-12-17" });
    expect(standing(item, "2026-12-01")).toBe("later");
    expect(standing(item, "2026-12-15")).toBe("soon");
  });

  it("counts an application for leave tomorrow in the bell at once", () => {
    const tomorrow = apply("2026-12-17", "2026-12-17", "2026-12-16T05:00:00Z");
    expect(inBell(tomorrow, "2026-12-16")).toBe(true);
  });

  it("counts an application for leave that has already begun in the bell", () => {
    const begun = apply("2026-12-17", "2026-12-18", "2026-12-18T05:00:00Z");
    expect(inBell(begun, "2026-12-18")).toBe(true);
  });
});
