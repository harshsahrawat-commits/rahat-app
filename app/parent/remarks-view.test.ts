import { describe, expect, it } from "vitest";
import { meetingHeading, remarkByline, remarkTitle } from "./remarks-view";

const remark = { remarkId: "r1", writtenBy: "Priya Teacher", subject: null, body: "Settles quickly.", writtenAt: "2026-12-10T05:30:00Z" };

describe("meetingHeading", () => {
  it("names the day the remarks were shared, as it was in India", () => {
    // 20:00 UTC on the 20th is 1:30 am on the 21st in India.
    expect(meetingHeading({ sharedAt: "2026-11-20T20:00:00Z", remarks: [] })).toBe(
      "Shared after the parent-teacher meeting, 21 Nov 2026",
    );
  });
});

describe("remarkTitle", () => {
  it("names a subject remark by its subject", () => {
    expect(remarkTitle({ ...remark, subject: "Mathematics" }, "Aarav")).toBe("Mathematics");
  });

  it("names the remark about the child as a whole by the child's first name", () => {
    expect(remarkTitle(remark, "Aarav")).toBe("About Aarav as a whole");
  });
});

describe("remarkByline", () => {
  it("names who wrote each remark and the day they wrote it, so Aarav's mother sees two English remarks of 10 and 17 December apart (audit F-267)", () => {
    expect(remarkByline(remark)).toBe("Written by Priya Teacher on 10 Dec 2026");
    expect(remarkByline({ ...remark, writtenAt: "2026-12-17T05:30:00Z" })).toBe("Written by Priya Teacher on 17 Dec 2026");
  });

  it("takes the day as it was in India: written at 11 pm UTC on 16 December is 17 December", () => {
    expect(remarkByline({ ...remark, writtenAt: "2026-12-16T23:00:00Z" })).toBe("Written by Priya Teacher on 17 Dec 2026");
  });
});
