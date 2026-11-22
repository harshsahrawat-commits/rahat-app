import { describe, expect, it } from "vitest";
import type { ChildLeave } from "@/lib/children-leave/leave";
import { familyLists } from "@/lib/parent/waiting";
import { leaveReasonWaiting } from "./leave-reason-items";

/**
 * A parent's "Waiting for you" while a leave told on its first day still
 * waits for its reason (docs/children-leave.md; the owner, 22 November 2026).
 */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AARAV = { id: uid(1), fullName: "Aarav Mehta", schoolId: uid(50) };
const TODAY = "2026-11-21";

const leave = (over: Partial<ChildLeave> = {}): ChildLeave => ({
  id: uid(9),
  startsOn: TODAY,
  endsOn: TODAY,
  endsOnWas: null,
  reason: null,
  note: null,
  reasonGivenAt: null,
  reasonGivenSource: null,
  reasonGivenByName: null,
  reasonNote: null,
  source: "family",
  toldByName: "Sunita Mehta",
  toldByMe: true,
  toldAt: "2026-11-21T01:30:00Z",
  withdrawnAt: null,
  shortenedAt: null,
  takenBackSource: null,
  takenBackByName: null,
  ...over,
});

describe("Tell the school why Aarav is away", () => {
  it("waits for a leave told without its reason, not urgent, opening Leave on the child's page", () => {
    expect(leaveReasonWaiting(AARAV, [leave()])).toEqual([
      {
        key: `child-leave-reason:${uid(9)}`,
        what: "Tell the school why Aarav is away",
        detail: "Away 21 November",
        dueOn: null,
        arrivedOn: TODAY,
        arrived: null,
        urgent: false,
        href: `/parent/children/${uid(1)}#leave`,
        action: "Give the reason",
      },
    ]);
  });

  it("asks nothing once the reason is given, or the leave is taken back", () => {
    expect(leaveReasonWaiting(AARAV, [leave({ reason: "unwell", reasonGivenAt: "2026-11-21T05:00:00Z" })])).toEqual([]);
    expect(leaveReasonWaiting(AARAV, [leave({ withdrawnAt: "2026-11-21T05:00:00Z" })])).toEqual([]);
    expect(leaveReasonWaiting(AARAV, [leave({ reason: "family", startsOn: "2026-11-25", endsOn: "2026-11-26" })])).toEqual([]);
  });

  it("sits in the family's Waiting for you, with its child and school", () => {
    const lists = familyLists([AARAV], new Map(), new Set(), TODAY, [], new Map(), new Map(), undefined, new Map(), new Map(), [], [], new Map(), new Map([[AARAV.id, [leave()]]]), new Date("2026-11-21T06:00:00Z"));
    expect(lists.waiting).toEqual([expect.objectContaining({ key: `child-leave-reason:${uid(9)}`, studentId: AARAV.id, schoolId: AARAV.schoolId })]);
  });
});
