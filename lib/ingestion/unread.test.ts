import { describe, expect, it } from "vitest";
import { UNREAD_AFTER_MS, UNREAD_LINES, savedOnLine, unreadStage } from "./unread";

describe("unreadStage — which step 'Try again' restarts (issue #107)", () => {
  it("a page never read", () => {
    expect(unreadStage({ extraction_status: "pending", doc_type: null })).toBe("page");
  });

  it("a page read, its details not", () => {
    expect(unreadStage({ extraction_status: "extracted", doc_type: null })).toBe("details");
  });

  it("details read, and judged not to be a form", () => {
    expect(unreadStage({ extraction_status: "staged", doc_type: null })).toBe("not-a-form");
  });

  it("nothing for a form that was read, or a document already handled", () => {
    expect(unreadStage({ extraction_status: "staged", doc_type: "admission_form" })).toBeNull();
    expect(unreadStage({ extraction_status: "staged", doc_type: "id_card_form" })).toBeNull();
    for (const status of ["committed", "rejected", "reviewed"]) {
      expect(unreadStage({ extraction_status: status, doc_type: null }), status).toBeNull();
    }
  });
});

describe("the words and the wait", () => {
  it("gives capture a few minutes before calling a document unread", () => {
    expect(UNREAD_AFTER_MS).toBe(5 * 60_000);
  });

  it("has a plain line for each stage, with no alarm", () => {
    for (const line of Object.values(UNREAD_LINES)) {
      expect(line).toMatch(/^[A-Z].*\.$/);
      expect(line).not.toMatch(/!|error|failed/i);
    }
  });

  it("dates the save in India, not in the server's time zone", () => {
    // 30 June 20:00 UTC is already 1 July in India.
    expect(savedOnLine("2026-06-30T20:00:00Z")).toBe("Saved on 1 Jul 2026");
    expect(savedOnLine("not a date")).toBe("Saved");
  });
});
