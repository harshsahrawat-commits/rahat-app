import { describe, expect, it } from "vitest";
import { checkMeeting, daysAfterMove, firstWeeklyDay, inviteParts, invitesStanding, linkOk, MEETING_FORM_WORDS, readInvites, tidyInvites, tidyLink, type KeptInvite, type MeetingInput } from "./meeting-form";

const words = MEETING_FORM_WORDS.errors;
const G = "11111111-1111-4111-8111-111111111111";
const S = "22222222-2222-4222-8222-222222222222";

function input(over: Partial<MeetingInput> = {}): MeetingInput {
  return {
    title: "  Olympiad Maths class ",
    startsOn: "2026-11-14",
    startsAt: "16:00",
    minutes: "60",
    often: "weekly",
    weekdays: [6],
    untilOn: "2027-03-27",
    link: "meet.google.com/xqp-rvzt-kmn",
    place: "",
    note: "Bring last week's worksheet.",
    invites: [{ audience: "group", targets: [G] }],
    ...over,
  };
}

describe("checking a meeting before it is added", () => {
  it("tidies a good one as add_meeting() takes it", () => {
    const checked = checkMeeting(input(), "2026-11-12", words);
    expect(checked).toEqual({
      ok: true,
      meeting: {
        title: "Olympiad Maths class",
        startsOn: "2026-11-14",
        startsAt: "16:00",
        minutes: 60,
        weekdays: [6],
        untilOn: "2027-03-27",
        link: "https://meet.google.com/xqp-rvzt-kmn",
        place: null,
        note: "Bring last week's worksheet.",
        invites: [{ audience: "group", targets: [G] }],
      },
    });
  });

  it("refuses each field in words, beside the field", () => {
    const today = "2026-11-12";
    const field = (over: Partial<MeetingInput>) => {
      const c = checkMeeting(input(over), today, words);
      return c.ok ? null : c.field;
    };
    expect(field({ title: " " })).toBe("title");
    expect(field({ startsOn: "2026-11-11" })).toBe("startsOn");
    expect(field({ startsAt: "teatime" })).toBe("startsAt");
    expect(field({ minutes: "4" })).toBe("minutes");
    expect(field({ minutes: "481" })).toBe("minutes");
    expect(field({ weekdays: [] })).toBe("weekdays");
    expect(field({ untilOn: "2026-11-13" })).toBe("untilOn");
    expect(field({ untilOn: "2027-12-31" })).toBe("untilOn");
    expect(field({ startsOn: "2026-11-16", untilOn: "2026-11-20" })).toBe("weekdays");
    expect(field({ link: "http://meet.google.com/abc" })).toBe("link");
    expect(field({ link: "https://meet google.com" })).toBe("link");
    expect(field({ invites: [] })).toBe("invites");
    expect(field({ invites: [{ audience: "section", targets: [G, S] }] })).toBe("invites");
    expect(field({ invites: [{ audience: "everyone", targets: [] }] })).toBe("invites");
  });

  it("lets a meeting being changed keep a first day that has passed, but not move to one", () => {
    expect(checkMeeting(input({ startsOn: "2026-11-07" }), "2026-11-12", words, "2026-11-07").ok).toBe(true);
    expect(checkMeeting(input({ startsOn: "2026-11-08" }), "2026-11-12", words, "2026-11-07").ok).toBe(false);
  });

  it("keeps a one-off without days of the week or a last day", () => {
    const c = checkMeeting(input({ often: "once", weekdays: [3], untilOn: "garbage", link: "", place: " Room 12 " }), "2026-11-12", words);
    expect(c.ok && c.meeting).toMatchObject({ weekdays: [], untilOn: null, link: null, place: "Room 12" });
  });
});

describe("the form's helpers", () => {
  it("puts https:// in front of a link pasted without it, and checks it", () => {
    expect(tidyLink(" meet.google.com/abc ")).toBe("https://meet.google.com/abc");
    expect(tidyLink("https://zoom.us/j/1")).toBe("https://zoom.us/j/1");
    expect(tidyLink("javascript:alert(1)")).toBe("javascript:alert(1)");
    expect(linkOk("javascript:alert(1)")).toBe(false);
    expect(linkOk("https://localhost")).toBe(false);
    expect(linkOk("https://teams.microsoft.com/l/x")).toBe(true);
  });

  it("finds a weekly meeting's first day", () => {
    expect(firstWeeklyDay("2026-11-12", [6], "2026-12-31")).toBe("2026-11-14");
    expect(firstWeeklyDay("2026-11-16", [6], "2026-11-20")).toBeNull();
  });

  it("moves a tick that only followed the first day, and keeps days ticked by hand (#656)", () => {
    // Opened on Sunday 8 November, weekly chosen, then moved to Saturday 14 November.
    expect(daysAfterMove([7], "2026-11-08", "2026-11-14")).toEqual([6]);
    expect(daysAfterMove([2, 7], "2026-11-08", "2026-11-14")).toEqual([2, 7]);
    expect(daysAfterMove([3], "2026-11-08", "2026-11-14")).toEqual([3]);
    expect(daysAfterMove([7], "2026-11-08", "")).toEqual([7]);
  });

  it("names each invitation once, as the database keeps it", () => {
    expect(tidyInvites([{ audience: "classes", targets: [S, G, S] }, { audience: "classes", targets: [G, S] }])).toEqual([{ audience: "classes", targets: [G, S] }]);
  });

  it("reads the reach route's invitations only when they are what the form sends", () => {
    expect(readInvites(JSON.stringify([{ audience: "staff", targets: [] }]))).toEqual([{ audience: "staff", targets: [] }]);
    expect(readInvites("[]")).toBeNull();
    expect(readInvites("{")).toBeNull();
    expect(readInvites(JSON.stringify([{ audience: "staff", targets: ["not-an-id"] }]))).toBeNull();
    expect(readInvites(JSON.stringify([{ audience: "everyone", targets: [] }]))).toBeNull();
  });
});

describe("the invitations of a meeting being changed that can still be made", () => {
  const C1 = "33333333-3333-4333-8333-333333333333";
  const C2 = "44444444-4444-4444-8444-444444444444";
  const kept: KeptInvite[] = [
    { audience: "group", targets: [G], label: "Parents of Maths Olympiad" },
    { audience: "staff", targets: [], label: "All staff" },
    { audience: "classes", targets: [C1, C2], label: "Parents of Class 3, Class 4" },
    { audience: "section", targets: [S], label: "Parents of 4-A" },
  ];

  it("asks about each target by itself, and about an invitation that names none", () => {
    expect(inviteParts(kept)).toEqual([
      { of: 0, audience: "group", targets: [G] },
      { of: 1, audience: "staff", targets: [] },
      { of: 2, audience: "classes", targets: [C1] },
      { of: 2, audience: "classes", targets: [C2] },
      { of: 3, audience: "section", targets: [S] },
    ]);
  });

  it("keeps every invitation when none is refused", () => {
    expect(invitesStanding(kept, [false, false, false, false, false])).toEqual({ kept, gone: [] });
  });

  it("leaves out a teaching group that has closed and names it, so the rest still saves", () => {
    const { kept: left, gone } = invitesStanding(kept, [true, false, false, false, false]);
    expect(left.map((i) => i.audience)).toEqual(["staff", "classes", "section"]);
    expect(gone).toEqual(["Parents of Maths Olympiad"]);
    expect(MEETING_FORM_WORDS.gone(gone)).toBe(
      "No longer invited: Parents of Maths Olympiad. What has closed or left, or is no longer within your reach, can't be invited, so saving leaves it out.",
    );
  });

  it("keeps the Classes still within reach of a Class list that lost one", () => {
    const { kept: left, gone } = invitesStanding(kept, [false, false, true, false, true]);
    expect(left).toEqual([kept[0], kept[1], { audience: "classes", targets: [C2], label: "Parents of Class 3, Class 4" }]);
    expect(gone).toEqual(["some of Parents of Class 3, Class 4", "Parents of 4-A"]);
    expect(MEETING_FORM_WORDS.gone(gone)).toContain("so saving leaves them out.");
  });

  it("leaves nothing to invite when its only invitation is gone, and a meeting with none asks nothing", () => {
    expect(invitesStanding([kept[0]], [true])).toEqual({ kept: [], gone: ["Parents of Maths Olympiad"] });
    expect(inviteParts([])).toEqual([]);
    expect(invitesStanding([], [])).toEqual({ kept: [], gone: [] });
  });
});
