import { describe, expect, it } from "vitest";
import { planNews, type PlanNewsRow } from "./plan-news";

// Mr Verma applied the plan for Mrs Sharma's maternity leave, 1 December 2026
// to 31 March 2027: Mrs Rao takes English 3-B and Mr Khan English 4-A, and
// Mrs Gupta is 3-A's Class teacher meanwhile.
const AT = "2026-11-21T08:00:00+05:30";
const row = (over: Partial<PlanNewsRow> & Pick<PlanNewsRow, "id" | "kind" | "label" | "staffId" | "staffName">): PlanNewsRow => ({
  sectionId: null,
  leaveStaffId: "sharma",
  leaveName: "Mrs Sharma",
  fromOn: "2026-12-01",
  toOn: "2027-03-31",
  appliedBy: "verma",
  appliedByName: "Mr Verma",
  appliedAt: AT,
  ...over,
});
const ROWS = [
  row({ id: "c1", kind: "group", label: "English, 4-A", staffId: "khan", staffName: "Mr Khan" }),
  row({ id: "c2", kind: "group", label: "English, 3-B", staffId: "rao", staffName: "Mrs Rao" }),
  row({ id: "c3", kind: "class_teacher", label: "3-A", sectionId: "s-3a", staffId: "gupta", staffName: "Mrs Gupta" }),
];
const SINCE = "2026-10-23T00:00:00+05:30";

describe("Apply's news", () => {
  it("tells each colleague what they take, from when, and where to see it", () => {
    expect(planNews("dps", ROWS, "rao", SINCE)).toEqual([
      {
        key: "leave-plan:c2",
        what: "From Tuesday 1 December you take English, 3-B while Mrs Sharma is on leave",
        detail: "Until Wednesday 31 March · applied by Mr Verma",
        arrivedAt: AT,
        href: "/dps/calendar",
        action: "See your calendar",
      },
    ]);
    expect(planNews("dps", ROWS, "gupta", SINCE)).toEqual([
      {
        key: "leave-plan:c3",
        what: "From Tuesday 1 December you are Class teacher of 3-A while Mrs Sharma is on leave",
        detail: "Until Wednesday 31 March · applied by Mr Verma",
        arrivedAt: AT,
        href: "/dps/your-class?section=s-3a",
        action: "Open your Class",
      },
    ]);
  });

  it("tells her once for each press who takes what, groups first", () => {
    expect(planNews("dps", ROWS, "sharma", SINCE)).toEqual([
      {
        key: "leave-plan-mine:c1",
        what: "Your classes are with colleagues while you are on leave",
        detail: "English, 3-B: Mrs Rao · English, 4-A: Mr Khan · Class teacher of 3-A: Mrs Gupta · applied by Mr Verma",
        arrivedAt: AT,
        href: "/dps/leave",
        action: "Open Leave",
      },
    ]);
  });

  it("says nothing to anyone else, nor about a press older than the list keeps", () => {
    expect(planNews("dps", ROWS, "verma", SINCE)).toEqual([]);
    expect(planNews("dps", ROWS, "rao", "2026-11-22T00:00:00+05:30")).toEqual([]);
  });
});
