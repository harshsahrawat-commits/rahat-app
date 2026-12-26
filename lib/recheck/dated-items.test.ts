// The worked-out re-check cards as items of "Waiting for you" and the bell:
// their words, their day, where they lead and the buttons they carry.
import { describe, expect, it } from "vitest";
import { answersInPlace } from "@/lib/waiting/items";
import type { ExamCard, MeetingCard, NoticeNote, TestCard } from "./dated-cards";
import { examRecheckItem, meetingRecheckItem, noticeNoteItem, reachNoteItem, testRecheckItem } from "./dated-items";
import type { ReachNote } from "./reach-notes";

const CLOSURE = { ruleId: "break", since: "2026-11-20T20:00:00Z", why: "Winter break" };

const meeting: MeetingCard = { key: "recheck:meeting:m1:break", meetingId: "m1", ruleId: "break", title: "Olympiad Maths class", days: ["2026-11-28"], closure: CLOSURE };
const test: TestCard = {
  key: "recheck:test:t1:break",
  testId: "t1",
  ruleId: "break",
  name: "Unit test 2",
  groupLabel: "Maths, 4-A",
  on: "2026-11-27",
  moveTo: "2026-11-30",
  marksDueAfter: null,
  closure: CLOSURE,
};

const exam: ExamCard = {
  key: "recheck:exam:e1:break",
  examId: "e1",
  dayId: "e2",
  sessionId: "s1",
  ruleId: "break",
  name: "Half-yearly exams",
  due: "2026-11-27",
  moveTo: "2026-11-30",
  closure: CLOSURE,
};

describe("the worked-out re-check cards in Waiting for you", () => {
  it("asks the organiser to cancel the meeting on the day, tagged From Rahat and answered in place", () => {
    const item = meetingRecheckItem("sunrise", meeting, "2026-11-23");
    expect(item).toMatchObject({
      key: "recheck:meeting:m1:break",
      what: "Cancel Olympiad Maths class on Saturday 28 November?",
      detail: "The calendar now closes the school that day (Winter break). It is held until you cancel it, and everyone invited is told if you do.",
      dueOn: "2026-11-28",
      // Raised the evening of 20 November in UTC, which is 21 November in India.
      arrivedOn: "2026-11-21",
      href: "/sunrise/calendar?on=2026-11-28",
      action: "Cancel day",
      datedRecheck: { flow: "meeting", ref: "m1", key: "recheck:meeting:m1:break", step: "cancel_days", many: false },
      fromRahat: true,
    });
    expect(answersInPlace(item)).toBe(true);
  });

  it("names every day a closure takes from a weekly class", () => {
    const two = meetingRecheckItem("sunrise", { ...meeting, days: ["2026-11-28", "2026-12-05"] }, "2026-11-23");
    expect(two.what).toBe("Cancel Olympiad Maths class on Saturday 28 November and Saturday 5 December?");
    expect(two.detail).toContain("those days");
    expect(two.action).toBe("Cancel days");
    expect(two.datedRecheck?.many).toBe(true);
    const three = meetingRecheckItem("sunrise", { ...meeting, days: ["2026-11-28", "2026-12-05", "2026-12-12"] }, "2026-11-23");
    expect(three.what).toBe("Cancel Olympiad Maths class on 3 days from Saturday 28 November?");
    expect(meetingRecheckItem("sunrise", meeting, "2026-11-27").what).toBe("Cancel Olympiad Maths class tomorrow?");
  });

  it("asks the test's teachers to move it to the day proposed, or to choose one", () => {
    const item = testRecheckItem("sunrise", test);
    expect(item).toMatchObject({
      what: "Move Unit test 2, Maths, 4-A, to Monday 30 November?",
      detail: "The calendar now closes Friday 27 November for this group (Winter break). The test stays on that day until you move it.",
      dueOn: "2026-11-27",
      href: "/sunrise/marks/tests/t1",
      action: "Move it",
      datedRecheck: { flow: "test", ref: "t1", key: "recheck:test:t1:break", step: "move", many: false },
    });
    const open = testRecheckItem("sunrise", { ...test, moveTo: null });
    expect(open.what).toBe("Change the date of Unit test 2, Maths, 4-A?");
    expect(open.action).toBe("Change date");
    expect(open.datedRecheck?.step).toBe("open");
  });

  it("asks whoever sets an exam week's Marks due by to move it, the admin from School set-up and the rest from the School calendar", () => {
    const item = examRecheckItem("sunrise", exam, false);
    expect(item).toMatchObject({
      key: "recheck:exam:e1:break",
      what: "Make the marks of Half-yearly exams due by Monday 30 November?",
      detail: "The calendar now closes Friday 27 November, the day they are due (Winter break). Tests of that week with no date of their own stay due that day until it is changed.",
      dueOn: "2026-11-27",
      href: "/sunrise/calendar?session=s1",
      action: "Move it",
      datedRecheck: { flow: "exam", ref: "e1", key: "recheck:exam:e1:break", step: "move", many: false },
      fromRahat: true,
    });
    expect(answersInPlace(item)).toBe(true);
    const open = examRecheckItem("sunrise", { ...exam, moveTo: null }, true);
    expect(open).toMatchObject({ what: "Change the date the marks of Half-yearly exams are due?", href: "/sunrise/admin/calendar?session=s1", action: "Change date" });
    expect(open.datedRecheck?.step).toBe("open");
  });

  it("tells a notice's sender in For your information, from the moment the calendar closed the day", () => {
    const note: NoticeNote = { key: "recheck:notice:n1:break:1", noticeId: "n1", title: "Science fair consent", audienceLabel: "Parents of 4-A", due: "2026-11-27", closure: CLOSURE };
    expect(noticeNoteItem("sunrise", note)).toEqual({
      key: "recheck:notice:n1:break:1",
      what: "The calendar now closes Friday 27 November, the deadline of Science fair consent",
      detail: "Winter break · Parents of 4-A still see that deadline. To give another, open the notice and use Withdraw & edit while you can still write to them.",
      arrivedAt: "2026-11-20T20:00:00Z",
      href: "/sunrise/notices/n1",
      action: "Open notice",
      fromRahat: true,
    });
  });

  it("tells a meeting's organiser in For your information when a group it invites closes, ahead or since", () => {
    const note: ReachNote = { key: "recheck:reach:m1:g1", meetingId: "m1", title: "Olympiad Maths class", group: "Maths Olympiad", closedOn: "2026-11-30", next: "2026-12-05", arrivedAt: "2026-11-20T06:00:00Z" };
    expect(reachNoteItem("sunrise", note, "2026-11-23")).toEqual({
      key: "recheck:reach:m1:g1",
      what: "Maths Olympiad closes on Monday 30 November, and Olympiad Maths class still invites it",
      detail: "From Saturday 5 December nobody from that group is invited. Change it on My calendar to invite others, or cancel it.",
      arrivedAt: "2026-11-20T06:00:00Z",
      href: "/sunrise/calendar?on=2026-12-05",
      action: "Open My calendar",
      fromRahat: true,
    });
    expect(reachNoteItem("sunrise", note, "2026-12-01").what).toBe("Maths Olympiad closed on Monday 30 November, and Olympiad Maths class still invites it");
  });
});
