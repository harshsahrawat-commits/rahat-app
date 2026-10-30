import { describe, expect, it } from "vitest";
import { meetingHeading, remarkTitle } from "./remarks-view";

const remark = { remarkId: "r1", writtenBy: "Priya Teacher", subject: null, body: "Settles quickly." };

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
