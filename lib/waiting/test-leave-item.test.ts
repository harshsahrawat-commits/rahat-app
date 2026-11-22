import { describe, expect, it } from "vitest";
import { testLeaveItems, type TestLeave } from "./test-leave-item";

/**
 * A child on leave on a test's day, in the test's teacher's "For your
 * information" (docs/children-leave.md; the owner, 22 November 2026).
 */

const row = (over: Partial<TestLeave> = {}): TestLeave => ({
  assessmentId: "t1",
  testName: "Maths unit test",
  conductedOn: "2026-11-21",
  leaveId: "l1",
  childName: "Aarav Mehta",
  startsOn: "2026-11-20",
  endsOn: "2026-11-22",
  reason: "family",
  note: "A wedding in Jaipur",
  reasonNote: null,
  toldAt: "2026-11-19T13:00:00Z",
  reasonGivenAt: null,
  ...over,
});

describe("the test's teacher's news of a child on leave", () => {
  it("names the child, the test and its day, with the reason and the teller's words, opening the test", () => {
    expect(testLeaveItems("sunrise", [row()])).toEqual([
      {
        key: "test-leave:t1:l1",
        what: "Aarav will be away for your Maths unit test on 21 November",
        detail: "Family matter: A wedding in Jaipur · Away 20 to 22 November",
        arrivedAt: "2026-11-19T13:00:00Z",
        href: "/sunrise/marks/tests/t1",
        action: "See the test",
      },
    ]);
  });

  it("says 'Reason not given yet', and comes back under a key of its own once the reason comes", () => {
    const waiting = row({ reason: null, note: null, startsOn: "2026-11-21", endsOn: "2026-11-21" });
    expect(testLeaveItems("sunrise", [waiting])).toMatchObject([{ key: "test-leave:t1:l1", detail: "Reason not given yet · Away 21 November" }]);
    const given = { ...waiting, reason: "unwell", reasonNote: "Fever", reasonGivenAt: "2026-11-21T05:00:00Z" };
    expect(testLeaveItems("sunrise", [given])).toMatchObject([
      { key: "test-leave:t1:l1:reason", detail: "Unwell: Fever · Away 21 November", arrivedAt: "2026-11-21T05:00:00Z" },
    ]);
  });

  it("keeps the teller's words while the reason is still to come", () => {
    const waiting = row({ reason: null, note: "Fever since last night, will confirm later", startsOn: "2026-11-21", endsOn: "2026-11-21" });
    expect(testLeaveItems("sunrise", [waiting])).toMatchObject([
      { detail: "Reason not given yet: Fever since last night, will confirm later · Away 21 November" },
    ]);
    // Once the reason comes with words of its own, both sets of words stay, set apart.
    const given = { ...waiting, reason: "unwell", reasonNote: "Doctor's note received", reasonGivenAt: "2026-11-21T05:00:00Z" };
    expect(testLeaveItems("sunrise", [given])).toMatchObject([
      { detail: "Unwell: Fever since last night, will confirm later; Doctor's note received · Away 21 November" },
    ]);
  });
});
