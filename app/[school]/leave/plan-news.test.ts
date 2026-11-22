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
  endedOn: null,
  endedAt: null,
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

  // She comes back on Monday 15 February: leave_plan_end() gives everything back from that day.
  const BACK_AT = "2027-02-12T16:00:00+05:30";
  const ENDED = ROWS.map((r) => ({ ...r, endedOn: "2027-02-15", endedAt: BACK_AT }));

  it("tells each colleague from which day the class or post is hers again, months after Apply", () => {
    const since = "2027-01-14T00:00:00+05:30";
    expect(planNews("dps", ENDED, "rao", since)).toEqual([
      {
        key: "leave-plan-ended:c2:2027-02-15",
        what: "From Monday 15 February Mrs Sharma takes English, 3-B again",
        detail: "Mrs Sharma's leave ends earlier than planned.",
        arrivedAt: BACK_AT,
        href: "/dps/calendar",
        action: "See your calendar",
      },
    ]);
    expect(planNews("dps", ENDED, "gupta", since).map((i) => [i.key, i.what])).toEqual([
      ["leave-plan-ended:c3:2027-02-15", "From Monday 15 February Mrs Sharma is Class teacher of 3-A again"],
    ]);
    // While Apply's own line is still kept, it names the colleague's new last day.
    expect(planNews("dps", ENDED, "rao", SINCE).map((i) => [i.key, i.detail])).toEqual([
      ["leave-plan:c2", "Until Sunday 14 February · applied by Mr Verma"],
      ["leave-plan-ended:c2:2027-02-15", "Mrs Sharma's leave ends earlier than planned."],
    ]);
  });

  it("tells her once what comes back to her and from which day", () => {
    expect(planNews("dps", ENDED, "sharma", "2027-01-14T00:00:00+05:30")).toEqual([
      {
        key: "leave-plan-back:c1:2027-02-15",
        what: "Your classes come back to you",
        detail: "English, 3-B from Monday 15 February · English, 4-A from Monday 15 February · Class teacher of 3-A from Monday 15 February",
        arrivedAt: BACK_AT,
        href: "/dps/calendar",
        action: "See your calendar",
      },
    ]);
  });

  it("takes back the line that said a colleague would take a class, when her leave is cancelled before it starts", () => {
    const cancelled = ROWS.map((r) => ({ ...r, endedOn: r.fromOn, endedAt: "2026-11-25T10:00:00+05:30" }));
    expect(planNews("dps", cancelled, "rao", SINCE).map((i) => [i.key, i.what])).toEqual([
      ["leave-plan-ended:c2:2026-12-01", "You won't take English, 3-B after all: Mrs Sharma keeps it"],
    ]);
    expect(planNews("dps", cancelled, "gupta", SINCE).map((i) => [i.key, i.what])).toEqual([
      ["leave-plan-ended:c3:2026-12-01", "You won't stand in as Class teacher of 3-A after all: Mrs Sharma stays"],
    ]);
    expect(planNews("dps", cancelled, "sharma", SINCE).map((i) => [i.key, i.what, i.detail])).toEqual([
      ["leave-plan-back:c1:2026-12-01", "Your classes stay with you", "English, 3-B stays with you · English, 4-A stays with you · You stay Class teacher of 3-A"],
    ]);
  });
});
