import { describe, expect, it } from "vitest";
import { absenceWaiting } from "./child-attendance";
import { CLEAR_ALL_MAX, clearedByAll, inOnePress, showsClearAll } from "./clear-all";
import { homeworkWaiting } from "./homework-items";
import type { WaitingItem } from "./items";

// Harsh, 22 December 2026: a parent just clears notifications, one or all. The coordinator, the same day: Clear all
// leaves out anything that needs an answer, and a child marked absent today (docs/homework.md).
const AARAV = { id: "aaaaaaaa-0000-4000-8000-00000000000a", fullName: "Aarav Mehta" };
const MON = "2027-01-04";

const piece = (homeworkId: string, subject: string) => ({
  homeworkId,
  subject,
  body: "Write page 12 again",
  dueOn: "2027-01-07",
  setBy: "Mrs Rao",
  setAt: "2027-01-04T09:00:00Z",
  changedAt: null,
  notDoneAt: null,
  files: [],
  canHandIn: false,
  handedIn: null,
});
const homework = homeworkWaiting(AARAV, [piece("h1", "Hindi"), piece("h2", "Maths")], MON);
const absent = absenceWaiting(AARAV, [{ day: MON, status: "absent", classLabel: "4-A", markedAt: null }], MON);
const asked: WaitingItem = {
  key: "notice:1",
  what: "Bring the consent form",
  detail: null,
  dueOn: "2027-01-06",
  arrivedOn: MON,
  arrived: "Sent",
  urgent: false,
  href: "/parent/notices/1",
  action: "Open",
};

describe("Clear all on Waiting for you", () => {
  it("takes both pieces of homework at once, and leaves a notice that needs an answer and a child marked absent today", () => {
    expect(absent).toHaveLength(1);
    const taken = clearedByAll([...absent, asked, ...homework]);
    expect(taken.map((i) => i.key)).toEqual(homework.map((i) => i.key));
    expect(showsClearAll(taken)).toBe(true);
  });

  it("shows only when it would clear two or more, since one has its own Clear", () => {
    expect(showsClearAll(clearedByAll([asked, ...absent, homework[0]!]))).toBe(false);
    expect(showsClearAll([])).toBe(false);
  });

  it("leaves a board's circular, whose Done says it was read", () => {
    const circular: WaitingItem = { ...asked, key: "circular:1", action: "Done", clears: true, alsoOpens: "Read it" };
    expect(clearedByAll([circular])).toEqual([]);
  });

  it("sends at most as many at a time as the server takes", () => {
    const many = Array.from({ length: CLEAR_ALL_MAX + 5 }, (_, i) => ({ ...homework[0]!, key: `homework:a:${i}` }));
    expect(inOnePress(clearedByAll(many))).toHaveLength(CLEAR_ALL_MAX);
  });
});
