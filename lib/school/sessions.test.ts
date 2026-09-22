import { describe, expect, it } from "vitest";
import { isUuid, shownSession } from "./sessions";

describe("which session a page shows", () => {
  const sessions = [
    { id: "s25", startsOn: "2025-04-01" },
    { id: "s27", startsOn: "2027-04-01" },
    { id: "s26", startsOn: "2026-04-01" },
  ];

  it("shows the one in the address when it is the school's", () => {
    expect(shownSession(sessions, "s26", "s25")?.id).toBe("s25");
    expect(shownSession(sessions, "s26", ["s27", "s25"])?.id).toBe("s27");
  });

  it("falls back to the current session, then to the one that starts latest", () => {
    expect(shownSession(sessions, "s26", "not-ours")?.id).toBe("s26");
    expect(shownSession(sessions, "s26", undefined)?.id).toBe("s26");
    expect(shownSession(sessions, null, undefined)?.id).toBe("s27");
    expect(shownSession(sessions, "gone", undefined)?.id).toBe("s27");
  });

  it("shows none when the school has no session", () => {
    expect(shownSession([], null, "s1")).toBeNull();
  });
});

describe("isUuid", () => {
  it("knows a database id from a typo or anything else", () => {
    expect(isUuid("0b6e3f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b")).toBe(true);
    expect(isUuid("class-iv")).toBe(false);
    expect(isUuid("' or 1=1 --")).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});
