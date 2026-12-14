// The leave line on a staff member's page: days and dates only, never why.
import { describe, expect, it } from "vitest";
import { STAFF_PAGE_WORDS } from "./words";

const line = STAFF_PAGE_WORDS.partA.leaveLine;

describe("The leave line on a staff member's page", () => {
  it("Mrs Sharma's three and a half days read with the dates of her latest leave", () => {
    expect(line(3.5, "2026-12-02", "2026-12-04")).toBe("3.5 school days this session, the latest from 2 to 4 December.");
  });
  it("A leave across two months names both months", () => {
    expect(line(4, "2026-11-28", "2026-12-02")).toBe("4 school days this session, the latest from 28 November to 2 December.");
  });
  it("One day and a half day read in words", () => {
    expect(line(1, "2026-12-02", "2026-12-02")).toBe("1 school day this session, the latest on 2 December.");
    expect(line(0.5, "2026-09-10", "2026-09-10")).toBe("Half a school day this session, the latest on 10 September.");
  });
  it("No leave this session says none", () => {
    expect(line(0, null, null)).toBe("None this session.");
  });
});
