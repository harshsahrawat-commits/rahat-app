import { describe, expect, it } from "vitest";
import { REMARKS_COPY } from "./copy";

describe("REMARKS_COPY's shared days", () => {
  // 20:00 UTC on the 20th is 1:30 am on the 21st in India, the day the Class
  // teacher pressed Share.
  const late = "2026-11-20T20:00:00Z";

  it("dates a shared remark in the panel by the day in India", () => {
    expect(REMARKS_COPY.about.sharedOn(late)).toBe("Shared 21 Nov 2026");
  });

  it("dates a meeting's remarks on the child's page by the day in India", () => {
    expect(REMARKS_COPY.child.sharedOn(late)).toBe("Shared after the meeting, 21 Nov 2026");
  });
});
