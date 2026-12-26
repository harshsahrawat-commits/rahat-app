import { describe, expect, it } from "vitest";
import type { LeaveCorrectionRow } from "@/lib/pay/reads";
import { absenceInformation, absenceWaiting } from "./child-attendance";
import { childLeaveItems, type LeaveNews } from "./child-leave-item";
import { CLEAR_ALL_MAX, clearedByAll, inOnePress, newsClearedByAll, showsClearAll } from "./clear-all";
import { feeClaimItems } from "./fee-claim-items";
import { homeworkWaiting } from "./homework-items";
import type { WaitingItem } from "./items";
import { payCorrectionItems } from "./pay-correction-item";

// Harsh, 22 December 2026: a parent just clears notifications, one or all. The coordinator, the same day: Clear all
// leaves out anything that needs an answer, and a child marked absent, while his family may still say why (docs/homework.md).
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

describe("Clear all on For your information", () => {
  // Aarav was absent on Friday, whose attendance register can still change, and on a day long closed.
  const absences = absenceInformation(
    AARAV,
    ["2027-01-01", "2026-12-14"].map((day) => ({ day, status: "absent", classLabel: "4-A", markedAt: null })),
    MON,
  );
  const [friday, longAgo] = absences;

  it("leaves the absence his family may still explain, and takes the one nobody can explain any more", () => {
    expect(absences.map((i) => i.key)).toEqual([`absent-on:${AARAV.id}:2027-01-01`, `absent-on:${AARAV.id}:2026-12-14`]);
    // As the family's lists mark it (lib/parent/waiting.ts).
    const open = { ...friday!, absence: { day: "2027-01-01", childName: AARAV.fullName } };
    expect(newsClearedByAll([open, longAgo!])).toEqual([longAgo]);
  });

  it("takes every absence that carries nothing to explain", () => {
    expect(newsClearedByAll(absences)).toEqual(absences);
  });

  // Aarav's mother told the school he is away today, after 4-A's attendance register had marked him absent.
  const leave: LeaveNews = {
    id: "l1",
    studentId: AARAV.id,
    childName: AARAV.fullName,
    startsOn: MON,
    endsOn: MON,
    endsOnWas: null,
    reason: "unwell",
    note: null,
    reasonGivenAt: null,
    reasonGivenSource: null,
    reasonGivenByName: null,
    reasonNote: null,
    reasonGivenByMe: false,
    source: "family",
    toldByName: "Sunita Mehta",
    toldByMe: false,
    toldAt: "2027-01-04T04:30:00Z",
    withdrawnAt: null,
    shortenedAt: null,
    takenBackSource: null,
    takenBackByName: null,
    takenBackByMe: false,
  };
  const SINCE = "2026-12-05T00:00:00+05:30";

  it("leaves Mrs Sharma's call to change Aarav's mark of today, and takes the same leave once it is only news", () => {
    const toChange = childLeaveItems("sunrise", [leave], SINCE, { today: MON, absent: new Map([[AARAV.id, "section-4a"]]) });
    const news = childLeaveItems("sunrise", [leave], SINCE);
    expect(toChange.map((i) => i.action)).toEqual(["Change today's mark to Approved leave"]);
    expect(newsClearedByAll([...toChange, ...news, longAgo!])).toEqual([...news, longAgo]);
  });

  it("leaves a payment the school didn't receive, and a leave corrected after its month was paid, which may each still need putting right", () => {
    const owed = feeClaimItems(
      AARAV,
      [{ id: "f1", studentId: AARAV.id, amount: 7000, reference: "UTR123", statusNote: null, statusAt: "2027-01-03T06:00:00Z" }],
      MON,
    );
    const pay = payCorrectionItems("sunrise", [
      { absence_id: "a1", staff_id: "s1", staff_name: "Ravi Iyer", month: "2026-12-01", starts_on: "2026-12-10", ends_on: "2026-12-10", pay: "unpaid", corrected_at: "2027-01-03T06:00:00Z", corrector_name: "Anita Rao" } satisfies LeaveCorrectionRow,
    ]);
    expect([owed, pay].map((items) => items.length)).toEqual([1, 1]);
    expect(newsClearedByAll([...owed, ...pay])).toEqual([]);
  });
});
