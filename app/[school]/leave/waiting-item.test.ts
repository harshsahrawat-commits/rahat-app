import { describe, expect, it } from "vitest";
import { inBell } from "@/lib/waiting/items";
import { leaveWaitingItems } from "./waiting-item";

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

  it("counts the day it arrived in India, and is in the bell from then however far ahead the leave is", () => {
    expect(item!.arrivedOn).toBe("2026-11-17");
    expect(inBell(item!, "2026-11-17")).toBe(true);
  });
});
