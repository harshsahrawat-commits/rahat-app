import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase } from "../tools/context";
import { changeSpec } from "./index";
import { addMeetingChange, cancelMeetingChange, cancelWhen, daysFrom, meetingSummary, meetingWhenLine, weekdaysFrom, whenKey, type AddMeeting } from "./meetings";
import { addMeetingRuntime, cancelMeetingRuntime, MEETING_RUN_WORDS, type MeetingActions } from "./meetings-run";
import { draftFrom, editedVersion, TICKED } from "./spec";

const SECTION_4A = "de000000-0000-4000-8000-000000000a41";
const RAO = "de000000-0000-4000-8000-0000000000c2";
const CARD = "cccccccc-0000-4000-8000-0000000000c1";
const MEETING = "eeeeeeee-0000-4000-8000-0000000000e1";
const db = {} as ServerSupabase;

const WEEKLY: AddMeeting = {
  title: "Olympiad Maths class",
  startsOn: "2026-11-14",
  at: "4 pm",
  minutes: 60,
  days: daysFrom([6]),
  untilOn: "2027-03-27",
  link: "https://meet.google.com/abc-defg-hij",
  place: null,
  note: "",
  invites: [
    { audience: "section", targets: [SECTION_4A], label: "Parents of 4-A" },
    { audience: "colleague", targets: [RAO], label: "Rakesh Rao" },
  ],
  reaches: { families: 12, colleagues: 1, noSignIn: 2 },
  noticed: null,
};
const ONCE: AddMeeting = { ...WEEKLY, title: "Staff meeting", startsOn: "2026-11-12", days: null, untilOn: null, link: null, place: "Room 12", invites: [{ audience: "staff", targets: [], label: "All staff" }], reaches: { families: 0, colleagues: 18, noSignIn: 0 } };

describe("the Add to calendar card", () => {
  it("is a change Rahat can carry out, as is cancelling", () => {
    expect(changeSpec("add_to_calendar")).toBe(addMeetingChange);
    expect(changeSpec("cancel_meeting")).toBe(cancelMeetingChange);
  });

  it("reads its name, when and how often, the link's service, whom it invites and how many that reaches", () => {
    expect(addMeetingChange.lines(WEEKLY)).toEqual([
      '"Olympiad Maths class"',
      "Every Saturday, 4 pm to 5 pm, from Saturday, 14 November 2026 until Saturday, 27 March 2027",
      "Join on Google Meet: https://meet.google.com/abc-defg-hij",
      "Invites Parents of 4-A and Rakesh Rao: reaches 12 families and 1 colleague",
      "2 families have no parent on Rahat yet.",
    ]);
    expect(addMeetingChange.lines({ ...ONCE, note: "Bring the PTM list." })).toEqual([
      '"Staff meeting"',
      "Thursday, 12 November 2026, 4 pm to 5 pm",
      "In Room 12",
      "Bring the PTM list.",
      "Invites All staff: reaches 18 colleagues",
    ]);
    expect(addMeetingChange.lines({ ...ONCE, place: null })).toContain("No joining link or room yet. Edit to add one.");
    expect(addMeetingChange.lines({ ...ONCE, link: "zoom.us/j/123", place: null })).toContain("Join on Zoom: https://zoom.us/j/123");
  });

  it("says what Rahat noticed about its days only while Edit leaves the times as they were", () => {
    const noticed = { ...WEEKLY, noticed: { when: whenKey(WEEKLY), lines: ["2 of its days fall when school is closed. They are still held; you can cancel any one of them later."] } };
    expect(addMeetingChange.lines(noticed).at(-1)).toContain("fall when school is closed");
    const draft = draftFrom(addMeetingChange, noticed);
    const moved = editedVersion(addMeetingChange, noticed, { ...draft, at: "5 pm" }) as AddMeeting;
    expect(moved.at).toBe("5 pm");
    expect(addMeetingChange.lines(moved).join(" ")).not.toContain("closed");
    // The same time written another way is the same time.
    const same = editedVersion(addMeetingChange, noticed, { ...draft, at: "16:00" }) as AddMeeting;
    expect(addMeetingChange.lines(same).join(" ")).toContain("closed");
  });

  it("lets Edit change the name, day, start, length, days of the week, last day, link, room and note", () => {
    const draft = draftFrom(addMeetingChange, WEEKLY);
    expect(draft).toMatchObject({ title: "Olympiad Maths class", startsOn: "2026-11-14", at: "4 pm", minutes: "60", "days.saturday": TICKED, "days.sunday": "", untilOn: "2027-03-27", link: "https://meet.google.com/abc-defg-hij", place: "", note: "" });
    const edited = editedVersion(addMeetingChange, WEEKLY, { ...draft, minutes: "90", "days.sunday": TICKED, link: "", place: "Hall" }) as AddMeeting;
    expect(edited).toMatchObject({ minutes: 90, link: null, place: "Hall" });
    expect(weekdaysFrom(edited.days)).toEqual([6, 7]);
    // One held once has no days of the week and no last day to edit.
    expect(Object.keys(draftFrom(addMeetingChange, ONCE))).toEqual(["title", "startsOn", "at", "minutes", "link", "place", "note"]);
    // A length out of range, a day with none ticked, a link that is not one, and a last day before the first are refused.
    expect(editedVersion(addMeetingChange, WEEKLY, { ...draft, minutes: "600" })).toBeNull();
    expect(editedVersion(addMeetingChange, WEEKLY, { ...draft, "days.saturday": "" })).toBeNull();
    expect(editedVersion(addMeetingChange, WEEKLY, { ...draft, link: "not a link" })).toBeNull();
    expect(editedVersion(addMeetingChange, WEEKLY, { ...draft, untilOn: "2026-11-01" })).toBeNull();
    expect(editedVersion(addMeetingChange, WEEKLY, { ...draft, at: "teatime" })).toBeNull();
  });

  it("says Approve in the form's own words, and that it cannot be undone", () => {
    expect(addMeetingChange.approve?.label(WEEKLY)).toBe("Add and invite 12 families and 1 colleague");
    expect(addMeetingChange.approve?.label(ONCE)).toBe("Add and invite 18 colleagues");
    expect(addMeetingChange.approve?.cannotUndo).toContain("can't be undone");
  });

  it("keeps its line for What Rahat did for you short", () => {
    expect(meetingSummary.added(WEEKLY)).toBe("Added Olympiad Maths class to your calendar, every Saturday at 4 pm, inviting 12 families and 1 colleague");
    expect(meetingSummary.added(ONCE)).toBe("Added Staff meeting to your calendar, Thursday, 12 November 2026 at 4 pm, inviting 18 colleagues");
    expect(meetingSummary.added({ ...WEEKLY, title: "x".repeat(120) }).length).toBeLessThanOrEqual(300);
    expect(meetingWhenLine({ ...ONCE, minutes: 90, at: "11:30 pm" })).toBe("Thursday, 12 November 2026, 11:30 pm to 1 am the next day");
  });
});

describe("the Cancel a meeting card", () => {
  const m = { startsOn: "2026-11-14", startsAt: "16:00", minutes: 60, weekdays: [6], untilOn: "2027-03-27" };

  it("reads one day, or every day still to come, and that everyone invited is told", () => {
    expect(cancelMeetingChange.lines({ meetingId: MEETING, title: "Olympiad Maths class", on: "2026-11-14", when: cancelWhen(m, "2026-11-14") })).toEqual([
      '"Olympiad Maths class"',
      "Only Saturday, 14 November 2026, 4 pm to 5 pm",
      "Everyone invited is told in For your information",
    ]);
    expect(cancelMeetingChange.lines({ meetingId: MEETING, title: "Olympiad Maths class", on: null, when: cancelWhen(m, null) })[1]).toBe(
      "Every day still to come: every Saturday until Saturday, 27 March 2027, 4 pm to 5 pm",
    );
    expect(cancelMeetingChange.approve?.label({ meetingId: MEETING, title: "x", on: "2026-11-14", when: "w" })).toBe("Cancel this day");
    expect(cancelMeetingChange.approve?.label({ meetingId: MEETING, title: "x", on: null, when: "w" })).toBe("Cancel all of it");
    expect(meetingSummary.cancelled({ title: "Olympiad Maths class", on: "2026-11-14" })).toBe("Cancelled Olympiad Maths class on Saturday, 14 November 2026");
  });
});

function actions(over: Partial<MeetingActions> = {}): MeetingActions {
  return {
    add: vi.fn(async () => ({ ok: true as const, id: MEETING, startsOn: "2026-11-14" })),
    cancel: vi.fn(async () => ({ ok: true as const })),
    ...over,
  } as MeetingActions;
}

describe("carrying out the calendar's cards", () => {
  it("adds exactly the approved meeting by the calendar's own action, keyed by the card and recording it", async () => {
    const a = actions();
    const done = await addMeetingRuntime(a).carryOut(WEEKLY, { slug: "dev-school", db, cardId: CARD });
    expect(a.add).toHaveBeenCalledWith(
      "dev-school",
      CARD,
      {
        title: "Olympiad Maths class",
        startsOn: "2026-11-14",
        startsAt: "4 pm",
        minutes: "60",
        often: "weekly",
        weekdays: [6],
        untilOn: "2027-03-27",
        link: "https://meet.google.com/abc-defg-hij",
        place: "",
        note: "",
        invites: [
          { audience: "section", targets: [SECTION_4A] },
          { audience: "colleague", targets: [RAO] },
        ],
      },
      CARD,
    );
    expect(done).toMatchObject({ ok: true, summary: "Added Olympiad Maths class to your calendar, every Saturday at 4 pm, inviting 12 families and 1 colleague", after: { meetingId: MEETING } });
  });

  it("passes on the action's refusal in its words, and refuses a version it cannot read", async () => {
    const refused = await addMeetingRuntime(actions({ add: vi.fn(async () => ({ ok: false as const, error: "That day has passed." })) })).carryOut(ONCE, { slug: "dev-school", db, cardId: CARD });
    expect(refused).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't add it to your calendar: That day has passed." });
    expect(await addMeetingRuntime(actions()).carryOut({ ...ONCE, minutes: 0 }, { slug: "dev-school", db, cardId: CARD })).toMatchObject({ ok: false, reason: "not_valid" });
  });

  it("cancels one day, or all of it, by the meeting card's own action", async () => {
    const a = actions();
    const day = await cancelMeetingRuntime(a).carryOut({ meetingId: MEETING, title: "Olympiad Maths class", on: "2026-11-14", when: "w" }, { slug: "dev-school", db, cardId: CARD });
    expect(a.cancel).toHaveBeenCalledWith("dev-school", MEETING, "2026-11-14");
    expect(day).toMatchObject({ ok: true, summary: "Cancelled Olympiad Maths class on Saturday, 14 November 2026" });
    await cancelMeetingRuntime(a).carryOut({ meetingId: MEETING, title: "Olympiad Maths class", on: null, when: "w" }, { slug: "dev-school", db, cardId: CARD });
    expect(a.cancel).toHaveBeenLastCalledWith("dev-school", MEETING, null);
    const refused = await cancelMeetingRuntime(actions({ cancel: vi.fn(async () => ({ ok: false as const, error: "It is over, so it can't be changed." })) })).carryOut(
      { meetingId: MEETING, title: "x", on: null, when: "w" },
      { slug: "dev-school", db, cardId: CARD },
    );
    expect(refused).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't cancel it: It is over, so it can't be changed." });
  });

  it("never undoes either, and says where to cancel instead", async () => {
    expect(await addMeetingRuntime(actions()).undo({ after: { meetingId: MEETING }, undoWith: { meetingId: MEETING } }, { slug: "dev-school", db, cardId: CARD })).toEqual({ ok: false, words: MEETING_RUN_WORDS.addNoUndo });
    expect(await cancelMeetingRuntime(actions()).undo({ after: null, undoWith: null }, { slug: "dev-school", db, cardId: CARD })).toEqual({ ok: false, words: MEETING_RUN_WORDS.cancelNoUndo });
  });
});
